'use client';

import * as React from 'react';
import { ErrorState } from '@/components/shared/error-state';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}): React.JSX.Element {
  React.useEffect(() => {
    console.error('Error en el panel', error);
  }, [error]);

  return (
    <div className="space-y-4 py-8">
      <div>
        <h1 className="text-xl font-bold">No se pudo mostrar esta sección</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Intente nuevamente. Si el problema persiste, comparta el traceId con el administrador.
        </p>
      </div>
      <ErrorState error={error} onRetry={reset} />
      {error.digest ? (
        <p className="font-mono text-xs text-muted-foreground">digest: {error.digest}</p>
      ) : null}
    </div>
  );
}
