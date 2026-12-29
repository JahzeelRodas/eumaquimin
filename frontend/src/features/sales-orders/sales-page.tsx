'use client';

import { useState } from 'react';
import { ClipboardList, Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { usePermissions } from '@/hooks/use-permissions';

import { AdminSalesPage } from './admin-sales-page';
import { SellerSalesPage } from './seller-sales-page';

type SalesView = 'manage' | 'create';

export function SalesPage(): React.JSX.Element {
  const { can } = usePermissions();
  const canCreate = can('sales.sale.create');
  const canManageOtherSellers = can('sales.sale.authorize');
  const canManageAny =
    canManageOtherSellers || can('sales.sale.cancel');

  const [view, setView] = useState<SalesView>('manage');

  // Vendedor puro: siempre entra directo a su POS sin selector de vendedor
  if (canCreate && !canManageAny) {
    return <SellerSalesPage />;
  }

  // Admin / Gerente / Supervisor con gestión de otros vendedores
  if (canCreate && canManageAny) {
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
          <SellerSalesPage adminMode={canManageOtherSellers} />
        ) : (
          <AdminSalesPage />
        )}
      </div>
    );
  }

  return <AdminSalesPage />;
}
