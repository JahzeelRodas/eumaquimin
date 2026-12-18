import ExcelJS from 'exceljs';
import type { Response } from 'express';

export type ExcelCellValue = string | number | boolean | Date | null | undefined;

export type ExcelColumnFormat =
  | 'text'
  | 'integer'
  | 'number'
  | 'currency'
  | 'date'
  | 'datetime'
  | 'percent';

export interface ExcelColumn<T> {
  header: string;
  value: (row: T) => ExcelCellValue;
  width?: number;
  format?: ExcelColumnFormat;
  total?: boolean;
  align?: 'left' | 'center' | 'right';
}

export interface BuildExcelOptions<T> {
  worksheetName: string;
  title?: string;
  subtitle?: string;
  columns: ExcelColumn<T>[];
  rows: T[];
  totalLabel?: string;
}

export interface ExcelExportResult {
  buffer: Buffer;
  filename: string;
}

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1D4ED8' },
};

const HEADER_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  color: { argb: 'FFFFFFFF' },
  size: 11,
};

const TITLE_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  color: { argb: 'FF1E3A8A' },
  size: 16,
};

const SUBTITLE_FONT: Partial<ExcelJS.Font> = {
  color: { argb: 'FF64748B' },
  size: 10,
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
};

const TOTAL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'medium', color: { argb: 'FF1D4ED8' } },
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
};

const NUMBER_FORMATS: Record<ExcelColumnFormat, string | undefined> = {
  text: undefined,
  integer: '#,##0',
  number: '#,##0.####',
  currency: '#,##0.00',
  date: 'dd/mm/yyyy',
  datetime: 'dd/mm/yyyy hh:mm',
  percent: '0.00"%"',
};

