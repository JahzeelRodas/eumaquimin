import { ShieldX } from 'lucide-react';
import Link from 'next/link';
import type * as React from 'react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/shared/empty-state';

export interface ForbiddenStateProps {
  title?: string;
  description?: string;
}

export function ForbiddenState({
  title = 'No tiene permiso para ver esta sección',
  description = 'Su usuario no cuenta con el permiso requerido. Si necesita acceso, contacte al administrador del sistema.',
}: ForbiddenStateProps): React.JSX.Element {
  return (
    <EmptyState
      icon={ShieldX}
      title={title}
      description={description}
      action={
        <Button asChild variant="outline">
          <Link href="/dashboard">Volver al panel</Link>
        </Button>
      }
    />
  );
}
