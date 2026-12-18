'use client';

import NextImage from 'next/image';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Barcode,
  Box,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  Edit,
  ImagePlus,
  Layers,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Tags,
  X,
} from 'lucide-react';
import type { IScannerControls } from '@zxing/browser';

import { ExportExcelButton } from '@/components/shared/export-excel-button';
import { apiFetch, getErrorMessage } from '@/lib/api-client';
import { formatCurrency } from '@/lib/format';
import { usePermissions } from '@/hooks/use-permissions';

type CatalogReference = {
  id: string;
  code: string;
  name: string;
  symbol?: string | null;
  isActive: boolean;
};

type BranchReference = {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
};

type WarehouseReference = {
  id: string;
  code: string;
  name: string;
  branchId?: string | null;
  isDefault?: boolean;
  isActive: boolean;
};

type PartnerReference = {
  id: string;
  fullName: string;
  documentType?: string | null;
  documentNumber?: string | null;
  status?: string;
};

type BarcodeItem = {
  id: string;
  barcode: string;
  type?: string | null;
  isPrimary: boolean;
};

type ProductVariant = {
  id: string;
  sku: string;
  name: string;
  attributes?: Record<string, unknown> | null;
  unitOfMeasureId: string;
  unitOfMeasure?: CatalogReference;
  purchasePrice?: string | null;
  profitAmount?: string | null;
  salePrice?: string | null;
  minSalePrice?: string | null;
  isDefault: boolean;
  isActive: boolean;
  barcodes: BarcodeItem[];
};

type Product = {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  categoryId: string;
  brandId?: string | null;
  unitOfMeasureId: string;
  partnerId?: string | null;
  imageUrl?: string | null;
  branchId?: string | null;
  warehouseId?: string | null;
  purchasePrice?: string | null;
  profitAmount?: string | null;
  salePrice?: string | null;
  minSalePrice?: string | null;
  category?: CatalogReference | null;
  brand?: CatalogReference | null;
  unitOfMeasure?: CatalogReference | null;
  partner?: PartnerReference | null;
  variants?: ProductVariant[];
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
};

type PaginatedResponse<T> = {
  data?: T[];
  rows?: T[];
  items?: T[];
  meta?: {
    total?: number;
    page?: number;
    pageSize?: number;
    totalPages?: number;
  };
  total?: number;
  page?: number;
  pageSize?: number;
  totalPages?: number;
};

type ProductForm = {
  code: string;
  name: string;
  description: string;
  categoryId: string;
  brandId: string;
  unitOfMeasureId: string;
  partnerId: string;
  imageUrl: string;
  branchId: string;
  warehouseId: string;
  hasVariants: boolean;
  initialStock: string;
  purchasePrice: string;
  profitAmount: string;
  minSalePrice: string;
  barcode: string;
  isActive: boolean;
};

type VariantMode = 'single' | 'batch';

type VariantForm = {
  mode: VariantMode;
  sku: string;
  skuEdited: boolean;
  name: string;
  nameEdited: boolean;
  color: string;
  sizeSystem: string;
  size: string;
  selectedSizes: string[];
  customBatchSizes: string;
  presentation: string;
  unitOfMeasureId: string;
  purchasePrice: string;
  profitAmount: string;
  minSalePrice: string;
  isDefault: boolean;
  showAdvanced: boolean;
};

type BarcodeForm = {
  barcode: string;
  type: string;
  isPrimary: boolean;
};

type QuickCreateType = 'category' | 'brand' | 'unit';

type QuickCreateForm = {
  name: string;
  code: string;
  symbol: string;
  decimalPlaces: string;
  codeEdited: boolean;
  symbolEdited: boolean;
};

const PAGE_SIZE = 25;

const EMPTY_PRODUCT_FORM: ProductForm = {
  code: '',
  name: '',
  description: '',
  categoryId: '',
  brandId: '',
  unitOfMeasureId: '',
  partnerId: '',
  branchId: '',
  warehouseId: '',
  hasVariants: false,
  initialStock: '',
  imageUrl: '',
  purchasePrice: '',
  profitAmount: '',
  minSalePrice: '',
  barcode: '',
  isActive: true,
};

const EMPTY_VARIANT_FORM: VariantForm = {
  mode: 'single',
  sku: '',
  skuEdited: false,
  name: '',
  nameEdited: false,
  color: '',
  sizeSystem: 'APPAREL_ALPHA',
  size: '',
  selectedSizes: [],
  customBatchSizes: '',
  presentation: '',
  unitOfMeasureId: '',
  purchasePrice: '',
  profitAmount: '',
  minSalePrice: '',
  isDefault: false,
  showAdvanced: false,
};

const EMPTY_BARCODE_FORM: BarcodeForm = {
  barcode: '',
  type: '',
  isPrimary: false,
};

const EMPTY_QUICK_CREATE_FORM: QuickCreateForm = {
  name: '',
  code: '',
  symbol: '',
  decimalPlaces: '2',
  codeEdited: false,
  symbolEdited: false,
};

const QUICK_CREATE_TITLES: Record<QuickCreateType, string> = {
  category: 'Registrar nueva categoría',
  brand: 'Registrar nueva marca',
  unit: 'Registrar nueva unidad de medida',
};

const SIZE_SYSTEMS = [
  {
    value: 'APPAREL_ALPHA',
    label: 'Ropa · tallas alfanuméricas',
    sizes: ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'],
  },
  {
    value: 'FOOTWEAR_EU',
    label: 'Calzado · numeración europea (EU)',
    sizes: ['35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46'],
  },
  {
    value: 'FOOTWEAR_US',
    label: 'Calzado · numeración estadounidense (US)',
    sizes: ['5', '5.5', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10', '10.5', '11', '12', '13'],
  },
  {
    value: 'FOOTWEAR_UK',
    label: 'Calzado · numeración británica (UK)',
    sizes: ['3', '3.5', '4', '4.5', '5', '5.5', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10', '11', '12'],
  },
  {
    value: 'CUSTOM',
    label: 'Otra talla o medida',
    sizes: [],
  },
] as const;

const SIZE_SYSTEM_LABELS = Object.fromEntries(
  SIZE_SYSTEMS.map((system) => [system.value, system.label]),
) as Record<string, string>;

const ATTRIBUTE_LABELS: Record<string, string> = {
  color: 'Color',
  size: 'Talla / número',
  sizeSystem: 'Sistema de tallas',
  presentation: 'Presentación',
};

function computeSalePrice(
  purchasePrice: string,
  profitAmount: string,
): string {
  const purchase = Number(purchasePrice);
  const profit = profitAmount.trim() === '' ? 0 : Number(profitAmount);

  if (
    purchasePrice.trim() === '' ||
    !Number.isFinite(purchase) ||
    purchase < 0 ||
    !Number.isFinite(profit) ||
    profit < 0
  ) {
    return '';
  }

  return (Math.round((purchase + profit) * 100) / 100).toFixed(2);
}

function optionalNumber(value: string): number | undefined {
  if (value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function formatOptionalCurrency(value?: string | null): string {
  if (value === undefined || value === null || value === '') return '—';
  return formatCurrency(Number(value));
}

function buildCatalogCode(value: string, maxLength: number): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
}

function buildAutoVariantName(
  productName: string,
  color: string,
  size: string,
  presentation: string,
): string {
  const baseName = productName.trim() || 'Variante';
  const details = [color.trim(), size.trim(), presentation.trim()].filter(
    Boolean,
  );

  if (details.length === 0) {
    return baseName.slice(0, 160);
  }

  return `${baseName} - ${details.join(' / ')}`.slice(0, 160);
}

function buildAutoVariantSku(
  productCode: string,
  productName: string,
  color: string,
  size: string,
  presentation: string,
): string {
  const baseCode =
    buildCatalogCode(productCode, 40) ||
    buildCatalogCode(productName, 24) ||
    'VAR';

  const parts = [
    baseCode,
    buildCatalogCode(color, 16),
    buildCatalogCode(size, 12),
    buildCatalogCode(presentation, 12),
  ].filter(Boolean);

  return parts.join('-').slice(0, 80);
}

function collectBatchSizes(
  selectedSizes: string[],
  customBatchSizes: string,
): string[] {
  const extraSizes = customBatchSizes
    .split(/[,;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);

  const merged = [...selectedSizes, ...extraSizes];
  const seen = new Set<string>();
  const unique: string[] = [];

  for (const item of merged) {
    const key = item.toUpperCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }

  return unique;
}

const MAX_IMAGE_DIMENSION = 900;

function drawImageToDataUrl(
  source: CanvasImageSource,
  width: number,
  height: number,
): string {
  const scale = Math.min(
    1,
    MAX_IMAGE_DIMENSION / Math.max(width || 1, height || 1),
  );
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('No se pudo procesar la imagen.');
  }

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.82);

  if (dataUrl.length > 1_800_000) {
    throw new Error(
      'La imagen sigue siendo demasiado grande. Intenta con una fotografía más liviana.',
    );
  }

  return dataUrl;
}

function optimizeImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      try {
        resolve(
          drawImageToDataUrl(
            image,
            image.naturalWidth,
            image.naturalHeight,
          ),
        );
      } catch (error) {
        reject(error);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('El archivo seleccionado no es una imagen válida.'));
    };

    image.src = objectUrl;
  });
}

function normalizeList<T>(response: unknown): {
  rows: T[];
  total: number;
  totalPages: number;
} {
  if (Array.isArray(response)) {
    return {
      rows: response as T[],
      total: response.length,
      totalPages: 1,
    };
  }

  if (!response || typeof response !== 'object') {
    return { rows: [], total: 0, totalPages: 1 };
  }

  const result = response as PaginatedResponse<T>;
  const rows = result.data ?? result.rows ?? result.items ?? [];
  const total = result.meta?.total ?? result.total ?? rows.length;
  const totalPages =
    result.meta?.totalPages ??
    result.totalPages ??
    Math.max(1, Math.ceil(total / PAGE_SIZE));

  return { rows, total, totalPages };
}

function StatusLabel({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
        active
          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
      }`}
    >
      <span
        className={`mr-1.5 h-1.5 w-1.5 rounded-full ${
          active ? 'bg-emerald-500' : 'bg-slate-400'
        }`}
      />
      {active ? 'Activo' : 'Inactivo'}
    </span>
  );
}

function Modal({
  title,
  description,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={`max-h-[90vh] w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-950 ${
          wide ? 'max-w-3xl' : 'max-w-xl'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-950">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </header>
        <div className="p-6">{children}</div>
      </section>
    </div>
  );
}

function Field({
  label,
  children,
  required = false,
}: {
  label: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </span>
      {children}
    </label>
  );
}

const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 disabled:cursor-not-allowed disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:disabled:bg-slate-800';

const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800';

const primaryButton =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50';

