import * as React from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export function PageSkeleton({ className }: { className?: string }): React.JSX.Element {
  return (
    <div className={cn('space-y-6', className)} aria-busy="true" aria-label="Cargando contenido">
      <div className="space-y-2 border-b border-border pb-5">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-4 w-full max-w-xl" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-28 w-full" />
        ))}
      </div>
      <Skeleton className="h-72 w-full" />
    </div>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }): React.JSX.Element {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Cargando tabla">
      <Skeleton className="h-10 w-full" />
      {Array.from({ length: rows }).map((_, index) => (
        <Skeleton key={index} className="h-12 w-full" />
      ))}
    </div>
  );
}
