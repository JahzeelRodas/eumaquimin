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
import { DeleteIcon, EditIcon, PlusIcon } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';

export function InventoryPage() {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const { can } = usePermissions();

  // Table data state
  const [rows, setRows] = React.useState<any[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);
  const [search, setSearch] = React.useState('');
  const [productId, setProductId] = React.useState<string | null>();

  // Form state
  const [isCreating, setIsCreating] = React.useState(false);
  const [formData, setFormData] = React.useState({
    productId: '',
    warehouseId: '',
    quantity: 0,
    minStockLevel: 0,
    isActive: true,
  });
  const [formMode, setFormMode] = React.useState<'create' | 'update'>('create');
  const [editingId, setEditingId] = React.useState<string | null>(null);

  // Load inventory
  React.useEffect(() => {
    let cancelled = false;
    apiFetch(`/api/v1/warehouse-stock?page=${page}&pageSize=${pageSize}&search=${search}&productId=${productId || ''}`, {
      skipAuthRefresh: true,
    })
      .then((result: any) => {
        if (cancelled) return;
        setRows(result.data?.rows ?? []);
        setTotal(result.data?.total ?? 0);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error('Error loading inventory:', error);
      })
      .finally(() => {
        if (!cancelled) setSearch('');
      });
  }, [page, pageSize, search, productId]);

  // Create inventory
  const handleCreate = () => {
    setIsCreating(true);
    apiFetch('/api/v1/warehouse-stock', {
      method: 'POST',
      body: {
        productId: formData.productId,
        warehouseId: formData.warehouseId,
        quantity: formData.quantity,
        minStockLevel: formData.minStockLevel,
        isActive: formData.isActive,
      },
      skipAuthRefresh: true,
    })
      .then(() => {
        setIsCreating(false);
        setFormData({ productId: '', warehouseId: '', quantity: 0, minStockLevel: 0, isActive: true });
        setFormMode('create');
        router.refresh();
      })
      .catch((err: any) => {
        setIsCreating(false);
        console.error('Error creating inventory:', err);
      });
  };

  // Update inventory
  const handleUpdate = () => {
    setIsCreating(true);
    apiFetch(`/api/v1/warehouse-stock/${editingId}`, {
      method: 'PATCH',
      body: {
        quantity: formData.quantity,
        minStockLevel: formData.minStockLevel,
        isActive: formData.isActive,
      },
      skipAuthRefresh: true,
    })
      .then(() => {
        setIsCreating(false);
        setFormData({ productId: '', warehouseId: '', quantity: 0, minStockLevel: 0, isActive: true });
        setFormMode('create');
        setEditingId(null);
        router.refresh();
      })
      .catch((err: any) => {
        setIsCreating(false);
        console.error('Error updating inventory:', err);
      });
  };

  // Delete inventory
  const handleDelete = async (id: string) => {
    if (!window.confirm('¿Está seguro de eliminar este registro de inventario?')) return;
    try {
      await apiFetch(`/api/v1/warehouse-stock/${id}`, {
        method: 'DELETE',
        skipAuthRefresh: true,
      });
      router.refresh();
    } catch (err: any) {
      console.error('Error deleting inventory:', err);
    }
  };

  return (
    <div className="pace">
      <h1 className="mt-6 text-3xl font-bold tracking-tight text-foreground">
        Inventario por Almacén
      </h1>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6 sm:mb-8">
        <div className="flex-1 sm:min-w-[300px]">
          <Table>
            <TableHeader>
              <TableHead>Producto</TableHead>
              <TableHead>Almacén</TableHead>
              <TableHead>Cantidad</TableHead>
              <TableHead>Stock Mínimo</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Acciones</TableHead>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.product?.name || '-'}</TableCell>
                  <TableCell>{row.warehouse?.name || '-'}</TableCell>
                  <TableCell>{row.quantity}</TableCell>
                  <TableCell>{row.minStockLevel}</TableCell>
                  <TableCell>
                    <span className={cn(
                      'px-2 py-1 rounded text-xs font-medium',
                      row.isActive ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                    )}>
                      {row.isActive ? 'Activo' : 'Inactivo'}
                    </span>
                  </TableCell>
                  <TableCell className="flex gap-2">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <EditIcon className="size-4 hover:text-primary" aria-hidden />
                      </TooltipTrigger>
                      <TooltipContent>Editar</TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <DeleteIcon className="size-4 hover:text-destructive" aria-hidden />
                      </TooltipTrigger>
                      <TooltipContent>Eliminar</TooltipContent>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}

              {/* Skeleton rows */}
              {search === '' && (
                <>
                  {Array(3).fill(0).map((_, i) => (
                    <TableRow key={i} className="border-t">
                      <TableCell>
                        <Skeleton className="h-6 w-40" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-6 w-40" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-6 w-20" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-6 w-20" />
                      </TableCell>
                      <TableCell />
                      <TableCell />
                    </TableRow>
                  ))}
                </>
              )}
            </TableBody>
          </Table>
        </div>

        {/* Form modal */}
        {can('warehouse-stock.read') && (
          <Dialog open={false} onOpenChange={() => setIsCreating} modal>
            <DialogContent className="p-0">
              <DialogTitle>Registrar inventario</DialogTitle>
              <DialogDescription>
                Seleccione el producto y almacén para configurar el inventario.
              </DialogDescription>
              <form
                className="p-6 space-y-4"
                style={{ maxWidth: '560px', width: '100%' }}
              >
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Producto <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={formData.productId}
                      onChange={(e) => setFormData({ ...formData, productId: e.target.value }) }
                      disabled={isCreating}
                      required
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                    >
                      <option value="">Seleccionar producto</option>
                      {/* Productos se cargarían aquí */}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Almacén <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={formData.warehouseId}
                      onChange={(e) => setFormData({ ...formData, warehouseId: e.target.value }) }
                      disabled={isCreating}
                      required
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                    >
                      <option value="">Seleccionar almacén</option>
                      {/* Almacenes se cargarían aquí */}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Cantidad actual <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      value={formData.quantity}
                      onChange={(e) => setFormData({ ...formData, quantity: Number(e.target.value) }) }
                      disabled={isCreating}
                      required
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                      min={0}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Stock mínimo <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      value={formData.minStockLevel}
                      onChange={(e) => setFormData({ ...formData, minStockLevel: Number(e.target.value) }) }
                      disabled={isCreating}
                      required
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                      min={0}
                    />
                  </div>
                </div>
                <div className="flex gap-3">
                  <Button
                    type="button"
                    disabled={isCreating}
                    variant="default"
                    onClick={handleCreate}
                    className="flex-1"
                  >
                    <PlusIcon className="size-4 me-2" aria-hidden /> Guardar
                  </Button>
                  {can('warehouse-stock.update') && (
                    <Button
                      type="button"
                      disabled={isCreating}
                      variant="outline"
                      onClick={() => setFormMode('update')}
                    >
                      Editar
                    </Button>
                  )}
                </div>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {/* Pagination and filters */}
      {can('warehouse-stock.read') && (
        <div className="mt-6 p-4 border-t border-border">
          <div className="flex flex-col sm:flex-row gap-4 items-end">
            <div className="flex gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por producto o almacén..."
                className="flex-1 rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSearch('')}
                disabled={isCreating}
              >
                Limpiar
              </Button>
            </div>
            <div className="flex gap-2">
              <label className="text-xs text-muted-foreground">Mostrar</label>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </div>
          </div>
          <div className="mt-3 flex justify-between text-sm text-muted-foreground">
            <span>Mostrando {Math.min((page - 1) * pageSize + 1, total)} - {Math.min(page * pageSize, total)} de {total} {Number(total) !== 1 ? 'registros' : 'registro'}</span>
            <span>
              <a
                href="/dashboard/inventory"
                className="underline text-primary hover:text-foreground"
              >
                Ver todos
              </a>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}