const quickCreateButton =
  'inline-flex shrink-0 items-center justify-center gap-1 rounded-lg border border-dashed border-blue-400 px-2.5 py-2.5 text-xs font-medium text-blue-700 transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-blue-700 dark:text-blue-300 dark:hover:bg-blue-950/40';

function BarcodeScannerModal({
  onDetected,
  onClose,
}: {
  onDetected: (value: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const onDetectedRef = useRef(onDetected);
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState('');
  const [manualValue, setManualValue] = useState('');

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    let cancelled = false;

    async function startScanner() {
      if (!window.isSecureContext) {
        setError(
          'La cámara requiere conexión segura (HTTPS) o ejecutarse en localhost.',
        );
        setStarting(false);
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Este navegador no permite usar la cámara.');
        setStarting(false);
        return;
      }

      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser');

        if (cancelled || !videoRef.current) return;

        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current,
          (result) => {
            if (!result) return;
            controlsRef.current?.stop();
            controlsRef.current = null;
            onDetectedRef.current(result.getText().trim());
          },
        );

        if (cancelled) {
          controls.stop();
          return;
        }

        controlsRef.current = controls;
        setStarting(false);
      } catch (err) {
        if (cancelled) return;
        setStarting(false);
        setError(
          err instanceof Error
            ? `No se pudo iniciar la cámara: ${err.message}`
            : 'No se pudo iniciar la cámara. Revisa los permisos del navegador.',
        );
      }
    }

    void startScanner();

    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, []);

  function submitManualBarcode() {
    const value = manualValue.trim();
    if (!value) return;
    onDetected(value);
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-950"
        role="dialog"
        aria-modal="true"
        aria-label="Escanear código de barras"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Escanear código de barras
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Apunta la cámara al código y mantén el producto dentro del marco.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Cerrar escáner"
          >
            <X size={18} />
          </button>
        </header>

        <div className="space-y-4 p-5">
          <div className="relative aspect-video overflow-hidden rounded-lg bg-black">
            <video
              ref={videoRef}
              className="h-full w-full object-cover"
              muted
              playsInline
            />

            {starting && !error && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-white">
                <Loader2 className="animate-spin" size={26} />
                Iniciando cámara...
              </div>
            )}

            {!starting && !error && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-24 w-4/5 rounded-lg border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
              O escribe el código manualmente
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                autoFocus={Boolean(error)}
                value={manualValue}
                onChange={(event) => setManualValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    submitManualBarcode();
                  }
                }}
                placeholder="Ej. 7501234567890"
                autoComplete="off"
                className={`${inputClass} min-w-0 flex-1`}
              />
              <button
                type="button"
                onClick={submitManualBarcode}
                disabled={!manualValue.trim()}
                className={primaryButton}
              >
                Usar código
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            También puedes usar un lector USB o Bluetooth: al escribir el código
            en el campo del formulario, se captura automáticamente.
          </p>
        </div>
      </section>
    </div>
  );
}

