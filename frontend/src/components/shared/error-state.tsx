'use client';

import { AlertTriangle, Copy, RotateCcw } from 'lucide-react';
import * as React from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ApiError, getErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';

export interface ErrorStateProps {
  error: unknown;
  title?: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({
  error,
  title = 'No se pudo cargar la información',
  onRetry,
  className,
}: ErrorStateProps): React.JSX.Element {
  const [copied, setCopied] = React.useState(false);
  const traceId = error instanceof ApiError ? error.traceId : undefined;

  async function copyTraceId(): Promise<void> {
    if (!traceId) return;
    try {
      await navigator.clipboard.writeText(traceId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Alert variant="destructive" className={cn('items-start', className)}>
      <AlertTriangle aria-hidden />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="space-y-3">
        <p>{getErrorMessage(error)}</p>
        {traceId ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono text-muted-foreground">traceId: {traceId}</span>
            <Button type="button" variant="ghost" size="sm" onClick={copyTraceId}>
              <Copy className="size-3.5" aria-hidden />
              {copied ? 'Copiado' : 'Copiar'}
            </Button>
          </div>
        ) : null}
        {onRetry ? (
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <RotateCcw className="size-3.5" aria-hidden />
            Reintentar
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
