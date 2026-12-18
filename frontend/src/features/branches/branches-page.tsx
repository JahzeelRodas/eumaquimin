'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { usePermissions } from '@/hooks/use-permissions';

import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableCell,
  TableHead,
} from '@/components/ui/table';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ExportExcelButton } from '@/components/shared/export-excel-button';

import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/ui/tooltip';

import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/api-client';

import {
  PlusIcon,
  EditIcon,
  BanIcon,
  RotateCcwIcon,
} from 'lucide-react';

interface Branch {
  id: string;
  code: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  isActive: boolean;
}

interface BranchFormData {
  code: string;
  name: string;
  address: string;
  phone: string;
  isActive: boolean;
}

interface BranchListResponse {
  data: Branch[];
  meta?: {
    page?: number;
    pageSize?: number;
    total?: number;
    totalPages?: number;
  };
}

const INITIAL_FORM: BranchFormData = {
  code: '',
  name: '',
  address: '',
  phone: '',
  isActive: true,
};

function computeNextBranchCode(branches: Branch[]): string {
  let maxNumber = 0;

  for (const branch of branches) {
    const match = /^SUC-(\d+)$/i.exec((branch.code ?? '').trim());
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isSafeInteger(parsed) && parsed > maxNumber) {
        maxNumber = parsed;
      }
    }
  }

  return `SUC-${String(maxNumber + 1).padStart(3, '0')}`;
}