function ProductImageCaptureModal({
  onCapture,
  onClose,
}: {
  onCapture: (dataUrl: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [starting, setStarting] = useState(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function startCamera() {
      if (!window.isSecureContext) {
        setError(
          'La cámara requiere conexión segura (HTTPS) o ejecutarse en localhost.',
        );
        setStarting(false);
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Este navegador no permite usar la cámara.');
        setStarting(false);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }

        setStarting(false);
      } catch (err) {
        if (cancelled) return;
        setStarting(false);
        setError(
          err instanceof Error
            ? `No se pudo iniciar la cámara: ${err.message}`
            : 'No se pudo iniciar la cámara. Revisa los permisos del navegador.',
        );
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  function capturePhoto() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setError('La cámara todavía no está lista. Espera un momento e intenta de nuevo.');
      return;
    }

    try {
      const dataUrl = drawImageToDataUrl(
        video,
        video.videoWidth,
        video.videoHeight,
      );
      onCapture(dataUrl);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo tomar la fotografía.',
      );
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-950"
        role="dialog"
        aria-modal="true"
        aria-label="Tomar fotografía del producto"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Fotografía del producto
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Encuadra el producto y pulsa capturar.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Cerrar cámara"
          >
            <X size={18} />
          </button>
        </header>

        <div className="space-y-4 p-5">
          <div className="relative aspect-video overflow-hidden rounded-lg bg-black">
            <video
              ref={videoRef}
              className="h-full w-full object-cover"
              muted
              playsInline
              onPlaying={() => setReady(true)}
            />

            {starting && !error && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-white">
                <Loader2 className="animate-spin" size={26} />
                Iniciando cámara...
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse justify-end gap-2 sm:flex-row">
            <button
              type="button"
              onClick={onClose}
              className={secondaryButton}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={capturePhoto}
              disabled={starting || !ready || Boolean(error)}
              className={primaryButton}
            >
              <Camera size={16} />
              Capturar fotografía
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function ProductsPage() {
  const { can } = usePermissions();

  const canCreate = can('products.product.create');
  const canUpdate = can('products.product.update');
  const canCreateCategory = can('products.category.create');
  const canCreateBrand = can('products.brand.create');
  const canCreateUnit = can('products.uom.create');
  const canReadPartner = can('partners.partner.read');
  const canReadBranch = can('branches.branch.read');
  const canReadWarehouse = can('warehouses.warehouse.read');
  const canReadVariants = can('products.variant.read');
  const canCreateVariant = can('products.variant.create');
  const canUpdateVariant = can('products.variant.update');
  const canCreateBarcode = can('products.barcode.create');
  const canDeleteBarcode = can('products.barcode.delete');

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CatalogReference[]>([]);
  const [brands, setBrands] = useState<CatalogReference[]>([]);
  const [units, setUnits] = useState<CatalogReference[]>([]);
  const [partners, setPartners] = useState<PartnerReference[]>([]);
  const [branches, setBranches] = useState<BranchReference[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseReference[]>([]);

  const [loading, setLoading] = useState(true);
  const [referencesLoading, setReferencesLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState('');
  const [referenceError, setReferenceError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productForm, setProductForm] =
    useState<ProductForm>(EMPTY_PRODUCT_FORM);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [imageCaptureOpen, setImageCaptureOpen] = useState(false);
  const [imageProcessing, setImageProcessing] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [variantModalOpen, setVariantModalOpen] = useState(false);
  const [editingVariant, setEditingVariant] =
    useState<ProductVariant | null>(null);
  const [variantForm, setVariantForm] =
    useState<VariantForm>(EMPTY_VARIANT_FORM);
  const [barcodeVariant, setBarcodeVariant] =
    useState<ProductVariant | null>(null);
  const [barcodeForm, setBarcodeForm] =
    useState<BarcodeForm>(EMPTY_BARCODE_FORM);

  const [quickCreate, setQuickCreate] = useState<QuickCreateType | null>(null);
  const [quickForm, setQuickForm] = useState<QuickCreateForm>(
    EMPTY_QUICK_CREATE_FORM,
  );
  const [quickSaving, setQuickSaving] = useState(false);
  const [quickError, setQuickError] = useState('');

  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const activeCategories = useMemo(
    () => categories.filter((item) => item.isActive),
    [categories],
  );

  const activeBrands = useMemo(
    () => brands.filter((item) => item.isActive),
    [brands],
  );

  const activeUnits = useMemo(
    () => units.filter((item) => item.isActive),
    [units],
  );

  const activePartners = useMemo(
    () => partners.filter((item) => !item.status || item.status === 'ACTIVE'),
    [partners],
  );

  const partnerMap = useMemo(() => {
    const map = new Map<string, PartnerReference>();
    for (const item of partners) {
      map.set(item.id, item);
    }
    return map;
  }, [partners]);

  const activeBranches = useMemo(
    () => branches.filter((item) => item.isActive),
    [branches],
  );

  const availableWarehouses = useMemo(() => {
    const active = warehouses.filter((item) => item.isActive);
    if (!productForm.branchId) return active;

    const matchingBranch = active.filter(
      (item) => item.branchId === productForm.branchId,
    );
    return matchingBranch.length > 0 ? matchingBranch : active;
  }, [warehouses, productForm.branchId]);

  const productSalePricePreview = computeSalePrice(
    productForm.purchasePrice,
    productForm.profitAmount,
  );
  const variantSalePricePreview = computeSalePrice(
    variantForm.purchasePrice,
    variantForm.profitAmount,
  );
  const selectedSizeSystem =
    SIZE_SYSTEMS.find(
      (system) => system.value === variantForm.sizeSystem,
    ) ?? SIZE_SYSTEMS[0];

  const batchSizes = useMemo(
    () =>
      collectBatchSizes(
        variantForm.selectedSizes,
        variantForm.customBatchSizes,
      ),
    [variantForm.selectedSizes, variantForm.customBatchSizes],
  );

  const loadReferences = useCallback(async () => {
    setReferencesLoading(true);
    setReferenceError('');

    try {
      const [
        categoryResponse,
        brandResponse,
        unitResponse,
        partnerResponse,
        branchResponse,
        warehouseResponse,
      ] = await Promise.all([
        apiFetch<unknown>('/categories?page=1&pageSize=100&isActive=true', {
          skipAuthRefresh: true,
        }),
        apiFetch<unknown>('/brands?page=1&pageSize=100&isActive=true', {
          skipAuthRefresh: true,
        }),
        apiFetch<unknown>('/units?page=1&pageSize=100&isActive=true', {
          skipAuthRefresh: true,
        }),
        canReadPartner
          ? apiFetch<unknown>('/partners?page=1&pageSize=100&status=ACTIVE', {
              skipAuthRefresh: true,
            })
          : Promise.resolve([]),
        canReadBranch
          ? apiFetch<unknown>('/branches?page=1&pageSize=100&isActive=true', {
              skipAuthRefresh: true,
            })
          : Promise.resolve([]),
        canReadWarehouse
          ? apiFetch<unknown>('/warehouses?page=1&pageSize=100&isActive=true', {
              skipAuthRefresh: true,
            })
          : Promise.resolve([]),
      ]);

      setCategories(normalizeList<CatalogReference>(categoryResponse).rows);
      setBrands(normalizeList<CatalogReference>(brandResponse).rows);
      setUnits(normalizeList<CatalogReference>(unitResponse).rows);
      setPartners(normalizeList<PartnerReference>(partnerResponse).rows);
      setBranches(normalizeList<BranchReference>(branchResponse).rows);
      setWarehouses(normalizeList<WarehouseReference>(warehouseResponse).rows);
    } catch (err) {
      setReferenceError(getErrorMessage(err));
    } finally {
      setReferencesLoading(false);
    }
  }, [canReadPartner, canReadBranch, canReadWarehouse]);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });

      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'all') {
        params.set('isActive', statusFilter === 'active' ? 'true' : 'false');
      }

      const response = await apiFetch<unknown>(
        `/products?${params.toString()}`,
        { skipAuthRefresh: true },
      );

      const result = normalizeList<Product>(response);

      setProducts(result.rows);
      setTotal(result.total);
      setTotalPages(result.totalPages);
    } catch (err) {
      setError(getErrorMessage(err));
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    void loadReferences();
  }, [loadReferences]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  function resolvePartnerName(product: Product): string {
    if (product.partner?.fullName) return product.partner.fullName;
    if (product.partnerId) {
      return partnerMap.get(product.partnerId)?.fullName ?? 'Socio asignado';
    }
    return '—';
  }

  function openCreateProduct() {
    const defaultBranchId = activeBranches[0]?.id ?? '';
    const branchWarehouses = warehouses.filter(
      (item) => item.isActive && (!defaultBranchId || item.branchId === defaultBranchId),
    );
    const defaultWarehouse =
      branchWarehouses.find((item) => item.isDefault) ?? branchWarehouses[0];

    setEditingProduct(null);
    setProductForm({
      ...EMPTY_PRODUCT_FORM,
      branchId: defaultBranchId,
      warehouseId: defaultWarehouse?.id ?? '',
    });
    setScannerOpen(false);
    setImageCaptureOpen(false);
    setProductModalOpen(true);
  }

  function openEditProduct(product: Product) {
    const hasVariants = Boolean(
      product.variants &&
        product.variants.some((variant) => !variant.isDefault),
    );

    setEditingProduct(product);
    setScannerOpen(false);
    setImageCaptureOpen(false);
    setProductForm({
      code: product.code,
      name: product.name,
      description: product.description ?? '',
      categoryId: product.categoryId,
      brandId: product.brandId ?? '',
      unitOfMeasureId: product.unitOfMeasureId,
      partnerId: product.partnerId ?? product.partner?.id ?? '',
      branchId: product.branchId ?? '',
      warehouseId: product.warehouseId ?? '',
      hasVariants,
      initialStock: '',
      imageUrl: product.imageUrl ?? '',
      purchasePrice: hasVariants ? '' : (product.purchasePrice ?? ''),
      profitAmount: hasVariants ? '' : (product.profitAmount ?? ''),
      minSalePrice: hasVariants ? '' : (product.minSalePrice ?? ''),
      barcode: '',
      isActive: product.isActive,
    });
    setProductModalOpen(true);
  }

  function handleBranchChange(nextBranchId: string) {
    const branchWarehouses = warehouses.filter(
      (item) =>
        item.isActive && (!nextBranchId || item.branchId === nextBranchId),
    );
    const defaultWarehouse =
      branchWarehouses.find((item) => item.isDefault) ?? branchWarehouses[0];

    setProductForm((form) => ({
      ...form,
      branchId: nextBranchId,
      warehouseId: defaultWarehouse?.id ?? '',
    }));
  }

  function openQuickCreate(type: QuickCreateType) {
    setQuickCreate(type);
    setQuickForm({ ...EMPTY_QUICK_CREATE_FORM });
    setQuickError('');
  }

  function closeQuickCreate() {
    if (quickSaving) return;
    setQuickCreate(null);
    setQuickForm(EMPTY_QUICK_CREATE_FORM);
    setQuickError('');
  }

  function changeQuickName(value: string) {
    setQuickForm((form) => {
      const generatedCode = buildCatalogCode(
        value,
        quickCreate === 'unit' ? 30 : 60,
      );

      return {
        ...form,
        name: value,
        code: form.codeEdited ? form.code : generatedCode,
        symbol:
          form.symbolEdited || quickCreate !== 'unit'
            ? form.symbol
            : generatedCode.toLowerCase(),
      };
    });
  }

  function changeQuickCode(value: string) {
    const nextCode = value.toUpperCase();

    setQuickForm((form) => ({
      ...form,
      code: nextCode,
      codeEdited: true,
      symbol:
        form.symbolEdited || quickCreate !== 'unit'
          ? form.symbol
          : nextCode.toLowerCase(),
    }));
  }

  async function handleProductImageFile(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';

    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Selecciona un archivo de imagen válido.');
      return;
    }

    setImageProcessing(true);
    setError('');

    try {
      const dataUrl = await optimizeImageFile(file);
      setProductForm((form) => ({ ...form, imageUrl: dataUrl }));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar la imagen seleccionada.',
      );
    } finally {
      setImageProcessing(false);
    }
  }

  function changeProductPriceField(
    field: 'purchasePrice' | 'profitAmount' | 'minSalePrice',
    value: string,
  ) {
    setProductForm((form) => {
      const next = { ...form, [field]: value };

      if (field !== 'minSalePrice') {
        const previousSale = computeSalePrice(
          form.purchasePrice,
          form.profitAmount,
        );

        if (!form.minSalePrice || form.minSalePrice === previousSale) {
          next.minSalePrice = computeSalePrice(
            next.purchasePrice,
            next.profitAmount,
          );
        }
      }

      return next;
    });
  }

  async function saveQuickCreate() {
    if (!quickCreate || quickSaving) return;

    const type = quickCreate;
    const name = quickForm.name.trim();
    const code = quickForm.code.trim().toUpperCase();
    const symbol = quickForm.symbol.trim();

    if (!name) {
      setQuickError('Escribe el nombre para continuar.');
      return;
    }

    if (!code) {
      setQuickError('El código es obligatorio.');
      return;
    }

    if (type === 'unit' && !symbol) {
      setQuickError('El símbolo de la unidad es obligatorio.');
      return;
    }

    const decimalPlaces =
      quickForm.decimalPlaces.trim() === ''
        ? 2
        : Number(quickForm.decimalPlaces);

    if (
      type === 'unit' &&
      (!Number.isInteger(decimalPlaces) ||
        decimalPlaces < 0 ||
        decimalPlaces > 6)
    ) {
      setQuickError('Los decimales deben ser un número entero entre 0 y 6.');
      return;
    }

    setQuickSaving(true);
    setQuickError('');

    try {
      const created = await apiFetch<CatalogReference>(
        type === 'category' ? '/categories' : type === 'brand' ? '/brands' : '/units',
        {
          method: 'POST',
          body:
            type === 'unit'
              ? {
                  code,
                  name,
                  symbol,
                  decimalPlaces,
                  isActive: true,
                }
              : {
                  code,
                  name,
                  isActive: true,
                },
        },
      );

      if (type === 'category') {
        setCategories((items) => [
          created,
          ...items.filter((item) => item.id !== created.id),
        ]);
        setProductForm((form) => ({ ...form, categoryId: created.id }));
        setNotice(`Categoría "${created.name}" creada y seleccionada.`);
      } else if (type === 'brand') {
        setBrands((items) => [
          created,
          ...items.filter((item) => item.id !== created.id),
        ]);
        setProductForm((form) => ({ ...form, brandId: created.id }));
        setNotice(`Marca "${created.name}" creada y seleccionada.`);
      } else {
        setUnits((items) => [
          created,
          ...items.filter((item) => item.id !== created.id),
        ]);
        setProductForm((form) => ({ ...form, unitOfMeasureId: created.id }));
        setNotice(`Unidad "${created.name}" creada y seleccionada.`);
      }

      setQuickCreate(null);
      setQuickForm(EMPTY_QUICK_CREATE_FORM);
    } catch (err) {
      setQuickError(getErrorMessage(err));
    } finally {
      setQuickSaving(false);
    }
  }

  async function saveProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!productForm.categoryId || !productForm.unitOfMeasureId) {
      setError('Selecciona una categoría y una unidad de medida.');
      return;
    }

    const usesVariantPrices = productForm.hasVariants;
    const purchasePrice = usesVariantPrices
      ? undefined
      : optionalNumber(productForm.purchasePrice);
    const profitAmount = usesVariantPrices
      ? undefined
      : productForm.profitAmount.trim() === ''
        ? 0
        : Number(productForm.profitAmount);
    const minSalePrice = usesVariantPrices
      ? undefined
      : optionalNumber(productForm.minSalePrice);
    const calculatedSalePrice = usesVariantPrices
      ? ''
      : computeSalePrice(
          productForm.purchasePrice,
          productForm.profitAmount,
        );

    const parsedInitialStock = optionalNumber(productForm.initialStock);
    const initialStock =
      !productForm.hasVariants && productForm.warehouseId
        ? parsedInitialStock ?? 0
        : undefined;

    if (!editingProduct && !usesVariantPrices && purchasePrice === undefined) {
      setError('Ingresa el precio de compra del producto.');
      return;
    }

    if (
      !usesVariantPrices &&
      purchasePrice === undefined &&
      ((profitAmount !== undefined && profitAmount > 0) ||
        minSalePrice !== undefined)
    ) {
      setError('Ingresa el precio de compra para calcular el precio de venta.');
      return;
    }

    if (
      !usesVariantPrices &&
      profitAmount !== undefined &&
      (!Number.isFinite(profitAmount) || profitAmount < 0)
    ) {
      setError('La ganancia debe ser un número mayor o igual a cero.');
      return;
    }

    if (
      !usesVariantPrices &&
      minSalePrice !== undefined &&
      calculatedSalePrice !== '' &&
      minSalePrice > Number(calculatedSalePrice)
    ) {
      setError(
        'El precio mínimo de venta no puede ser mayor que el precio de venta calculado.',
      );
      return;
    }

    if (
      !editingProduct &&
      !productForm.hasVariants &&
      parsedInitialStock !== undefined &&
      parsedInitialStock < 0
    ) {
      setError('El stock inicial no puede ser negativo.');
      return;
    }

    const pricePayload = usesVariantPrices
      ? {}
      : {
          ...(purchasePrice === undefined ? {} : { purchasePrice }),
          ...(profitAmount === undefined ? {} : { profitAmount }),
          ...(minSalePrice === undefined ? {} : { minSalePrice }),
        };

    setSaving(true);
    setError('');
    setNotice('');

    let barcodeWarning = '';
    let successMessage = '';

    try {
      if (editingProduct) {
        await apiFetch(`/products/${editingProduct.id}`, {
          method: 'PATCH',
          body: {
            name: productForm.name.trim(),
            description: productForm.description.trim() || null,
            categoryId: productForm.categoryId,
            brandId: productForm.brandId || null,
            unitOfMeasureId: productForm.unitOfMeasureId,
            partnerId: productForm.partnerId || null,
            imageUrl: productForm.imageUrl || null,
            ...pricePayload,
            isActive: productForm.isActive,
            branchId: productForm.branchId || null,
            warehouseId: productForm.warehouseId || null,
          },
        });
        successMessage = 'Producto actualizado correctamente.';
      } else {
        const created = await apiFetch<Product>('/products', {
          method: 'POST',
          body: {
            name: productForm.name.trim(),
            description: productForm.description.trim() || undefined,
            categoryId: productForm.categoryId,
            brandId: productForm.brandId || null,
            unitOfMeasureId: productForm.unitOfMeasureId,
            ...(productForm.partnerId ? { partnerId: productForm.partnerId } : {}),
            imageUrl: productForm.imageUrl || undefined,
            ...(productForm.branchId ? { branchId: productForm.branchId } : {}),
            ...(productForm.warehouseId
              ? { warehouseId: productForm.warehouseId }
              : {}),
            hasVariants: productForm.hasVariants,
            ...(initialStock === undefined ? {} : { initialStock }),
            ...pricePayload,
            isActive: productForm.isActive,
          },
        });

        const barcode = productForm.barcode.trim();

        if (barcode) {
          if (canCreateBarcode) {
            try {
              let targetVariant =
                created.variants?.find((variant) => variant.isDefault) ??
                created.variants?.[0];

              if (!targetVariant) {
                if (!canCreateVariant) {
                  throw new Error(
                    'Tu usuario no tiene permiso para registrar variantes.',
                  );
                }

                targetVariant = await apiFetch<ProductVariant>(
                  `/products/${created.id}/variants`,
                  {
                    method: 'POST',
                    body: {
                      sku: `${created.code}-DEF`.slice(0, 80),
                      name: created.name.slice(0, 160),
                      attributes: {},
                      unitOfMeasureId: productForm.unitOfMeasureId,
                      isDefault: true,
                      isActive: true,
                    },
                  },
                );
              }

              await apiFetch(`/variants/${targetVariant.id}/barcodes`, {
                method: 'POST',
                body: {
                  barcode,
                  isPrimary: true,
                },
              });
            } catch (barcodeError) {
              barcodeWarning = `El producto "${created.name}" se creó, pero no se pudo registrar el código de barras: ${getErrorMessage(
                barcodeError,
              )}`;
            }
          } else {
            barcodeWarning = `El producto "${created.name}" se creó, pero tu usuario no tiene permiso para registrar códigos de barras.`;
          }
        }

        successMessage =
          !productForm.hasVariants && productForm.warehouseId
            ? `Producto ${created.code} creado con stock inicial ${initialStock ?? 0} en inventario.`
            : barcode
              ? `Producto ${created.code} creado con su código de barras.`
              : `Producto ${created.code} creado correctamente.`;
      }

      setProductModalOpen(false);
      await loadProducts();

      if (barcodeWarning) {
        setError(barcodeWarning);
      } else if (successMessage) {
        setNotice(successMessage);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function openProductDetail(product: Product) {
    setSelectedProduct((current) =>
      current?.id === product.id ? { ...current, ...product } : product,
    );
    setDetailLoading(true);
    setDetailError('');

    try {
      const response = await apiFetch<Product>(`/products/${product.id}`, {
        skipAuthRefresh: true,
      });
      setSelectedProduct(response);
    } catch (err) {
      setDetailError(getErrorMessage(err));
    } finally {
      setDetailLoading(false);
    }
  }

  async function refreshProductDetail() {
    if (!selectedProduct) return;
    await openProductDetail(selectedProduct);
  }

  async function changeProductStatus(product: Product) {
    const nextStatus = !product.isActive;
    const message = nextStatus
      ? `¿Deseas activar el producto "${product.name}"?`
      : `¿Deseas desactivar el producto "${product.name}"?`;

    if (!window.confirm(message)) return;

    setError('');
    setNotice('');

    try {
      await apiFetch(`/products/${product.id}/status`, {
        method: 'PATCH',
        body: { isActive: nextStatus },
      });

      setNotice(
        nextStatus
          ? 'Producto activado correctamente.'
          : 'Producto desactivado correctamente.',
      );

      await loadProducts();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  function openCreateVariant() {
    if (!selectedProduct) return;
    const defaultName = buildAutoVariantName(
      selectedProduct.name,
      '',
      '',
      '',
    );
    const defaultSku = buildAutoVariantSku(
      selectedProduct.code,
      selectedProduct.name,
      '',
      '',
      '',
    );

    setEditingVariant(null);
    setVariantForm({
      ...EMPTY_VARIANT_FORM,
      mode: 'single',
      sku: defaultSku,
      skuEdited: false,
      name: defaultName,
      nameEdited: false,
      unitOfMeasureId:
        selectedProduct.unitOfMeasureId || activeUnits[0]?.id || '',
      purchasePrice: selectedProduct.purchasePrice ?? '',
      profitAmount: selectedProduct.profitAmount ?? '',
      minSalePrice: selectedProduct.minSalePrice ?? '',
    });
    setDetailError('');
    setVariantModalOpen(true);
  }

  function updateVariantFields(
    updater: (prev: VariantForm) => VariantForm,
  ) {
    if (!selectedProduct) return;
    setVariantForm((prev) => {
      const next = updater(prev);
      const autoName = buildAutoVariantName(
        selectedProduct.name,
        next.color,
        next.size,
        next.presentation,
      );
      const autoSku = buildAutoVariantSku(
        selectedProduct.code,
        selectedProduct.name,
        next.color,
        next.size,
        next.presentation,
      );

      return {
        ...next,
        name: next.nameEdited ? next.name : autoName,
        sku: next.skuEdited ? next.sku : autoSku,
      };
    });
  }

  function toggleBatchSize(size: string) {
    setVariantForm((prev) => {
      const exists = prev.selectedSizes.includes(size);
      const selectedSizes = exists
        ? prev.selectedSizes.filter((item) => item !== size)
        : [...prev.selectedSizes, size];

      return {
        ...prev,
        selectedSizes,
      };
    });
  }

  function changeVariantPriceField(
    field: 'purchasePrice' | 'profitAmount' | 'minSalePrice',
    value: string,
  ) {
    setVariantForm((form) => {
      const next = { ...form, [field]: value };

      if (field !== 'minSalePrice') {
        const previousSale = computeSalePrice(
          form.purchasePrice,
          form.profitAmount,
        );

        if (!form.minSalePrice || form.minSalePrice === previousSale) {
          next.minSalePrice = computeSalePrice(
            next.purchasePrice,
            next.profitAmount,
          );
        }
      }

      return next;
    });
  }

  async function saveVariant(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProduct) return;

    const existingSkus = new Set(
      (selectedProduct.variants ?? []).map((v) => v.sku.trim().toUpperCase()),
    );

    const ensureUniqueSku = (candidate: string) => {
      const cleanBase =
        buildCatalogCode(candidate, 74) ||
        buildCatalogCode(selectedProduct.code, 50) ||
        'VAR';

      if (!existingSkus.has(cleanBase)) {
        existingSkus.add(cleanBase);
        return cleanBase;
      }

      let counter = 2;
      while (existingSkus.has(`${cleanBase}-${counter}`.slice(0, 80))) {
        counter += 1;
      }
      const unique = `${cleanBase}-${counter}`.slice(0, 80);
      existingSkus.add(unique);
      return unique;
    };

    const unitOfMeasureId =
      variantForm.unitOfMeasureId ||
      selectedProduct.unitOfMeasureId ||
      activeUnits[0]?.id;

    if (!unitOfMeasureId) {
      setDetailError('Selecciona una unidad de medida válida.');
      return;
    }

    const purchasePrice = optionalNumber(variantForm.purchasePrice);
    const profitAmount =
      variantForm.profitAmount.trim() === ''
        ? 0
        : Number(variantForm.profitAmount);
    const minSalePrice = optionalNumber(variantForm.minSalePrice);
    const calculatedSalePrice = computeSalePrice(
      variantForm.purchasePrice,
      variantForm.profitAmount,
    );

    if (
      purchasePrice === undefined &&
      (profitAmount > 0 || minSalePrice !== undefined)
    ) {
      setDetailError(
        'Ingresa el precio de compra para calcular o validar precios de la variante.',
      );
      return;
    }

    if (!Number.isFinite(profitAmount) || profitAmount < 0) {
      setDetailError('La ganancia debe ser un número mayor o igual a cero.');
      return;
    }

    if (
      minSalePrice !== undefined &&
      calculatedSalePrice !== '' &&
      minSalePrice > Number(calculatedSalePrice)
    ) {
      setDetailError(
        'El precio mínimo de venta no puede ser mayor que el precio de venta calculado.',
      );
      return;
    }

    const pricePayload = {
      ...(purchasePrice === undefined ? {} : { purchasePrice }),
      profitAmount,
      ...(minSalePrice === undefined ? {} : { minSalePrice }),
    };

    setSaving(true);
    setDetailError('');

    try {
      if (variantForm.mode === 'batch' && !editingVariant) {
        if (batchSizes.length === 0) {
          setDetailError(
            'Selecciona al menos una talla o escribe tallas separadas por coma.',
          );
          setSaving(false);
          return;
        }

        for (let index = 0; index < batchSizes.length; index += 1) {
          const currentSize: string = batchSizes[index] ?? '';
          const attributes: Record<string, string> = {
            size: currentSize,
            sizeSystem: variantForm.sizeSystem,
          };

          if (variantForm.color.trim()) {
            attributes.color = variantForm.color.trim();
          }
          if (variantForm.presentation.trim()) {
            attributes.presentation = variantForm.presentation.trim();
          }

          const rawSku = buildAutoVariantSku(
            selectedProduct.code,
            selectedProduct.name,
            variantForm.color,
            currentSize,
            variantForm.presentation,
          );
          const sku = ensureUniqueSku(rawSku);
          const name = buildAutoVariantName(
            selectedProduct.name,
            variantForm.color,
            currentSize,
            variantForm.presentation,
          );

          await apiFetch(`/products/${selectedProduct.id}/variants`, {
            method: 'POST',
            body: {
              sku,
              name,
              attributes,
              unitOfMeasureId,
              ...pricePayload,
              isDefault: index === 0 ? Boolean(variantForm.isDefault) : false,
              isActive: true,
            },
          });
        }

        setVariantModalOpen(false);
        setEditingVariant(null);
        setVariantForm(EMPTY_VARIANT_FORM);
        await refreshProductDetail();
        await loadProducts();
        setNotice(`${batchSizes.length} variante(s) creadas correctamente.`);
      } else {
        const attributes: Record<string, string> = {};

        if (variantForm.color.trim()) {
          attributes.color = variantForm.color.trim();
        }
        if (variantForm.size.trim()) {
          attributes.size = variantForm.size.trim();
          attributes.sizeSystem = variantForm.sizeSystem;
        }
        if (variantForm.presentation.trim()) {
          attributes.presentation = variantForm.presentation.trim();
        }

        const resolvedName =
          variantForm.name.trim() ||
          buildAutoVariantName(
            selectedProduct.name,
            variantForm.color,
            variantForm.size,
            variantForm.presentation,
          );

        const rawSku =
          variantForm.sku.trim() ||
          buildAutoVariantSku(
            selectedProduct.code,
            selectedProduct.name,
            variantForm.color,
            variantForm.size,
            variantForm.presentation,
          );

        const resolvedSku = editingVariant
          ? rawSku.toUpperCase()
          : ensureUniqueSku(rawSku);

        const endpoint = editingVariant
          ? `/variants/${editingVariant.id}`
          : `/products/${selectedProduct.id}/variants`;

        await apiFetch(endpoint, {
          method: editingVariant ? 'PATCH' : 'POST',
          body: {
            ...(editingVariant ? {} : { sku: resolvedSku }),
            name: resolvedName,
            attributes,
            unitOfMeasureId,
            ...pricePayload,
            isDefault: Boolean(variantForm.isDefault),
            isActive: editingVariant ? Boolean(editingVariant.isActive) : true,
          },
        });

        setVariantModalOpen(false);
        setEditingVariant(null);
        setVariantForm(EMPTY_VARIANT_FORM);
        await refreshProductDetail();
        await loadProducts();
        setNotice(
          editingVariant
            ? 'Variante actualizada correctamente.'
            : 'Variante creada correctamente.',
        );
      }
    } catch (err) {
      setDetailError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function changeVariantStatus(variant: ProductVariant) {
    const nextStatus = !variant.isActive;

    if (
      !window.confirm(
        `${nextStatus ? '¿Activar' : '¿Desactivar'} la variante "${variant.name}"?`,
      )
    ) {
      return;
    }

    setSaving(true);
    setDetailError('');

    try {
      await apiFetch(`/variants/${variant.id}`, {
        method: 'PATCH',
        body: { isActive: nextStatus },
      });

      await refreshProductDetail();
      await loadProducts();
      setNotice('Estado de variante actualizado.');
    } catch (err) {
      setDetailError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function saveBarcode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!barcodeVariant) return;

    setSaving(true);
    setDetailError('');

    try {
      await apiFetch(`/variants/${barcodeVariant.id}/barcodes`, {
        method: 'POST',
        body: {
          barcode: barcodeForm.barcode.trim(),
          type: barcodeForm.type.trim() || undefined,
          isPrimary: barcodeForm.isPrimary,
        },
      });

      setBarcodeVariant(null);
      setBarcodeForm(EMPTY_BARCODE_FORM);
      await refreshProductDetail();
      await loadProducts();
      setNotice('Código de barras registrado correctamente.');
    } catch (err) {
      setDetailError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function removeBarcode(barcode: BarcodeItem) {
    if (!window.confirm(`¿Eliminar el código ${barcode.barcode}?`)) return;

    setSaving(true);
    setDetailError('');

    try {
      await apiFetch(`/barcodes/${barcode.id}`, {
        method: 'DELETE',
      });

      await refreshProductDetail();
      setNotice('Código de barras eliminado.');
    } catch (err) {
      setDetailError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="space-y-6 pb-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Package className="text-blue-700 dark:text-blue-400" size={24} />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Productos
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Administra el catálogo, socios asignados, variantes y códigos de barras.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportExcelButton
            path="/products/export"
            params={{
              search: search.trim() || undefined,
              isActive:
                statusFilter === 'all' ? undefined : statusFilter === 'active',
            }}
            fallbackFilename="productos.xlsx"
          />

          {canCreate && (
            <button type="button" onClick={openCreateProduct} className={primaryButton}>
              <Plus size={17} />
              Nuevo producto
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          <Check size={17} />
          {notice}
          <button
            type="button"
            onClick={() => setNotice('')}
            className="ml-auto rounded p-1 hover:bg-emerald-100 dark:hover:bg-emerald-900"
            aria-label="Cerrar aviso"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          <AlertCircle className="mt-0.5 shrink-0" size={17} />
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="ml-auto rounded p-1 hover:bg-red-100 dark:hover:bg-red-900"
            aria-label="Cerrar error"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {referenceError && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
          <AlertCircle className="mt-0.5 shrink-0" size={17} />
          <span>
            No se pudieron cargar todas las referencias (categorías, marcas, unidades, socios, sucursales o almacenes): {referenceError}
          </span>
          <button
            type="button"
            onClick={() => void loadReferences()}
            className="ml-auto underline"
          >
            Reintentar
          </button>
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por código, nombre o SKU..."
              className={`${inputClass} pl-10`}
            />
          </div>

          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className={`${inputClass} lg:w-48`}
            aria-label="Filtrar por estado"
          >
            <option value="all">Todos los estados</option>
            <option value="active">Activos</option>
            <option value="inactive">Inactivos</option>
          </select>

          <button
            type="button"
            onClick={() => {
              void loadProducts();
              void loadReferences();
            }}
            disabled={loading || referencesLoading}
            className={secondaryButton}
          >
            <RefreshCw className={loading ? 'animate-spin' : ''} size={16} />
            Actualizar
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500 dark:text-slate-400">
          <span>
            {loading ? 'Cargando productos...' : `${total} producto(s) encontrado(s)`}
          </span>
          <span>
            Página {page} de {totalPages}
          </span>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
        {loading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3, 4, 5].map((item) => (
              <div
                key={item}
                className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800"
              />
            ))}
          </div>
        ) : error && products.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <AlertCircle className="text-red-500" size={32} />
            <p className="mt-3 font-medium text-slate-800 dark:text-slate-200">
              No se pudo cargar el catálogo
            </p>
            <button
              type="button"
              onClick={() => void loadProducts()}
              className={`${secondaryButton} mt-4`}
            >
              <RefreshCw size={15} />
              Reintentar
            </button>
          </div>
        ) : products.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="rounded-full bg-slate-100 p-4 dark:bg-slate-800">
              <Box className="text-slate-500" size={28} />
            </div>
            <h3 className="mt-4 font-semibold text-slate-900 dark:text-slate-100">
              No hay productos registrados
            </h3>
            <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
              {search
                ? 'No encontramos productos que coincidan con tu búsqueda.'
                : 'Cuando registres productos, aparecerán en este listado.'}
            </p>
            {canCreate && !search && (
              <button
                type="button"
                onClick={openCreateProduct}
                className={`${primaryButton} mt-5`}
              >
                <Plus size={16} />
                Registrar primer producto
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Producto</th>
                    <th className="px-5 py-3 font-semibold">Categoría</th>
                    <th className="px-5 py-3 font-semibold">Marca</th>
                    <th className="px-5 py-3 font-semibold">Socio</th>
                    <th className="px-5 py-3 font-semibold">Unidad</th>
                    <th className="px-5 py-3 font-semibold">Precio venta</th>
                    <th className="px-5 py-3 font-semibold">Variantes</th>
                    <th className="px-5 py-3 font-semibold">Estado</th>
                    <th className="px-5 py-3 text-right font-semibold">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {products.map((product) => (
                    <tr
                      key={product.id}
                      className="transition hover:bg-slate-50/80 dark:hover:bg-slate-900/50"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900">
                            {product.imageUrl ? (
                              <NextImage
                                alt={product.name}
                                className="h-full w-full object-cover"
                                height={44}
                                src={product.imageUrl}
                                unoptimized
                                width={44}
                              />
                            ) : (
                              <ImagePlus aria-hidden className="text-slate-400" size={18} />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {product.name}
                            </div>
                            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                              {product.code}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-slate-600 dark:text-slate-300">
                        {product.category?.name ?? '—'}
                      </td>
                      <td className="px-5 py-4 text-slate-600 dark:text-slate-300">
                        {product.brand?.name ?? '—'}
                      </td>
                      <td className="px-5 py-4 text-slate-600 dark:text-slate-300">
                        {resolvePartnerName(product)}
                      </td>
                      <td className="px-5 py-4 text-slate-600 dark:text-slate-300">
                        {product.unitOfMeasure?.symbol ??
                          product.unitOfMeasure?.name ??
                          '—'}
                      </td>
                      <td className="px-5 py-4 font-medium text-slate-700 dark:text-slate-200">
                        {formatOptionalCurrency(product.salePrice)}
                      </td>
                      <td className="px-5 py-4">
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          <Tags size={13} />
                          {product.variants?.length ?? 0}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <StatusLabel active={product.isActive} />
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => void openProductDetail(product)}
                            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                            title="Ver producto y variantes"
                          >
                            <Package size={17} />
                          </button>

                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => openEditProduct(product)}
                              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                              title="Editar producto"
                            >
                              <Edit size={17} />
                            </button>
                          )}

                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => void changeProductStatus(product)}
                              className={`rounded-lg p-2 transition hover:bg-slate-100 dark:hover:bg-slate-800 ${
                                product.isActive
                                  ? 'text-slate-500 hover:text-red-600'
                                  : 'text-emerald-600 hover:text-emerald-700'
                              }`}
                              title={product.isActive ? 'Desactivar' : 'Activar'}
                            >
                              {product.isActive ? <X size={17} /> : <Check size={17} />}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <footer className="flex flex-col items-center justify-between gap-3 border-t border-slate-200 px-5 py-4 sm:flex-row dark:border-slate-800">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Mostrando {products.length} de {total} producto(s)
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  className={secondaryButton}
                >
                  <ChevronLeft size={16} />
                  Anterior
                </button>
                <span className="min-w-16 text-center text-sm text-slate-600 dark:text-slate-300">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() =>
                    setPage((current) => Math.min(totalPages, current + 1))
                  }
                  className={secondaryButton}
                >
                  Siguiente
                  <ChevronRight size={16} />
                </button>
              </div>
            </footer>
          </>
        )}
      </section>

      {productModalOpen && (
        <Modal
          description="Completa la información general del producto."
          onClose={() => setProductModalOpen(false)}
          title={editingProduct ? 'Editar producto' : 'Nuevo producto'}
          wide
        >
          <form onSubmit={saveProduct} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Código">
                <input
                  readOnly
                  disabled
                  value={editingProduct ? productForm.code : 'Automático'}
                  placeholder="PROD-001"
                  className={inputClass}
                />
                <span className="block pt-1 text-xs text-slate-500 dark:text-slate-400">
                  {editingProduct
                    ? 'El código no puede modificarse.'
                    : 'Se asignará el siguiente correlativo PROD-### al guardar (PROD-001, PROD-002...).'}
                </span>
              </Field>

              <Field label="Nombre del producto" required>
                <input
                  required
                  maxLength={200}
                  value={productForm.name}
                  onChange={(event) =>
                    setProductForm((form) => ({
                      ...form,
                      name: event.target.value,
                    }))
                  }
                  placeholder="Nombre del producto"
                  className={inputClass}
                />
              </Field>

              <Field label="Categoría" required>
                <div className="flex gap-2">
                  <select
                    required
                    value={productForm.categoryId}
                    onChange={(event) =>
                      setProductForm((form) => ({
                        ...form,
                        categoryId: event.target.value,
                      }))
                    }
                    disabled={referencesLoading}
                    className={`${inputClass} min-w-0`}
                  >
                    <option value="">Seleccionar categoría</option>
                    {activeCategories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                  {canCreateCategory && (
                    <button
                      type="button"
                      onClick={() => openQuickCreate('category')}
                      className={quickCreateButton}
                      title="Registrar una nueva categoría sin salir del formulario"
                    >
                      <Plus size={15} />
                      Nueva
                    </button>
                  )}
                </div>
              </Field>

              <Field label="Marca">
                <div className="flex gap-2">
                  <select
                    value={productForm.brandId}
                    onChange={(event) =>
                      setProductForm((form) => ({
                        ...form,
                        brandId: event.target.value,
                      }))
                    }
                    disabled={referencesLoading}
                    className={`${inputClass} min-w-0`}
                  >
                    <option value="">Sin marca</option>
                    {activeBrands.map((brand) => (
                      <option key={brand.id} value={brand.id}>
                        {brand.name}
                      </option>
                    ))}
                  </select>
                  {canCreateBrand && (
                    <button
                      type="button"
                      onClick={() => openQuickCreate('brand')}
                      className={quickCreateButton}
                      title="Registrar una nueva marca sin salir del formulario"
                    >
                      <Plus size={15} />
                      Nueva
                    </button>
                  )}
                </div>
              </Field>

              <Field label="Socio">
                <select
                  value={productForm.partnerId}
                  onChange={(event) =>
                    setProductForm((form) => ({
                      ...form,
                      partnerId: event.target.value,
                    }))
                  }
                  disabled={referencesLoading || !canReadPartner}
                  className={`${inputClass} min-w-0`}
                >
                  <option value="">
                    {!canReadPartner
                      ? 'Sin permiso para ver socios'
                      : 'Sin socio asignado'}
                  </option>
                  {activePartners.map((partner) => (
                    <option key={partner.id} value={partner.id}>
                      {partner.fullName}
                      {partner.documentNumber ? ` (${partner.documentNumber})` : ''}
                    </option>
                  ))}
                  {editingProduct?.partnerId &&
                    !activePartners.some(
                      (item) => item.id === editingProduct.partnerId,
                    ) && (
                      <option value={editingProduct.partnerId}>
                        {editingProduct.partner?.fullName ?? 'Socio actual'} (inactivo)
                      </option>
                    )}
                </select>
              </Field>

              <Field label="Unidad de medida" required>
                <div className="flex gap-2">
                  <select
                    required
                    value={productForm.unitOfMeasureId}
                    onChange={(event) =>
                      setProductForm((form) => ({
                        ...form,
                        unitOfMeasureId: event.target.value,
                      }))
                    }
                    disabled={referencesLoading}
                    className={`${inputClass} min-w-0`}
                  >
                    <option value="">Seleccionar unidad</option>
                    {activeUnits.map((unit) => (
                      <option key={unit.id} value={unit.id}>
                        {unit.name} ({unit.symbol ?? unit.code})
                      </option>
                    ))}
                  </select>
                  {canCreateUnit && (
                    <button
                      type="button"
                      onClick={() => openQuickCreate('unit')}
                      className={quickCreateButton}
                      title="Registrar una nueva unidad de medida sin salir del formulario"
                    >
                      <Plus size={15} />
                      Nueva
                    </button>
                  )}
                </div>
              </Field>

              <Field label="Tipo de producto">
                <select
                  value={productForm.hasVariants ? 'true' : 'false'}
                  disabled={Boolean(editingProduct)}
                  onChange={(event) => {
                    const nextHasVariants = event.target.value === 'true';
                    setProductForm((form) => ({
                      ...form,
                      hasVariants: nextHasVariants,
                      initialStock: nextHasVariants ? '' : form.initialStock,
                      purchasePrice: nextHasVariants ? '' : form.purchasePrice,
                      profitAmount: nextHasVariants ? '' : form.profitAmount,
                      minSalePrice: nextHasVariants ? '' : form.minSalePrice,
                    }));
                  }}
                  className={`${inputClass} min-w-0`}
                >
                  <option value="false">Sin variantes (producto único)</option>
                  <option value="true">Con variantes (tallas, números, colores)</option>
                </select>
              </Field>

              {!productForm.hasVariants && (
                <Field label="Stock inicial">
                  <input
                    type="number"
                    min={0}
                    step="0.0001"
                    disabled={Boolean(editingProduct)}
                    value={productForm.initialStock}
                    onChange={(event) =>
                      setProductForm((form) => ({
                        ...form,
                        initialStock: event.target.value,
                      }))
                    }
                    placeholder="0 (automático si queda vacío)"
                    className={inputClass}
                  />
                </Field>
              )}

              <div className="flex items-end">
                <label className="flex items-center gap-2 pb-2 text-sm text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={productForm.isActive}
                    onChange={(event) =>
                      setProductForm((form) => ({
                        ...form,
                        isActive: event.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500"
                  />
                  Producto activo
                </label>
              </div>
            </div>

            <section className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/40">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {productForm.hasVariants
                    ? 'Ubicación inicial'
                    : 'Precios y ubicación inicial'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {productForm.hasVariants
                    ? 'Los precios de compra, ganancia y venta se configurarán directamente en cada variante del producto.'
                    : 'El precio de venta se calcula automáticamente sumando la ganancia en bolivianos (Bs). Si el producto no tiene variantes y eliges un almacén, se cargará automáticamente en inventario (en 0 si no indicas stock inicial).'}
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {!productForm.hasVariants && (
                  <>
                    <Field label="Precio de compra" required={!editingProduct}>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={productForm.purchasePrice}
                        onChange={(event) =>
                          changeProductPriceField(
                            'purchasePrice',
                            event.target.value,
                          )
                        }
                        placeholder="0.00"
                        className={inputClass}
                      />
                    </Field>

                    <Field label="Ganancia (Bs)">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={productForm.profitAmount}
                        onChange={(event) =>
                          changeProductPriceField(
                            'profitAmount',
                            event.target.value,
                          )
                        }
                        placeholder="Ej. 1.50"
                        className={inputClass}
                      />
                    </Field>

                    <Field label="Precio de venta (calculado)">
                      <input
                        readOnly
                        disabled
                        value={
                          productSalePricePreview
                            ? formatCurrency(Number(productSalePricePreview))
                            : '—'
                        }
                        className={inputClass}
                      />
                    </Field>

                    <Field label="Precio mínimo de venta">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={productForm.minSalePrice}
                        onChange={(event) =>
                          changeProductPriceField(
                            'minSalePrice',
                            event.target.value,
                          )
                        }
                        placeholder="Igual al precio de venta"
                        className={inputClass}
                      />
                    </Field>
                  </>
                )}

                <Field label="Sucursal">
                  <select
                    value={productForm.branchId}
                    onChange={(event) => handleBranchChange(event.target.value)}
                    disabled={referencesLoading || !canReadBranch}
                    className={`${inputClass} min-w-0`}
                  >
                    <option value="">
                      {!canReadBranch
                        ? 'Sin permiso para ver sucursales'
                        : 'Seleccionar sucursal'}
                    </option>
                    {activeBranches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name} ({branch.code})
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="Almacén">
                  <select
                    value={productForm.warehouseId}
                    onChange={(event) =>
                      setProductForm((form) => ({
                        ...form,
                        warehouseId: event.target.value,
                      }))
                    }
                    disabled={referencesLoading || !canReadWarehouse}
                    className={`${inputClass} min-w-0`}
                  >
                    <option value="">
                      {!canReadWarehouse
                        ? 'Sin permiso para ver almacenes'
                        : 'Seleccionar almacén'}
                    </option>
                    {availableWarehouses.map((warehouse) => (
                      <option key={warehouse.id} value={warehouse.id}>
                        {warehouse.name} ({warehouse.code})
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              {!productForm.hasVariants && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Fórmula: precio de compra + ganancia (Bs). Si dejas vacío el
                  precio mínimo, se usará el precio de venta calculado.
                </p>
              )}
            </section>

            {quickCreate && (
              <section
                className="rounded-lg border border-blue-200 bg-blue-50/60 p-4 dark:border-blue-900 dark:bg-blue-950/20"
                onKeyDown={(event) => {
                  if (
                    event.key === 'Enter' &&
                    event.target instanceof HTMLInputElement
                  ) {
                    event.preventDefault();
                    void saveQuickCreate();
                  }
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {QUICK_CREATE_TITLES[quickCreate]}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      Se guardará y quedará seleccionada automáticamente en este
                      producto.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeQuickCreate}
                    disabled={quickSaving}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-blue-100 disabled:opacity-50 dark:hover:bg-blue-900/50"
                    aria-label="Cerrar registro rápido"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Nombre" required>
                    <input
                      autoFocus
                      maxLength={160}
                      value={quickForm.name}
                      onChange={(event) => changeQuickName(event.target.value)}
                      placeholder={
                        quickCreate === 'category'
                          ? 'Ej. Herramientas'
                          : quickCreate === 'brand'
                            ? 'Ej. 3M'
                            : 'Ej. Caja'
                      }
                      className={inputClass}
                    />
                  </Field>

                  <Field label="Código" required>
                    <input
                      maxLength={quickCreate === 'unit' ? 30 : 60}
                      value={quickForm.code}
                      onChange={(event) => changeQuickCode(event.target.value)}
                      placeholder="Se genera desde el nombre"
                      className={inputClass}
                    />
                  </Field>

                  {quickCreate === 'unit' && (
                    <>
                      <Field label="Símbolo" required>
                        <input
                          maxLength={20}
                          value={quickForm.symbol}
                          onChange={(event) =>
                            setQuickForm((form) => ({
                              ...form,
                              symbol: event.target.value,
                              symbolEdited: true,
                            }))
                          }
                          placeholder="Ej. cja"
                          className={inputClass}
                        />
                      </Field>

                      <Field label="Decimales">
                        <input
                          type="number"
                          min={0}
                          max={6}
                          step={1}
                          value={quickForm.decimalPlaces}
                          onChange={(event) =>
                            setQuickForm((form) => ({
                              ...form,
                              decimalPlaces: event.target.value,
                            }))
                          }
                          className={inputClass}
                        />
                      </Field>
                    </>
                  )}
                </div>

                {quickError && (
                  <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
                    {quickError}
                  </div>
                )}

                <div className="mt-3 flex flex-col-reverse justify-end gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={closeQuickCreate}
                    disabled={quickSaving}
                    className={secondaryButton}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveQuickCreate()}
                    disabled={quickSaving}
                    className={primaryButton}
                  >
                    {quickSaving && (
                      <Loader2 className="animate-spin" size={16} />
                    )}
                    Crear y seleccionar
                  </button>
                </div>
              </section>
            )}

            <Field label="Descripción">
              <textarea
                rows={3}
                maxLength={5000}
                value={productForm.description}
                onChange={(event) =>
                  setProductForm((form) => ({
                    ...form,
                    description: event.target.value,
                  }))
                }
                placeholder="Descripción o características generales del producto"
                className={inputClass}
              />
            </Field>

            <div className="space-y-2">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Imagen del producto
              </span>

              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <div className="relative flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-900">
                  {productForm.imageUrl ? (
                    <NextImage
                      alt="Vista previa del producto"
                      className="h-full w-full object-cover"
                      height={112}
                      src={productForm.imageUrl}
                      unoptimized
                      width={112}
                    />
                  ) : (
                    <ImagePlus aria-hidden className="text-slate-400" size={30} />
                  )}
                  {imageProcessing && (
                    <div className="absolute inset-0 flex items-center justify-center bg-white/70 dark:bg-slate-950/70">
                      <Loader2 className="animate-spin text-blue-700 dark:text-blue-400" size={22} />
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(event) => void handleProductImageFile(event)}
                  />

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      disabled={imageProcessing}
                      className={secondaryButton}
                    >
                      <ImagePlus size={16} />
                      Subir imagen
                    </button>

                    <button
                      type="button"
                      onClick={() => setImageCaptureOpen(true)}
                      disabled={imageProcessing}
                      className={secondaryButton}
                    >
                      <Camera size={16} />
                      Tomar foto
                    </button>

                    {productForm.imageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setProductForm((form) => ({
                            ...form,
                            imageUrl: '',
                          }))
                        }
                        disabled={imageProcessing}
                        className={secondaryButton}
                      >
                        <X size={16} />
                        Quitar
                      </button>
                    )}
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Puedes cargar una imagen (JPG, PNG o WebP) o activar la
                    cámara para tomar la fotografía. La imagen se optimiza
                    automáticamente.
                  </p>
                </div>
              </div>
            </div>

            {!editingProduct && canCreateBarcode && (
              <div className="space-y-2">
                <Field label="Código de barras">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <div className="relative min-w-0 flex-1">
                      <Barcode className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
                      <input
                        maxLength={120}
                        value={productForm.barcode}
                        onChange={(event) =>
                          setProductForm((form) => ({
                            ...form,
                            barcode: event.target.value,
                          }))
                        }
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                          }
                        }}
                        placeholder="Escanea o escribe el código de barras"
                        autoComplete="off"
                        className={`${inputClass} pl-9`}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => setScannerOpen(true)}
                      className={secondaryButton}
                    >
                      <Camera size={16} />
                      Escanear con cámara
                    </button>

                    {productForm.barcode && (
                      <button
                        type="button"
                        onClick={() =>
                          setProductForm((form) => ({ ...form, barcode: '' }))
                        }
                        className={secondaryButton}
                        title="Quitar código de barras"
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                </Field>

                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Puedes escanear con la cámara del celular o usar un lector USB
                  o Bluetooth. El lector escribe el código automáticamente en
                  este campo.
                </p>

                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Al guardar, el código quedará asociado a la variante
                  predeterminada del producto.
                </p>
              </div>
            )}

            {(!activeCategories.length || !activeUnits.length) && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
                Aún no tienes {!activeCategories.length ? 'categorías' : ''}
                {!activeCategories.length && !activeUnits.length ? ' ni ' : ''}
                {!activeUnits.length ? 'unidades de medida' : ''} activas. Usa
                los botones <strong>Nueva</strong> junto a cada campo para
                crearlas sin salir de este formulario.
              </div>
            )}

            <div className="flex flex-col-reverse justify-end gap-2 border-t border-slate-200 pt-4 sm:flex-row dark:border-slate-800">
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className={secondaryButton}
                disabled={saving}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || referencesLoading}
                className={primaryButton}
              >
                {saving && <Loader2 className="animate-spin" size={16} />}
                {editingProduct ? 'Guardar cambios' : 'Crear producto'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {selectedProduct && (
        <Modal
          description={`Código: ${selectedProduct.code} · Variantes y códigos de barras`}
          onClose={() => {
            setSelectedProduct(null);
            setDetailError('');
          }}
          title={selectedProduct.name}
          wide
        >
          <div className="space-y-5">
            {detailError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
                {detailError}
              </div>
            )}

            <div className="grid gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4 dark:bg-slate-900">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Categoría</p>
                <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                  {selectedProduct.category?.name ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Marca</p>
                <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                  {selectedProduct.brand?.name ?? 'Sin marca'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Socio</p>
                <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                  {resolvePartnerName(selectedProduct)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Estado</p>
                <div className="mt-1">
                  <StatusLabel active={selectedProduct.isActive} />
                </div>
              </div>
            </div>

            <div className="grid gap-3 rounded-lg border border-slate-200 p-4 sm:grid-cols-4 dark:border-slate-800">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Precio de compra
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {formatOptionalCurrency(selectedProduct.purchasePrice)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ganancia
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {formatOptionalCurrency(selectedProduct.profitAmount)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Precio de venta
                </p>
                <p className="mt-1 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatOptionalCurrency(selectedProduct.salePrice)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Precio mínimo
                </p>
                <p className="mt-1 text-sm font-semibold text-amber-700 dark:text-amber-400">
                  {formatOptionalCurrency(selectedProduct.minSalePrice)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  Variantes del producto
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Cada variante tiene su propio SKU y atributos.
                </p>
              </div>
              {canCreateVariant && selectedProduct.isActive && (
                <button
                  type="button"
                  onClick={openCreateVariant}
                  className={primaryButton}
                >
                  <CirclePlus size={16} />
                  Nueva variante
                </button>
              )}
            </div>

            {detailLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
                <Loader2 className="animate-spin" size={18} />
                Cargando información...
              </div>
            ) : !canReadVariants ? (
              <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                Tu usuario no tiene permiso para consultar las variantes.
              </p>
            ) : !selectedProduct.variants?.length ? (
              <div className="rounded-lg border border-dashed border-slate-300 px-4 py-10 text-center dark:border-slate-700">
                <Box className="mx-auto text-slate-400" size={28} />
                <p className="mt-2 font-medium text-slate-800 dark:text-slate-200">
                  Este producto todavía no tiene variantes.
                </p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Registra una variante para asignarle SKU y códigos de barras.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {selectedProduct.variants.map((variant) => (
                  <article
                    key={variant.id}
                    className="rounded-lg border border-slate-200 p-4 dark:border-slate-800"
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                            {variant.name}
                          </h4>
                          {variant.isDefault && (
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                              Predeterminada
                            </span>
                          )}
                          <StatusLabel active={variant.isActive} />
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          SKU: {variant.sku} · Unidad:{' '}
                          {variant.unitOfMeasure?.symbol ??
                            variant.unitOfMeasure?.name ??
                            '—'}
                        </p>

                        {variant.attributes &&
                          Object.keys(variant.attributes).length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-2">
                              {Object.entries(variant.attributes).map(
                                ([key, value]) => (
                                  <span
                                    key={key}
                                    className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                  >
                                    {ATTRIBUTE_LABELS[key] ?? key}:{' '}
                                    {key === 'sizeSystem'
                                      ? SIZE_SYSTEM_LABELS[String(value)] ??
                                        String(value)
                                      : String(value)}
                                  </span>
                                ),
                              )}
                            </div>
                          )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {canCreateBarcode && variant.isActive && (
                          <button
                            type="button"
                            onClick={() => {
                              setBarcodeVariant(variant);
                              setBarcodeForm(EMPTY_BARCODE_FORM);
                            }}
                            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                            title="Agregar código de barras"
                          >
                            <Barcode size={18} />
                          </button>
                        )}

                        {canUpdateVariant && (
                          <button
                            type="button"
                            onClick={() => void changeVariantStatus(variant)}
                            disabled={saving}
                            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title={variant.isActive ? 'Desactivar variante' : 'Activar variante'}
                          >
                            {variant.isActive ? (
                              <X size={17} />
                            ) : (
                              <Check size={17} />
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 grid gap-3 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-4 dark:bg-slate-900">
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">
                          Compra
                        </p>
                        <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          {formatOptionalCurrency(variant.purchasePrice)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">
                          Ganancia
                        </p>
                        <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          {formatOptionalCurrency(variant.profitAmount)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">
                          Venta
                        </p>
                        <p className="mt-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatOptionalCurrency(variant.salePrice)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">
                          Mínimo
                        </p>
                        <p className="mt-0.5 font-semibold text-amber-700 dark:text-amber-400">
                          {formatOptionalCurrency(variant.minSalePrice)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Códigos de barras
                      </p>

                      {variant.barcodes.length === 0 ? (
                        <p className="text-sm text-slate-400">
                          Sin códigos de barras registrados.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {variant.barcodes.map((barcode) => (
                            <span
                              key={barcode.id}
                              className="inline-flex items-center gap-2 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300"
                            >
                              <Barcode size={14} />
                              {barcode.barcode}
                              {barcode.type && (
                                <span className="text-slate-400">
                                  ({barcode.type})
                                </span>
                              )}
                              {barcode.isPrimary && (
                                <span className="font-medium text-blue-700 dark:text-blue-400">
                                  Principal
                                </span>
                              )}
                              {canDeleteBarcode && (
                                <button
                                  type="button"
                                  onClick={() => void removeBarcode(barcode)}
                                  disabled={saving}
                                  className="rounded p-0.5 text-slate-400 hover:text-red-600"
                                  title="Eliminar código"
                                >
                                  <X size={13} />
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}

      {variantModalOpen && selectedProduct && (
        <Modal
          description={`Producto: ${selectedProduct.name} (${selectedProduct.code})`}
          onClose={() => setVariantModalOpen(false)}
          title={editingVariant ? 'Editar variante' : 'Nueva variante'}
        >
          <form onSubmit={saveVariant} className="space-y-4">
            {!editingVariant && (
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() =>
                    setVariantForm((prev) => ({ ...prev, mode: 'single' }))
                  }
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition ${
                    variantForm.mode === 'single'
                      ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-800 dark:text-blue-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Plus size={14} />
                  Una variante
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setVariantForm((prev) => ({ ...prev, mode: 'batch' }))
                  }
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition ${
                    variantForm.mode === 'batch'
                      ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-800 dark:text-blue-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Layers size={14} />
                  Lote por tallas
                </button>
              </div>
            )}

            <Field label="Sistema de tallas o numeración">
              <select
                value={variantForm.sizeSystem}
                onChange={(event) => {
                  const nextSystem = event.target.value;
                  setVariantForm((form) => ({
                    ...form,
                    sizeSystem: nextSystem,
                    selectedSizes: [],
                  }));
                }}
                className={inputClass}
              >
                {SIZE_SYSTEMS.map((system) => (
                  <option key={system.value} value={system.value}>
                    {system.label}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Color">
              <input
                value={variantForm.color}
                onChange={(event) => {
                  const color = event.target.value;
                  updateVariantFields((form) => ({ ...form, color }));
                }}
                placeholder="Ej. Negro, Blanco, Azul"
                className={inputClass}
              />
            </Field>

            {variantForm.mode === 'batch' && !editingVariant ? (
              <div className="space-y-3 rounded-lg border border-blue-200/80 bg-blue-50/40 p-3.5 dark:border-blue-900/70 dark:bg-blue-950/20">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Selecciona las tallas a crear
                  </span>
                  {selectedSizeSystem.sizes.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setVariantForm((form) => ({
                          ...form,
                          selectedSizes:
                            form.selectedSizes.length ===
                            selectedSizeSystem.sizes.length
                              ? []
                              : [...selectedSizeSystem.sizes],
                        }))
                      }
                      className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                    >
                      {variantForm.selectedSizes.length ===
                      selectedSizeSystem.sizes.length
                        ? 'Limpiar tallas'
                        : 'Seleccionar todas'}
                    </button>
                  )}
                </div>

                {selectedSizeSystem.sizes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedSizeSystem.sizes.map((size) => {
                      const active = variantForm.selectedSizes.includes(size);
                      return (
                        <button
                          key={size}
                          type="button"
                          onClick={() => toggleBatchSize(size)}
                          className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                            active
                              ? 'border-blue-600 bg-blue-700 text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                          }`}
                        >
                          {size}
                        </button>
                      );
                    })}
                  </div>
                )}

                <Field label="Otras tallas (separadas por coma)">
                  <input
                    value={variantForm.customBatchSizes}
                    onChange={(event) =>
                      setVariantForm((form) => ({
                        ...form,
                        customBatchSizes: event.target.value,
                      }))
                    }
                    placeholder="Ej. S, M, L, XL o 37, 38, 39"
                    className={inputClass}
                  />
                </Field>

                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Se generarán{' '}
                  <strong>{batchSizes.length}</strong> variante(s) con SKU y
                  nombre automáticos
                  {batchSizes.length > 0
                    ? `: ${batchSizes
                        .map((s) =>
                          buildAutoVariantName(
                            selectedProduct.name,
                            variantForm.color,
                            s,
                            variantForm.presentation,
                          ),
                        )
                        .slice(0, 3)
                        .join(' · ')}${batchSizes.length > 3 ? '...' : ''}`
                    : '.'}
                </p>
              </div>
            ) : (
              <>
                <Field label="Talla / Número">
                  <input
                    value={variantForm.size}
                    onChange={(event) => {
                      const size = event.target.value;
                      updateVariantFields((form) => ({ ...form, size }));
                    }}
                    placeholder={
                      variantForm.sizeSystem === 'APPAREL_ALPHA'
                        ? 'Ej. M, L, XL'
                        : variantForm.sizeSystem === 'FOOTWEAR_EU'
                          ? 'Ej. 38, 40, 42'
                          : 'Ej. 42, M, XL'
                    }
                    className={inputClass}
                  />
                </Field>

                {selectedSizeSystem.sizes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedSizeSystem.sizes.map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => {
                          updateVariantFields((form) => ({ ...form, size }));
                        }}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                          variantForm.size === size
                            ? 'border-blue-600 bg-blue-700 text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nombre de la variante" required>
                    <input
                      required
                      maxLength={160}
                      value={variantForm.name}
                      onChange={(event) =>
                        setVariantForm((form) => ({
                          ...form,
                          name: event.target.value,
                          nameEdited: true,
                        }))
                      }
                      placeholder="Automático según color y talla"
                      className={inputClass}
                    />
                  </Field>

                  <Field label="SKU" required>
                    <input
                      required
                      maxLength={80}
                      disabled={Boolean(editingVariant)}
                      value={variantForm.sku}
                      onChange={(event) =>
                        setVariantForm((form) => ({
                          ...form,
                          sku: event.target.value.toUpperCase(),
                          skuEdited: true,
                        }))
                      }
                      placeholder="Automático desde el producto"
                      className={inputClass}
                    />
                  </Field>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    El nombre y el SKU se generan automáticamente; puedes
                    editarlos si lo necesitas.
                  </span>
                  {(variantForm.nameEdited || variantForm.skuEdited) && (
                    <button
                      type="button"
                      onClick={() =>
                        setVariantForm((form) => ({
                          ...form,
                          nameEdited: false,
                          skuEdited: false,
                          name: buildAutoVariantName(
                            selectedProduct.name,
                            form.color,
                            form.size,
                            form.presentation,
                          ),
                          sku: buildAutoVariantSku(
                            selectedProduct.code,
                            selectedProduct.name,
                            form.color,
                            form.size,
                            form.presentation,
                          ),
                        }))
                      }
                      className="font-medium text-blue-700 hover:underline dark:text-blue-400"
                    >
                      Restablecer automáticos
                    </button>
                  )}
                </div>
              </>
            )}

            <section className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/40">
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Precios de esta variante
                </h4>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Define el precio de compra, ganancia y precio de venta.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Precio de compra">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={variantForm.purchasePrice}
                    onChange={(event) =>
                      changeVariantPriceField(
                        'purchasePrice',
                        event.target.value,
                      )
                    }
                    placeholder="0.00"
                    className={inputClass}
                  />
                </Field>

                <Field label="Ganancia (Bs)">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={variantForm.profitAmount}
                    onChange={(event) =>
                      changeVariantPriceField(
                        'profitAmount',
                        event.target.value,
                      )
                    }
                    placeholder="Ej. 1.50"
                    className={inputClass}
                  />
                </Field>

                <Field label="Precio de venta (calculado)">
                  <input
                    readOnly
                    disabled
                    value={
                      variantSalePricePreview
                        ? formatCurrency(Number(variantSalePricePreview))
                        : '—'
                    }
                    className={inputClass}
                  />
                </Field>

                <Field label="Precio mínimo de venta">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={variantForm.minSalePrice}
                    onChange={(event) =>
                      changeVariantPriceField(
                        'minSalePrice',
                        event.target.value,
                      )
                    }
                    placeholder="Igual al precio de venta"
                    className={inputClass}
                  />
                </Field>
              </div>
            </section>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() =>
                  setVariantForm((form) => ({
                    ...form,
                    showAdvanced: !form.showAdvanced,
                  }))
                }
                className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-900/50"
              >
                <span className="inline-flex items-center gap-1.5">
                  <SlidersHorizontal size={14} />
                  Opciones avanzadas (unidad, presentación y predeterminada)
                </span>
                <span>{variantForm.showAdvanced ? 'Ocultar' : 'Mostrar'}</span>
              </button>

              {variantForm.showAdvanced && (
                <div className="space-y-4 border-t border-slate-200 p-4 dark:border-slate-800">
                  <Field label="Unidad de medida" required>
                    <select
                      required
                      value={variantForm.unitOfMeasureId}
                      onChange={(event) =>
                        setVariantForm((form) => ({
                          ...form,
                          unitOfMeasureId: event.target.value,
                        }))
                      }
                      className={inputClass}
                    >
                      <option value="">Seleccionar unidad</option>
                      {activeUnits.map((unit) => (
                        <option key={unit.id} value={unit.id}>
                          {unit.name} ({unit.symbol ?? unit.code})
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Presentación">
                    <input
                      value={variantForm.presentation}
                      onChange={(event) => {
                        const presentation = event.target.value;
                        updateVariantFields((form) => ({
                          ...form,
                          presentation,
                        }));
                      }}
                      placeholder="Ej. Caja de 12 unidades"
                      className={inputClass}
                    />
                  </Field>

                  <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={variantForm.isDefault}
                      onChange={(event) =>
                        setVariantForm((form) => ({
                          ...form,
                          isDefault: event.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500"
                    />
                    Establecer como variante predeterminada
                  </label>
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse justify-end gap-2 border-t border-slate-200 pt-4 sm:flex-row dark:border-slate-800">
              <button
                type="button"
                onClick={() => setVariantModalOpen(false)}
                className={secondaryButton}
                disabled={saving}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={
                  saving ||
                  !activeUnits.length ||
                  (!editingVariant &&
                    variantForm.mode === 'batch' &&
                    batchSizes.length === 0)
                }
                className={primaryButton}
              >
                {saving && <Loader2 className="animate-spin" size={16} />}
                {editingVariant
                  ? 'Guardar cambios'
                  : variantForm.mode === 'batch'
                    ? `Crear ${batchSizes.length || ''} variante(s)`
                    : 'Crear variante'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {barcodeVariant && (
        <Modal
          description={`Variante: ${barcodeVariant.name} · SKU: ${barcodeVariant.sku}`}
          onClose={() => setBarcodeVariant(null)}
          title="Agregar código de barras"
        >
          <form onSubmit={saveBarcode} className="space-y-4">
            <Field label="Código de barras" required>
              <input
                required
                maxLength={120}
                autoFocus
                value={barcodeForm.barcode}
                onChange={(event) =>
                  setBarcodeForm((form) => ({
                    ...form,
                    barcode: event.target.value,
                  }))
                }
                placeholder="Escanea o escribe el código"
                className={inputClass}
              />
            </Field>

            <Field label="Tipo de código">
              <select
                value={barcodeForm.type}
                onChange={(event) =>
                  setBarcodeForm((form) => ({
                    ...form,
                    type: event.target.value,
                  }))
                }
                className={inputClass}
              >
                <option value="">No especificado</option>
                <option value="EAN13">EAN-13</option>
                <option value="EAN8">EAN-8</option>
                <option value="UPC">UPC</option>
                <option value="CODE128">CODE-128</option>
                <option value="CODE39">CODE-39</option>
                <option value="QR">QR</option>
                <option value="OTHER">Otro</option>
              </select>
            </Field>

            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={barcodeForm.isPrimary}
                onChange={(event) =>
                  setBarcodeForm((form) => ({
                    ...form,
                    isPrimary: event.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500"
              />
              Establecer como código principal
            </label>

            <div className="flex flex-col-reverse justify-end gap-2 border-t border-slate-200 pt-4 sm:flex-row">
              <button
                type="button"
                onClick={() => setBarcodeVariant(null)}
                className={secondaryButton}
                disabled={saving}
              >
                Cancelar
              </button>
              <button type="submit" disabled={saving} className={primaryButton}>
                {saving && <Loader2 className="animate-spin" size={16} />}
                Registrar código
              </button>
            </div>
          </form>
        </Modal>
      )}

      {scannerOpen && (
        <BarcodeScannerModal
          onDetected={(value) => {
            setProductForm((form) => ({ ...form, barcode: value }));
            setScannerOpen(false);
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}

      {imageCaptureOpen && (
        <ProductImageCaptureModal
          onCapture={(dataUrl) => {
            setProductForm((form) => ({ ...form, imageUrl: dataUrl }));
            setImageCaptureOpen(false);
          }}
          onClose={() => setImageCaptureOpen(false)}
        />
      )}
    </main>
  );
}
