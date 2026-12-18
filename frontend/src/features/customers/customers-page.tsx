'use client';

import { usePathname, useRouter } from 'next/navigation';
import * as React from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { usePermissions } from '@/hooks/use-permissions';
import { Table, TableHeader, TableBody, TableRow, TableCell, TableHead } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { ExportExcelButton } from '@/components/shared/export-excel-button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { EditIcon, DeleteIcon, PlusIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';

export function CustomersPage() {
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

  // Form state
  const [isCreating, setIsCreating] = React.useState(false);
  const [formData, setFormData] = React.useState({
    legalName: '',
    tradeName: '',
    taxId: '',
    documentNumber: '',
    phone: '',
    email: '',
    address: '',
    status: 'ACTIVE',
    notes: '',
  });

  // Load customers
  React.useEffect(() => {
    let cancelled = false;
    apiFetch(`/api/v1/customers?page=${page}&pageSize=${pageSize}&search=${search}`, {
      skipAuthRefresh: true,
    })
      .then((result: any) => {
        if (cancelled) return;
        setRows(result.data?.rows ?? []);
        setTotal(result.data?.total ?? 0);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error('Error loading customers:', error);
      })
      .finally(() => {
        if (!cancelled) setSearch('');
      });
  }, [page, pageSize, search]);

  // Create customer
  const handleCreate = () => {
    setIsCreating(true);
    apiFetch('/api/v1/customers', {
      method: 'POST',
      body: {
        legalName: formData.legalName,
        tradeName: formData.tradeName || null,
        taxId: formData.taxId || null,
        documentNumber: formData.documentNumber || null,
        phone: formData.phone || null,
        email: formData.email?.toLowerCase() || null,
        address: formData.address || null,
        status: formData.status || 'ACTIVE',
        notes: formData.notes || null,
        createdByUserId: user?.id || null,
      },
      skipAuthRefresh: true,
    })
      .then(() => {
        setIsCreating(false);
        setFormData({
          legalName: '',
          tradeName: '',
          taxId: '',
          documentNumber: '',
          phone: '',
          email: '',
          address: '',
          status: 'ACTIVE',
          notes: '',
        });
        router.refresh();
      })
      .catch((err: any) => {
        setIsCreating(false);
        console.error('Error creating customer:', err);
      });
  };

  return (
    <div className="pace">
      <h1 className="mt-6 text-3xl font-bold tracking-tight text-foreground">
        Gestión de Clientes
      </h1>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6 sm:mb-8">
        <div className="flex-1 sm:min-w-[300px]">
          <Table>
            <TableHeader>
              <TableHead>Razón social</TableHead>
              <TableHead>Nombre comercial</TableHead>
              <TableHead>NIT</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Acciones</TableHead>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.legalName}</TableCell>
                  <TableCell>{row.tradeName || '-'}</TableCell>
                  <TableCell>{row.taxId || '-'}</TableCell>
                  <TableCell>
                    <span className={cn(
                      'px-2 py-1 rounded text-xs font-medium',
                      row.status === 'ACTIVE' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                    )}>
                      {row.status}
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
                        <Skeleton className="h-6 w-48" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-6 w-40" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-6 w-24" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-6 w-16" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-6 w-12" />
                      </TableCell>
                      <TableCell />
                    </TableRow>
                  ))}
                </>
              )}
            </TableBody>
          </Table>
        </div>

        {/* Form modal */}
        {can('customers.customer.create') && (
          <Dialog open={false} onOpenChange={() => setIsCreating} modal>
            <DialogContent className="p-0">
              <DialogTitle>Crear nuevo cliente</DialogTitle>
              <DialogDescription>
                Complete los campos para crear el nuevo cliente.
              </DialogDescription>
              <form className="p-6 space-y-4" style={{ maxWidth: '600px', width: '100%' }}>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Razón social <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.legalName}
                      onChange={(e) => setFormData({ ...formData, legalName: e.target.value })}
                      disabled={isCreating}
                      required
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                      placeholder="Ejm: COMPAÑÍA X"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Nombre comercial
                    </label>
                    <input
                      type="text"
                      value={formData.tradeName}
                      onChange={(e) => setFormData({ ...formData, tradeName: e.target.value })}
                      disabled={isCreating}
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                      placeholder="Opcional"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      NIT / Impuesto <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.taxId}
                      onChange={(e) => setFormData({ ...formData, taxId: e.target.value })}
                      disabled={isCreating}
                      required
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                      placeholder="Ejm: 987654321"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Tipo
                    </label>
                    <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Tipo
                    </label>
                    <select
                      disabled={isCreating}
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                    >
                      <option value="COMPANY">Compañía</option>
                      <option value="PERSON">Persona</option>
                    </select>
                  </div>
                </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Teléfono
                    </label>
                    <input
                      type="text"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      disabled={isCreating}
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                      placeholder="Ejm: 22222222"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Email
                    </label>
                    <input
                      type="text"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      disabled={isCreating}
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                      placeholder="Ejm: ventas@company.com"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Dirección
                    </label>
                    <input
                      type="text"
                      value={formData.address}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      disabled={isCreating}
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                      placeholder="Calle principal No. 123"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Notas
                    </label>
                    <input
                      type="text"
                      value={formData.notes}
                      onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                      disabled={isCreating}
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                      placeholder="Observaciones adicionales"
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
                </div>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {/* Pagination and filters */}
      {can('customers.customer.read') && (
        <div className="mt-6 p-4 border-t border-border">
          <div className="flex flex-col sm:flex-row gap-4 items-end">
            <div className="flex gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por razón social o NIT..."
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
              <ExportExcelButton
                path="/customers/export"
                params={{ search: search.trim() || undefined }}
                fallbackFilename="clientes.xlsx"
                size="sm"
              />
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
            <span>Mostrando {Math.min((page - 1) * pageSize + 1, total)} - {Math.min(page * pageSize, total)} de {total} {total !== 1 ? 'registros' : 'registro'}</span>
            <span>
              <a
                href="/dashboard/customers"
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