export function BranchesPage() {
  const router = useRouter();
  const { can } = usePermissions();

  // Table state
  const [rows, setRows] = React.useState<Branch[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);

  // Filter state
  const [search, setSearch] = React.useState('');
  const [isActive, setIsActive] = React.useState('');

  // Dialog and form state
  const [isDialogOpen, setIsDialogOpen] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [formMode, setFormMode] = React.useState<'create' | 'update'>('create');
  const [editingId, setEditingId] = React.useState<string | null>(null);

  const [originalIsActive, setOriginalIsActive] =
    React.useState<boolean | null>(null);

  const [formData, setFormData] =
    React.useState<BranchFormData>(INITIAL_FORM);

  // Loading and error state
  const [isLoading, setIsLoading] = React.useState(true);
  const [errorMessage, setErrorMessage] = React.useState('');
  const [processingBranchId, setProcessingBranchId] =
    React.useState<string | null>(null);

  // Permissions
  const canRead = can('branches.branch.read');
  const canCreate = can('branches.branch.create');
  const canUpdate = can('branches.branch.update');

  // Build query parameters
  const buildQueryParams = React.useCallback(
    (targetPage = page) => {
      const params = new URLSearchParams({
        page: String(targetPage),
        pageSize: String(pageSize),
      });

      if (search.trim()) {
        params.set('search', search.trim());
      }

      if (isActive !== '') {
        params.set('isActive', isActive);
      }

      return params;
    },
    [page, pageSize, search, isActive],
  );

  // Reload branches
  const reloadBranches = React.useCallback(
    async (targetPage = page) => {
      const params = buildQueryParams(targetPage);

      const result = (await apiFetch(
        `/branches?${params.toString()}`,
        { skipAuthRefresh: true },
      )) as BranchListResponse;

      setRows(Array.isArray(result.data) ? result.data : []);
      setTotal(Number(result.meta?.total ?? 0));
    },
    [page, buildQueryParams],
  );

  // Load branches
  React.useEffect(() => {
    if (!canRead) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;

    const loadBranches = async () => {
      setIsLoading(true);
      setErrorMessage('');

      try {
        const params = buildQueryParams();

        const result = (await apiFetch(
          `/branches?${params.toString()}`,
          { skipAuthRefresh: true },
        )) as BranchListResponse;

        if (cancelled) return;

        setRows(Array.isArray(result.data) ? result.data : []);
        setTotal(Number(result.meta?.total ?? 0));
      } catch (error: unknown) {
        if (cancelled) return;

        console.error('Error loading branches:', error);

        setErrorMessage(
          'No fue posible cargar las sucursales. Intente nuevamente.',
        );

        setRows([]);
        setTotal(0);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadBranches();

    return () => {
      cancelled = true;
    };
  }, [buildQueryParams, canRead]);

  // Open create dialog
  const openCreateDialog = async () => {
    if (!canCreate) return;

    let candidateBranches = rows;
    try {
      const allResult = (await apiFetch('/branches?page=1&pageSize=100', {
        skipAuthRefresh: true,
      })) as BranchListResponse;
      if (Array.isArray(allResult.data)) {
        candidateBranches = allResult.data;
      }
    } catch {
      // Usa las filas ya cargadas si falla la consulta completa
    }

    const nextCode = computeNextBranchCode(candidateBranches);

    setFormMode('create');
    setEditingId(null);
    setOriginalIsActive(null);
    setFormData({
      ...INITIAL_FORM,
      code: nextCode,
    });
    setErrorMessage('');
    setIsDialogOpen(true);
  };

  // Open edit dialog
  const openEditDialog = (branch: Branch) => {
    if (!canUpdate) return;

    setFormMode('update');
    setEditingId(branch.id);
    setOriginalIsActive(branch.isActive);

    setFormData({
      code: branch.code ?? '',
      name: branch.name ?? '',
      address: branch.address ?? '',
      phone: branch.phone ?? '',
      isActive: branch.isActive ?? true,
    });

    setErrorMessage('');
    setIsDialogOpen(true);
  };

  // Close dialog
  const closeDialog = () => {
    if (isSaving) return;

    setIsDialogOpen(false);
    setFormMode('create');
    setEditingId(null);
    setOriginalIsActive(null);
    setFormData({ ...INITIAL_FORM });
    setErrorMessage('');
  };

  // Create branch
  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!canCreate || isSaving) return;

    setIsSaving(true);
    setErrorMessage('');

    try {
      await apiFetch('/branches', {
        method: 'POST',
        body: {
          name: formData.name.trim(),
          address: formData.address.trim() || undefined,
          phone: formData.phone.trim() || undefined,
          isActive: formData.isActive,
        },
        skipAuthRefresh: true,
      });

      setIsDialogOpen(false);
      setFormData({ ...INITIAL_FORM });
      setFormMode('create');
      setEditingId(null);
      setOriginalIsActive(null);

      if (page !== 1) {
        setPage(1);
      } else {
        await reloadBranches(1);
      }

      router.refresh();
    } catch (error: unknown) {
      console.error('Error creating branch:', error);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'No fue posible registrar la sucursal.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Update branch
  const handleUpdate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!canUpdate || !editingId || isSaving) return;

    setIsSaving(true);
    setErrorMessage('');

    try {
      await apiFetch(`/branches/${editingId}`, {
        method: 'PATCH',
        body: {
          name: formData.name.trim(),
          address: formData.address.trim() || null,
          phone: formData.phone.trim() || null,
        },
        skipAuthRefresh: true,
      });

      if (
        originalIsActive !== null &&
        formData.isActive !== originalIsActive
      ) {
        await apiFetch(`/branches/${editingId}/status`, {
          method: 'PATCH',
          body: {
            isActive: formData.isActive,
          },
          skipAuthRefresh: true,
        });
      }

      setIsDialogOpen(false);
      setFormData({ ...INITIAL_FORM });
      setFormMode('create');
      setEditingId(null);
      setOriginalIsActive(null);

      await reloadBranches();

      router.refresh();
    } catch (error: unknown) {
      console.error('Error updating branch:', error);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'No fue posible actualizar la sucursal.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Logical deletion / reactivation
  const handleChangeStatus = async (branch: Branch) => {
    if (!canUpdate || processingBranchId) return;

    const nextStatus = !branch.isActive;

    const confirmed = window.confirm(
      nextStatus
        ? `¿Desea reactivar la sucursal "${branch.name}"?`
        : `¿Desea dar de baja la sucursal "${branch.name}"?\n\nEl registro y toda su información histórica se conservarán en la base de datos.`,
    );

    if (!confirmed) return;

    setProcessingBranchId(branch.id);
    setErrorMessage('');

    try {
      await apiFetch(`/branches/${branch.id}/status`, {
        method: 'PATCH',
        body: {
          isActive: nextStatus,
        },
        skipAuthRefresh: true,
      });

      // Reload using the currently selected filters.
      await reloadBranches();

      router.refresh();
    } catch (error: unknown) {
      console.error('Error changing branch status:', error);

      const message =
        error instanceof Error
          ? error.message
          : 'No fue posible cambiar el estado de la sucursal.';

      setErrorMessage(message);
    } finally {
      setProcessingBranchId(null);
    }
  };

  // Search
  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  // Status filter
  const handleStatusFilterChange = (value: string) => {
    setIsActive(value);
    setPage(1);
  };

  // Page size
  const handlePageSizeChange = (value: number) => {
    setPageSize(value);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            Gestión de Sucursales
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Administre las sucursales de la organización.
          </p>
        </div>

        {(canRead || canCreate) && (
          <div className="flex flex-wrap items-center gap-2">
            {canRead && (
              <ExportExcelButton
                path="/branches/export"
                params={{
                  search: search.trim() || undefined,
                  isActive: isActive === '' ? undefined : isActive,
                }}
                fallbackFilename="sucursales.xlsx"
              />
            )}

            {canCreate && (
              <Button type="button" onClick={() => void openCreateDialog()}>
                <PlusIcon className="me-2 size-4" aria-hidden />
                Registrar sucursal
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Filters */}
      {canRead && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={search}
              onChange={(event) => handleSearchChange(event.target.value)}
              placeholder="Buscar por código o nombre..."
              className="w-full rounded-md border border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 sm:max-w-sm"
            />

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleSearchChange('')}
              disabled={!search}
            >
              Limpiar
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="branch-status-filter"
              className="text-sm text-muted-foreground"
            >
              Estado
            </label>

            <select
              id="branch-status-filter"
              value={isActive}
              onChange={(event) =>
                handleStatusFilterChange(event.target.value)
              }
              className="rounded-md border border-border px-3 py-2 text-sm"
            >
              <option value="">Todos</option>
              <option value="true">Activos</option>
              <option value="false">Inactivos</option>
            </select>

            <label
              htmlFor="branch-page-size"
              className="text-sm text-muted-foreground"
            >
              Mostrar
            </label>

            <select
              id="branch-page-size"
              value={pageSize}
              onChange={(event) =>
                handlePageSizeChange(Number(event.target.value))
              }
              className="rounded-md border border-border px-3 py-2 text-sm"
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </div>
        </div>
      )}

      {/* Error */}
      {errorMessage && !isDialogOpen && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          {errorMessage}
        </div>
      )}

      {/* Table */}
      {canRead ? (
        <div className="overflow-x-auto rounded-md border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead>Nombre</TableHead>
                <TableHead>Dirección</TableHead>
                <TableHead>Teléfono</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {isLoading ? (
                Array.from({ length: 3 }).map((_, index) => (
                  <TableRow key={index}>
                    {Array.from({ length: 6 }).map((__, cellIndex) => (
                      <TableCell key={cellIndex}>
                        <Skeleton className="h-5 w-24" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : rows.length > 0 ? (
                rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">
                      {row.code}
                    </TableCell>

                    <TableCell>{row.name}</TableCell>

                    <TableCell>{row.address || '-'}</TableCell>

                    <TableCell>{row.phone || '-'}</TableCell>

                    <TableCell>
                      <span
                        className={cn(
                          'rounded px-2 py-1 text-xs font-medium',
                          row.isActive
                            ? 'bg-green-100 text-green-800'
                            : 'bg-red-100 text-red-800',
                        )}
                      >
                        {row.isActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </TableCell>

                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {canUpdate && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => openEditDialog(row)}
                                aria-label={`Editar sucursal ${row.name}`}
                              >
                                <EditIcon className="size-4" aria-hidden />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Editar</TooltipContent>
                          </Tooltip>
                        )}

                        {canUpdate && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={processingBranchId !== null}
                                onClick={() => void handleChangeStatus(row)}
                                aria-label={
                                  row.isActive
                                    ? `Dar de baja sucursal ${row.name}`
                                    : `Reactivar sucursal ${row.name}`
                                }
                              >
                                {row.isActive ? (
                                  <BanIcon
                                    className="size-4 text-destructive"
                                    aria-hidden
                                  />
                                ) : (
                                  <RotateCcwIcon
                                    className="size-4 text-green-700"
                                    aria-hidden
                                  />
                                )}
                              </Button>
                            </TooltipTrigger>

                            <TooltipContent>
                              {row.isActive ? 'Dar de baja' : 'Reactivar'}
                            </TooltipContent>
                          </Tooltip>
                        )}

                        {!canUpdate && (
                          <span className="text-xs text-muted-foreground">
                            Sin acciones
                          </span>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="h-24 text-center text-muted-foreground"
                  >
                    No se encontraron sucursales.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="rounded-md border border-border p-6 text-center text-sm text-muted-foreground">
          No tienes permisos para consultar las sucursales.
        </div>
      )}

      {/* Pagination */}
      {canRead && (
        <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm text-muted-foreground">
            Mostrando{' '}
            {total === 0 ? 0 : Math.min((page - 1) * pageSize + 1, total)}
            {' - '}
            {Math.min(page * pageSize, total)} de {total}{' '}
            {total !== 1 ? 'registros' : 'registro'}
          </span>

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1 || isLoading}
              onClick={() => setPage((current) => current - 1)}
            >
              Anterior
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page * pageSize >= total || isLoading}
              onClick={() => setPage((current) => current + 1)}
            >
              Siguiente
            </Button>
          </div>
        </div>
      )}

      {/* Create / Update dialog */}
      {(canCreate || canUpdate) && (
        <Dialog
          open={isDialogOpen}
          onOpenChange={(open) => {
            if (!isSaving) {
              if (!open) {
                closeDialog();
              } else {
                setIsDialogOpen(true);
              }
            }
          }}
        >
          <DialogContent className="max-w-lg">
            <DialogTitle>
              {formMode === 'create'
                ? 'Registrar nueva sucursal'
                : 'Editar sucursal'}
            </DialogTitle>

            <DialogDescription>
              {formMode === 'create'
                ? 'Complete los datos para registrar una nueva sucursal. El código se genera automáticamente.'
                : 'Modifique los datos de la sucursal seleccionada.'}
            </DialogDescription>

            {errorMessage && (
              <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                {errorMessage}
              </div>
            )}

            <form
              className="mt-4 space-y-4"
              onSubmit={
                formMode === 'create' ? handleCreate : handleUpdate
              }
            >
              {/* Code and name */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="branch-code"
                    className="text-sm font-medium"
                  >
                    Código (automático)
                  </label>

                  <input
                    id="branch-code"
                    type="text"
                    value={formData.code}
                    readOnly
                    disabled
                    maxLength={30}
                    placeholder="SUC-001"
                    className="w-full rounded-md border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground focus:outline-none disabled:opacity-75"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="branch-name"
                    className="text-sm font-medium"
                  >
                    Nombre <span className="text-destructive">*</span>
                  </label>

                  <input
                    id="branch-name"
                    type="text"
                    value={formData.name}
                    onChange={(event) =>
                      setFormData((current) => ({
                        ...current,
                        name: event.target.value,
                      }))
                    }
                    disabled={isSaving}
                    required
                    maxLength={160}
                    placeholder="Ej.: Sucursal Principal"
                    className="w-full rounded-md border border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
                  />
                </div>
              </div>

              {/* Address and phone */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="branch-address"
                    className="text-sm font-medium"
                  >
                    Dirección
                  </label>

                  <input
                    id="branch-address"
                    type="text"
                    value={formData.address}
                    onChange={(event) =>
                      setFormData((current) => ({
                        ...current,
                        address: event.target.value,
                      }))
                    }
                    disabled={isSaving}
                    maxLength={300}
                    placeholder="Dirección de la sucursal"
                    className="w-full rounded-md border border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="branch-phone"
                    className="text-sm font-medium"
                  >
                    Teléfono
                  </label>

                  <input
                    id="branch-phone"
                    type="tel"
                    value={formData.phone}
                    onChange={(event) =>
                      setFormData((current) => ({
                        ...current,
                        phone: event.target.value,
                      }))
                    }
                    disabled={isSaving}
                    maxLength={40}
                    placeholder="Teléfono de contacto"
                    className="w-full rounded-md border border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
                  />
                </div>
              </div>

              {/* Active status */}
              <div className="flex items-center gap-2">
                <input
                  id="branch-active"
                  type="checkbox"
                  checked={formData.isActive}
                  onChange={(event) =>
                    setFormData((current) => ({
                      ...current,
                      isActive: event.target.checked,
                    }))
                  }
                  disabled={isSaving}
                  className="size-4"
                />

                <label htmlFor="branch-active" className="text-sm">
                  Sucursal activa
                </label>
              </div>

              {/* Form actions */}
              <div className="flex justify-end gap-2 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={closeDialog}
                  disabled={isSaving}
                >
                  Cancelar
                </Button>

                <Button type="submit" disabled={isSaving}>
                  {isSaving
                    ? 'Guardando...'
                    : formMode === 'create'
                      ? 'Registrar sucursal'
                      : 'Guardar cambios'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}