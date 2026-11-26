'use client';

import * as React from 'react';
import { ErrorState } from '@/components/shared/error-state';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}): React.JSX.Element {
  React.useEffect(() => {
    console.error('Error no controlado en la interfaz', error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-lg space-y-4">
        <div className="text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-xl bg-primary text-lg font-black text-primary-foreground">
            E
          </span>
          <h1 className="mt-4 text-xl font-bold">Ocurrió un error inesperado</h1>
          <p className="text-sm text-muted-foreground">
            La interfaz encontró un problema. Puede reintentar la operación.
          </p>
        </div>
        <ErrorState error={error} onRetry={reset} />
        {error.digest ? (
          <p className="text-center font-mono text-xs text-muted-foreground">
            digest: {error.digest}
          </p>
        ) : null}
      </div>
    </div>
  );
}