function sanitizeWorksheetName(name: string): string {
  const cleaned = name.replace(/[\\/*?:[\]]/g, ' ').trim();
  return (cleaned || 'Datos').slice(0, 31);
}

function columnLetter(columnNumber: number): string {
  let value = columnNumber;
  let result = '';
  while (value > 0) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }
  return result;
}

function toNumericValue(value: ExcelCellValue): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function normalizeCellValue(value: ExcelCellValue): ExcelJS.CellValue {
  if (value === null || value === undefined) return '';
  return value;
}

function estimateWidth<T>(column: ExcelColumn<T>, rows: T[]): number {
  if (column.width) return column.width;
  let maxLength = column.header.length;
  for (const row of rows.slice(0, 500)) {
    const value = column.value(row);
    const text =
      value instanceof Date
        ? '00/00/0000 00:00'
        : value === null || value === undefined
          ? ''
          : String(value);
    maxLength = Math.max(maxLength, text.length);
  }
  return Math.min(Math.max(maxLength + 2, 10), 55);
}

function formatTimestamp(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export function buildExcelFilename(prefix: string, date = new Date()): string {
  const normalized = prefix
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `${normalized || 'exportacion'}-${formatTimestamp(date)}.xlsx`;
}

export async function buildExcelBuffer<T>(
  options: BuildExcelOptions<T>,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'EUMAQUIMIN ERP';
  workbook.lastModifiedBy = 'EUMAQUIMIN ERP';
  workbook.created = new Date();
  workbook.modified = new Date();

  const worksheet = workbook.addWorksheet(sanitizeWorksheetName(options.worksheetName), {
    views: [{ state: 'frozen', ySplit: 0 }],
  });

  const columnCount = Math.max(options.columns.length, 1);
  let currentRow = 1;

  if (options.title) {
    worksheet.mergeCells(currentRow, 1, currentRow, columnCount);
    const titleCell = worksheet.getCell(currentRow, 1);
    titleCell.value = options.title;
    titleCell.font = TITLE_FONT;
    titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
    worksheet.getRow(currentRow).height = 26;
    currentRow += 1;
  }

  if (options.subtitle) {
    worksheet.mergeCells(currentRow, 1, currentRow, columnCount);
    const subtitleCell = worksheet.getCell(currentRow, 1);
    subtitleCell.value = options.subtitle;
    subtitleCell.font = SUBTITLE_FONT;
    subtitleCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    worksheet.getRow(currentRow).height = 18;
  }

  if (options.title || options.subtitle) {
    currentRow += 1;
  }

  const headerRowNumber = currentRow;
  const headerRow = worksheet.getRow(headerRowNumber);

  options.columns.forEach((column, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = column.header;
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = {
      vertical: 'middle',
      horizontal: column.align ?? (column.format && column.format !== 'text' ? 'right' : 'left'),
      wrapText: true,
    };
    cell.border = THIN_BORDER;
    worksheet.getColumn(index + 1).width = estimateWidth(column, options.rows);
  });
  headerRow.height = 24;

  let rowNumber = headerRowNumber + 1;
  for (const row of options.rows) {
    const excelRow = worksheet.getRow(rowNumber);
    options.columns.forEach((column, index) => {
      const cell = excelRow.getCell(index + 1);
      const rawValue = column.value(row);
      const numericValue =
        column.format && column.format !== 'text' && column.format !== 'date' && column.format !== 'datetime'
          ? toNumericValue(rawValue)
          : null;
      cell.value =
        numericValue !== null ? numericValue : normalizeCellValue(rawValue);
      cell.border = THIN_BORDER;

      const format = column.format ?? 'text';
      const numberFormat = NUMBER_FORMATS[format];
      if (numberFormat) cell.numFmt = numberFormat;

      cell.alignment = {
        vertical: 'middle',
        horizontal:
          column.align ??
          (format === 'text' ? 'left' : format === 'date' || format === 'datetime' ? 'center' : 'right'),
        wrapText: format === 'text',
      };
    });
    rowNumber += 1;
  }

  const hasTotals = options.columns.some((column) => column.total);
  if (hasTotals) {
    const totalRow = worksheet.getRow(rowNumber);
    options.columns.forEach((column, index) => {
      const cell = totalRow.getCell(index + 1);
      cell.border = TOTAL_BORDER;
      cell.font = { bold: true, color: { argb: 'FF1E3A8A' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFEFF6FF' },
      };

      if (index === 0) {
        cell.value = options.totalLabel ?? 'TOTAL';
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        return;
      }

      if (column.total) {
        const sum = options.rows.reduce((accumulator, row) => {
          const numeric = toNumericValue(column.value(row));
          return numeric === null ? accumulator : accumulator + numeric;
        }, 0);
        cell.value = Math.round((sum + Number.EPSILON) * 10000) / 10000;
        const format = column.format ?? 'number';
        const numberFormat = NUMBER_FORMATS[format];
        if (numberFormat) cell.numFmt = numberFormat;
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      }
    });
    rowNumber += 1;
  }

  if (options.columns.length > 0) {
    const lastColumn = columnLetter(options.columns.length);
    const lastDataRow = headerRowNumber + options.rows.length;
    if (options.rows.length > 0) {
      worksheet.autoFilter = {
        from: `A${headerRowNumber}`,
        to: `${lastColumn}${lastDataRow}`,
      };
    }
  }

  worksheet.views = [
    { state: 'frozen', ySplit: headerRowNumber, activeCell: `A${headerRowNumber + 1}` },
  ];

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function createExcelExport<T>(
  filenamePrefix: string,
  options: BuildExcelOptions<T>,
): Promise<ExcelExportResult> {
  return {
    buffer: await buildExcelBuffer(options),
    filename: buildExcelFilename(filenamePrefix),
  };
}

export function sendExcelResponse(
  response: Response,
  result: ExcelExportResult,
): void {
  const asciiFilename = result.filename
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_');

  response.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  response.setHeader(
    'Content-Disposition',
    `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodeURIComponent(result.filename)}`,
  );
  response.setHeader('Content-Length', String(result.buffer.length));
  response.setHeader('Cache-Control', 'no-store');
  response.send(result.buffer);
}

export function exportSubtitle(extra?: string): string {
  const generated = new Date().toLocaleString('es-BO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return extra
    ? `Generado el ${generated} · ${extra}`
    : `Generado el ${generated}`;
}

export function statusLabel(value: string | boolean | null | undefined): string {
  if (typeof value === 'boolean') return value ? 'Activo' : 'Inactivo';
  if (!value) return '';
  const labels: Record<string, string> = {
    ACTIVE: 'Activo',
    INACTIVE: 'Inactivo',
    DRAFT: 'Borrador',
    CONFIRMED: 'Confirmada',
    CANCELLED: 'Cancelada',
    PENDING: 'Pendiente',
    PAID: 'Pagado',
    UNPAID: 'Sin pagar',
    PARTIAL: 'Pago parcial',
  };
  return labels[value] ?? value;
}
