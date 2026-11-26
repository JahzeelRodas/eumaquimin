import type { Metadata } from 'next';
import { ShieldX } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { ForbiddenState } from '@/components/shared/forbidden-state';

export const metadata: Metadata = { title: 'Sin permiso' };

export default function ForbiddenPage(): React.JSX.Element {
  return (
    <div className="space-y-6">
      <PageHeader
        icon={ShieldX}
        title="Acceso restringido"
        description="La ruta solicitada requiere permisos que su usuario no posee."
      />
      <ForbiddenState />
    </div>
  );
}
