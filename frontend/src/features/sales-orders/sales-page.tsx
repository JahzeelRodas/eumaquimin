'use client';

import { usePermissions } from '@/hooks/use-permissions';
import { AdminSalesPage } from './admin-sales-page';
import { SellerSalesPage } from './seller-sales-page';

/**
 * Un vendedor registra ventas en borrador; un administrador o gerente las
 * confirma. El backend aplica el alcance real por sucursal y vendedor.
 */
export function SalesPage(): React.JSX.Element {
  const { can } = usePermissions();
  const isSellerView =
    can('sales.sale.create') && !can('sales.sale.authorize') && !can('sales.sale.cancel');

  return isSellerView ? <SellerSalesPage /> : <AdminSalesPage />;
}
