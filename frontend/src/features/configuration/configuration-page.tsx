'use client';

import { usePathname, useRouter } from 'next/navigation';
import * as React from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { usePermissions } from '@/hooks/use-permissions';
import { Table, TableHeader, TableBody, TableRow, TableCell, TableHead } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { EditIcon, DeleteIcon, PlusIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';

export function ConfigurationPage() {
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

  // Form state for setting
  const [isCreating, setIsCreating] = React.useState(false);
  const [formData, setFormData] = React.useState({
    key: '',
    value: '',
    category: '',
    description: '',
    isSystem: false,
  });

  // Load settings
  React.useEffect(() => {
    let cancelled = false;
    apiFetch(`/api/v1/configuration?page=${page}&pageSize=${pageSize}&search=${search}`, {
      skipAuthRefresh: true,
    })
      .then((result: any) => {
        if (cancelled) return;
        setRows(result.data?.rows ?? []);
        setTotal(result.data?.total ?? 0);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error('Error loading configuration:', error);
      })
      .finally(() => {
        if (!cancelled) setSearch('');
      });
  }, [page, pageSize, search]);

  // Create setting
  const handleCreate = () => {
    setIsCreating(true);
    apiFetch('/api/v1/configuration', {
      method: 'POST',
      body: {
        key: formData.key,
        value: formData.value,
        category: formData.category,
        description: formData.description,
        isSystem: formData.isSystem,
      },
      skipAuthRefresh: true,
    })
      .then(() => {
        setIsCreating(false);
        setFormData({ key: '', value: '', category: '', description: '', isSystem: false });
        router.refresh();
      })
      .catch((err: any) => {
        setIsCreating(false);
        console.error('Error creating configuration:', err);
      });
  };

  return (
    <div className="pace">
      <h1 className="mt-6 text-3xl font-bold tracking-tight text-foreground">
        Configuración del Sistema
      </h1>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6 sm:mb-8">
        <div className="flex-1 sm:min-w-[300px]">
          <Table>
            <TableHeader>
              <TableHead>Clave</TableHead>
              <TableHead>Valor</TableHead>
              <TableHead>Categoría</TableHead>
              <TableHead>Descripción</TableHead>
              <TableHead>Es sistema</TableHead>
              <TableHead>Acciones</TableHead>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.key}</TableCell>
                  <TableCell>{row.value || '-'}</TableCell>
                  <TableCell>{row.category || '-'}</TableCell>
                  <TableCell>{row.description || '-'}</TableCell>
                  <TableCell>
                    <span className={cn(
                      'px-2 py-1 rounded text-xs font-medium',
                      row.isSystem ? 'bg-gray-200 text-gray-600' : 'bg-green-100 text-green-800'
                    )}>
                      {row.isSystem ? 'Sí' : 'No'}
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
                        <Skeleton className="h-6 w-32" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-6 w-32" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-6 w-24" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-6 w-32" />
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
        {can('configuration.setting.create') && (
          <Dialog open={false} onOpenChange={() => setIsCreating} modal>
            <DialogContent className="p-0">
              <DialogTitle>Nuevo parámetro de configuración</DialogTitle>
              <DialogDescription>
                Complete los campos para el nuevo parámetro.
              </DialogDescription>
              <form className="p-6 space-y-4" style={{ maxWidth: '600px', width: '100%' }}>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Clave <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.key}
                      onChange={(e) => setFormData({ ...formData, key: e.target.value })}
                      disabled={isCreating}
                      required
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                      placeholder="EJM: company.profile"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Valor
                    </label>
                    <input
                      type="text"
                      value={formData.value}
                      onChange={(e) => setFormData({ ...formData, value: e.target.value })}
                      disabled={isCreating}
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                      placeholder="Valor del parámetro"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Categoría
                    </label>
                    <select
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                      disabled={isCreating}
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                    >
                      <option value="company">Company</option>
                      <option value="finance">Finance</option>
                      <option value="system">System</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Descripción
                    </label>
                    <input
                      type="text"
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      disabled={isCreating}
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                      placeholder="Descripción del parámetro"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Es parámetro del sistema
                    </label>
                    <select
                      value={formData.isSystem ? 'true' : 'false'}
                      onChange={(e) => setFormData({ ...formData, isSystem: e.target.value === 'true' })}
                      disabled={isCreating}
                      className="w-full border rounded border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                    >
                      <option value="false">No</option>
                      <option value="true">Sí</option>
                    </select>
                  </div>
                  <div />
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
      {can('configuration.setting.read') && (
        <div className="mt-6 p-4 border-t border-border">
          <div className="flex flex-col sm:flex-row gap-4 items-end">
            <div className="flex gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por clave..."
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
            <span>Mostrando {Math.min((page - 1) * pageSize + 1, total)} - {Math.min(page * pageSize, total)} de {total} {total !== 1 ? 'registros' : 'registro'}</span>
            <span>
              <a
                href="/dashboard/configuration"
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