'use client';

import { Download, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button, type ButtonProps } from '@/components/ui/button';
import { apiDownload, buildQuery, getErrorMessage } from '@/lib/api-client';

export interface ExportExcelButtonProps
  extends Omit<ButtonProps, 'children' | 'onClick'> {
  path: string;
  params?: Record<string, string | number | boolean | null | undefined>;
  fallbackFilename?: string;
  label?: string;
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

export function ExportExcelButton({
  path,
  params,
  fallbackFilename = 'exportacion.xlsx',
  label = 'Exportar Excel',
  variant = 'outline',
  size,
  disabled,
  className,
  ...props
}: ExportExcelButtonProps): React.JSX.Element {
  const [isExporting, setIsExporting] = useState(false);

  async function handleExport(): Promise<void> {
    setIsExporting(true);
    try {
      const query = buildQuery(params ?? {});
      const result = await apiDownload(`${path}${query}`, { fallbackFilename });
      triggerBrowserDownload(result.blob, result.filename);
      toast.success('Exportación generada', {
        description: result.filename,
      });
    } catch (error) {
      toast.error('No se pudo exportar a Excel', {
        description: getErrorMessage(error),
      });
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <Button
      {...props}
      type="button"
      variant={variant}
      size={size}
      className={className}
      disabled={disabled || isExporting}
      onClick={() => void handleExport()}
    >
      {isExporting ? (
        <Loader2 className="animate-spin" aria-hidden />
      ) : (
        <Download aria-hidden />
      )}
      {isExporting ? 'Exportando…' : label}
    </Button>
  );
}
