'use client';

import { useState } from 'react';
import { ClipboardList, Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { usePermissions } from '@/hooks/use-permissions';

import { AdminSalesPage } from './admin-sales-page';
import { SellerSalesPage } from './seller-sales-page';

type SalesView = 'manage' | 'create';

/**
 * Un vendedor registra ventas en borrador; un administrador o gerente las
 * confirma. Los usuarios con ambos permisos (por ejemplo, ADMIN) pueden
 * alternar entre registrar ventas y administrarlas.
 */
export function SalesPage(): React.JSX.Element {
  const { can } = usePermissions();
  const canCreate = can('sales.sale.create');
  const canManage =
    can('sales.sale.authorize') || can('sales.sale.cancel');
  const isSellerView = canCreate && !canManage;

  const [view, setView] = useState<SalesView>('manage');

  if (isSellerView) {
    return <SellerSalesPage />;
  }

  if (canCreate && canManage) {
    return (
      <div className="space-y-4">
        <div className="inline-flex rounded-lg border border-border bg-card p-1">
          <Button
            type="button"
            size="sm"
            variant={view === 'manage' ? 'default' : 'ghost'}
            onClick={() => setView('manage')}
          >
            <ClipboardList aria-hidden />
            Administrar ventas
          </Button>
          <Button
            type="button"
            size="sm"
            variant={view === 'create' ? 'default' : 'ghost'}
            onClick={() => setView('create')}
          >
            <Plus aria-hidden />
            Registrar venta
          </Button>
        </div>

        {view === 'create' ? (
          <SellerSalesPage adminMode />
        ) : (
          <AdminSalesPage />
        )}
      </div>
    );
  }

  return <AdminSalesPage />;
}
