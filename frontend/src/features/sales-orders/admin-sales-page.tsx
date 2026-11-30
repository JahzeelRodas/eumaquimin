'use client';

import { usePathname, useRouter } from 'next/navigation';
import * as React from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { usePermissions } from '@/hooks/use-permissions';
import { Table, TableHeader, TableBody, TableRow, TableCell, TableHead } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { DeleteIcon, EditIcon, SearchIcon, PlusIcon } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { formatCurrency } from '@/lib/format';
import { formatDate } from '@/lib/format';

export function AdminSalesPage() {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const { can } = usePermissions();

  // Only admins can access
  if (!user?.isSuperAdmin) {
    router.push('/dashboard');
    return null;
  }

  // State
  const [sales, setSales] = React.useState<any[]>([]);
  const [search, setSearch] = React.useState('');
  const [filterSeller, setFilterSeller] = React.useState('');
  const [filterStatus, setFilterStatus] = React.useState<'all' | 'confirmed' | 'draft' | 'cancelled'>('all');
  const [isLoading, setIsLoading] = React.useState(true);

  // Load sales
  React.useEffect(() => {
    let cancelled = false;
    apiFetch('/api/v1/sales-orders?isActive=true', {
      skipAuthRefresh: true,
    })
      .then((result: any) => {
        if (cancelled) return;
        setSales(result.data?.rows || []);
        setIsLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error('Error loading sales:', error);
        setIsLoading(false);
      });
  }, []);

  // Filter sales
  const filteredSales = sales.filter((sale) => {
    const matchesSeller = !filterSeller || (sale.seller && sale.seller.id === filterSeller);
    const matchesStatus = filterStatus === 'all' 
      ? true 
      : sale.status === filterStatus;
    const matchesSearch = !search || 
      sale.code?.includes(search) || 
      (sale.notes?.includes(search)) ||
      (sale.seller?.fullName?.includes(search));
    return matchesSeller && matchesStatus && matchesSearch;
  });

  // Delete sale
  const handleDelete = async (id: string) => {
    if (!window.confirm('¿Está seguro de eliminar esta venta?')) return;
    try {
      await apiFetch(`/api/v1/sales-orders/${id}`, {
        method: 'DELETE',
        skipAuthRefresh: true,
      });
      router.refresh();
    } catch (err: any) {
      console.error('Error deleting sale:', err);
    }
  };

  // Reassign sale
  const handleReassign = async (id: string, newSellerId: string, reason: string) => {
    try {
      await apiFetch(`/api/v1/sales-orders/${id}/reassign-seller`, {
        method: 'PUT',
        body: { newSellerId },
        skipAuthRefresh: true,
      });
      router.refresh();
    } catch (err: any) {
      console.error('Error reassigning sale:', err);
    }
  };

  return (
    <div className="pace">
      <h1 className="mt-6 text-3xl font-bold tracking-tight text-foreground">
        Administración de Ventas
      </h1>

      {/* Filters */}
      <div className="mb-6">
        <div className="flex gap-3">
          <input
            type="text"
            placeholder="Buscar por código o vendedor..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as any)}
            className="rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
          >
            <option value="all">Todos</option>
            <option value="confirmed">Confirmadas</option>
            <option value="draft">Borrador</option>
            <option value="cancelled">Canceladas</option>
          </select>
          <select
            onChange={(e) => setFilterSeller(e.target.value)}
            className="rounded border-border px-3 py-2 text-sm ms-2 focus:outline-none focus:ring-2 focus:ring-primary/20"
          >
            <option value="">Todos los vendedores</option>
            {/* Seller options would be populated dynamically */}
          </select>
        </div>
      </div>

      {/* Sales table */}
      <div className="border rounded overflow-hidden">
        <Table>
          <TableHeader>
            <TableHead>N° Venta</TableHead>
            <TableHead>Vendedor</TableHead>
            <TableHead>Fecha</TableHead>
            <TableHead>Estado</TableHead>
            <TableHead>Total</TableHead>
            <TableHead>Actions</TableHead>
          </TableHeader>
          <TableBody>
            {filteredSales.map((sale) => (
              <TableRow key={sale.id}>
                <TableCell>{sale.code}</TableCell>
                <TableCell>
                  {sale.seller?.fullName || '—'}
                </TableCell>
                <TableCell>
                  {sale.orderDate ? new Date(sale.orderDate).toLocaleDateString() : '—'}
                </TableCell>
                <TableCell>
                  <span className={cn(
                    'px-2 py-1 rounded text-xs font-medium',
                    sale.status === 'confirmed' ? 'bg-green-100 text-green-800' : 
                    sale.status === 'draft' ? 'bg-yellow-100 text-yellow-800' : 
                    'bg-red-100 text-red-800'
                  )}>
                    {sale.status}
                  </span>
                </TableCell>
                <TableCell>{formatCurrency(sale.total || 0)}</TableCell>
                <TableCell className="flex gap-2">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <EditIcon className="size-4 hover:text-primary" aria-hidden />
                    </TooltipTrigger>
                    <TooltipContent>Ver detalles</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <DeleteIcon className="size-4 hover:text-destructive" aria-hidden />
                    </TooltipTrigger>
                    <TooltipContent>Eliminar</TooltipContent>
                  </Tooltip>
                  {can('sales-orders.sale.reassign') && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <EditIcon className="size-4 hover:text-primary" aria-hidden />
                      </TooltipTrigger>
                      <TooltipContent>Reasignar</TooltipContent>
                    </Tooltip>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        {isLoading ? (
          <div className="p-4">
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-6 w-40" />
          </div>
        ) : filteredSales.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm text-muted-foreground">No se encontraron ventas</p>
          </div>
        ) : null}
      </div>

      {/* Reassignment dialog */}
      {can('sales-orders.sale.reassign') && (
        <Dialog open={false} onOpenChange={(open) => {}} modal>
          <DialogContent className="p-0">
            <DialogTitle>Reasignar venta</DialogTitle>
            <DialogDescription>
              Selecciona un vendedor y un motivo para reasignar la venta.
            </DialogDescription>
            <form
              className="p-6 space-y-4"
              style={{ maxWidth: '480px', width: '100%' }}
            >
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">
                    Nuevo vendedor
                  </label>
                  <select
                    disabled={isLoading}
                    className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="">Seleccionar vendedor</option>
                    {/* Seller options would be populated dynamically */}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">
                    Motivo
                  </label>
                  <textarea
                    disabled={isLoading}
                    rows={3}
                    className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                    placeholder="Ej: Venta registrada desde tablet equivocada"
                  ></textarea>
                </div>
              </div>
              <div className="flex gap-3">
                <Button
                  type="button"
                  disabled={isLoading}
                  variant="default"
                  onClick={() => handleReassign(sales[0]?.id || '', '', '')}
                >
                  Reasignar
                </Button>
                <Button
                  type="button"
                  disabled={isLoading}
                  variant="outline"
                  onClick={() => {}}
                >
                  Cancelar
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}