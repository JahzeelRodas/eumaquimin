
'use client';

import * as React from 'react';
import { usePermissions } from '@/hooks/use-permissions';

import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableCell,
  TableHead,
} from '@/components/ui/table';

import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';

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

import {
  EditIcon,
  BanIcon,
  RotateCcwIcon,
  PlusIcon,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/api-client';

interface Warehouse {
  id: string;
  code: string;
  name: string;
  type: string;
  branchId?: string | null;
  address?: string | null;
  phone?: string | null;
  responsibleId?: string | null;
  isDefault: boolean;
  isActive: boolean;
  isSystem?: boolean;
  allowOperations?: boolean;
  branch?: {
    id: string;
    code: string;
    name: string;
  } | null;
  responsible?: {
    id: string;
    firstName?: string;
    lastName?: string;
    email?: string;
  } | null;
}

interface Branch {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

interface WarehouseFormData {
  code: string;
  name: string;
  type: string;
  branchId: string;
  address: string;
  phone: string;
  responsibleId: string;
  isDefault: string;
  isActive: boolean;
}

interface WarehouseListResponse {
  data?:
    | Warehouse[]
    | {
        rows?: Warehouse[];
        total?: number;
      };
  meta?: {
    total?: number;
    page?: number;
    pageSize?: number;
    totalPages?: number;
  };
}

interface BranchListResponse {
  data?:
    | Branch[]
    | {
        rows?: Branch[];
        total?: number;
      };
  meta?: {
    total?: number;
    page?: number;
    pageSize?: number;
    totalPages?: number;
  };
}

const INITIAL_FORM: WarehouseFormData = {
  code: '',
  name: '',
  type: 'BRANCH',
  branchId: '',
  address: '',
  phone: '',
  responsibleId: '',
  isDefault: 'false',
  isActive: true,
};

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function WarehousesPage() {
  const { can } = usePermissions();

  const canRead = can('warehouses.warehouse.read');
  const canCreate = can('warehouses.warehouse.create');
  const canUpdate = can('warehouses.warehouse.update');

  // Tabla y paginación
  const [rows, setRows] = React.useState<Warehouse[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);

  // Filtros
  const [search, setSearch] = React.useState('');
  const [type, setType] = React.useState('');
  const [isActive, setIsActive] = React.useState('');

  // Modal y formulario
  const [isDialogOpen, setIsDialogOpen] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [formMode, setFormMode] =
    React.useState<'create' | 'update'>('create');
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [formData, setFormData] =
    React.useState<WarehouseFormData>({ ...INITIAL_FORM });

  // Sucursales
  const [branches, setBranches] = React.useState<Branch[]>([]);
  const [isLoadingBranches, setIsLoadingBranches] = React.useState(false);
  const [branchError, setBranchError] = React.useState('');

  // Carga y errores
  const [isLoading, setIsLoading] = React.useState(true);
  const [errorMessage, setErrorMessage] = React.useState('');
  const [processingId, setProcessingId] = React.useState<string | null>(null);

  // Construcción de parámetros
  const buildQueryParams = React.useCallback(
    (targetPage = page) => {
      const params = new URLSearchParams({
        page: String(targetPage),
        pageSize: String(pageSize),
      });

      if (search.trim()) {
        params.set('search', search.trim());
      }

      if (type) {
        params.set('type', type);
      }

      if (isActive !== '') {
        params.set('isActive', isActive);
      }

      return params;
    },
    [page, pageSize, search, type, isActive],
  );

  // Normalizar respuesta del backend
  const applyWarehouseResponse = React.useCallback(
    (result: WarehouseListResponse) => {
      const data = result.data;

      const records = Array.isArray(data)
        ? data
        : Array.isArray(data?.rows)
          ? data.rows
          : [];

      const count = Array.isArray(data)
        ? Number(result.meta?.total ?? records.length)
        : Number(data?.total ?? result.meta?.total ?? records.length);

      setRows(records);
      setTotal(count);
    },
    [],
  );

  // Cargar almacenes
  const loadWarehouses = React.useCallback(
    async (targetPage = page) => {
      const params = buildQueryParams(targetPage);

      const result = (await apiFetch(
        `/warehouses?${params.toString()}`,
        { skipAuthRefresh: true },
      )) as WarehouseListResponse;

      applyWarehouseResponse(result);
    },
    [page, buildQueryParams, applyWarehouseResponse],
  );

  // Carga inicial y actualización de filtros/paginación
  React.useEffect(() => {
    if (!canRead) {
      setIsLoading(false);
      setRows([]);
      setTotal(0);
      return;
    }

    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setErrorMessage('');

      try {
        const params = buildQueryParams();

        const result = (await apiFetch(
          `/warehouses?${params.toString()}`,
          { skipAuthRefresh: true },
        )) as WarehouseListResponse;

        if (!cancelled) {
          applyWarehouseResponse(result);
        }
      } catch (error: unknown) {
        if (cancelled) return;

        console.error('Error loading warehouses:', error);

        setErrorMessage(
          getErrorMessage(
            error,
            'No fue posible cargar los almacenes.',
          ),
        );

        setRows([]);
        setTotal(0);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [canRead, buildQueryParams, applyWarehouseResponse]);

  // Cargar sucursales existentes
  const loadBranches = React.useCallback(async () => {
    setIsLoadingBranches(true);
    setBranchError('');

    try {
      const result = (await apiFetch(
        '/branches?page=1&pageSize=100',
        { skipAuthRefresh: true },
      )) as BranchListResponse;

      const data = result.data;

      const records = Array.isArray(data)
        ? data
        : Array.isArray(data?.rows)
          ? data.rows
          : [];

      setBranches(records);
    } catch (error: unknown) {
      console.error('Error loading branches:', error);
      setBranches([]);

      setBranchError(
        getErrorMessage(
          error,
          'No fue posible cargar las sucursales.',
        ),
      );
    } finally {
      setIsLoadingBranches(false);
    }
  }, []);

  // Reiniciar formulario
  const resetForm = React.useCallback(() => {
    setFormData({ ...INITIAL_FORM });
    setFormMode('create');
    setEditingId(null);
  }, []);

  // Abrir modal de registro
  const openCreateDialog = () => {
    if (!canCreate) return;

    resetForm();
    setErrorMessage('');
    setIsDialogOpen(true);

    void loadBranches();
  };

  // Abrir modal de edición
  const openEditDialog = (warehouse: Warehouse) => {
    if (!canUpdate) return;

    setFormMode('update');
    setEditingId(warehouse.id);

    setFormData({
      code: warehouse.code ?? '',
      name: warehouse.name ?? '',
      type: warehouse.type ?? 'BRANCH',
      branchId: warehouse.branchId ?? '',
      address: warehouse.address ?? '',
      phone: warehouse.phone ?? '',
      responsibleId: warehouse.responsibleId ?? '',
      isDefault: warehouse.isDefault ? 'true' : 'false',
      isActive: warehouse.isActive,
    });

    setErrorMessage('');
    setIsDialogOpen(true);

    void loadBranches();
  };

  // Cerrar modal
  const closeDialog = () => {
    if (isSaving) return;

    setIsDialogOpen(false);
    resetForm();
    setErrorMessage('');
    setBranchError('');
  };

  // Registrar almacén
  const handleCreate = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();

    if (!canCreate || isSaving) return;

    setIsSaving(true);
    setErrorMessage('');

    try {
      await apiFetch('/warehouses', {
        method: 'POST',
        body: {
          code: formData.code.trim(),
          name: formData.name.trim(),
          type: formData.type,
          branchId: formData.branchId.trim() || null,
          address: formData.address.trim() || null,
          phone: formData.phone.trim() || null,
          responsibleId: formData.responsibleId.trim() || null,
          isDefault: formData.isDefault === 'true',
          isActive: formData.isActive,
        },
        skipAuthRefresh: true,
      });

      setIsDialogOpen(false);
      resetForm();

      if (page !== 1) {
        setPage(1);
      } else {
        await loadWarehouses(1);
      }
    } catch (error: unknown) {
      console.error('Error creating warehouse:', error);

      setErrorMessage(
        getErrorMessage(
          error,
          'No fue posible registrar el almacén.',
        ),
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Actualizar almacén
  const handleUpdate = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();

    if (!canUpdate || !editingId || isSaving) return;

    setIsSaving(true);
    setErrorMessage('');

    try {
      const original = rows.find((row) => row.id === editingId);

      await apiFetch(`/warehouses/${editingId}`, {
        method: 'PATCH',
        body: {
          name: formData.name.trim(),
          type: formData.type,
          branchId: formData.branchId.trim() || null,
          address: formData.address.trim() || null,
          phone: formData.phone.trim() || null,
          responsibleId: formData.responsibleId.trim() || null,
          isDefault: formData.isDefault === 'true',
        },
        skipAuthRefresh: true,
      });

      // El estado se actualiza mediante el endpoint específico.
      if (original && original.isActive !== formData.isActive) {
        await apiFetch(`/warehouses/${editingId}/status`, {
          method: 'PATCH',
          body: {
            isActive: formData.isActive,
          },
          skipAuthRefresh: true,
        });
      }

      setIsDialogOpen(false);
      resetForm();

      await loadWarehouses();
    } catch (error: unknown) {
      console.error('Error updating warehouse:', error);

      setErrorMessage(
        getErrorMessage(
          error,
          'No fue posible actualizar el almacén.',
        ),
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Baja lógica y reactivación. Nunca se elimina físicamente.
  const handleChangeStatus = async (warehouse: Warehouse) => {
    if (!canUpdate || processingId) return;

    const nextStatus = !warehouse.isActive;

    const confirmed = window.confirm(
      nextStatus
        ? `¿Desea reactivar el almacén "${warehouse.name}"?`
        : `¿Desea dar de baja el almacén "${warehouse.name}"?\n\nEl registro y su información histórica se conservarán.`,
    );

    if (!confirmed) return;

    setProcessingId(warehouse.id);
    setErrorMessage('');

    try {
      await apiFetch(`/warehouses/${warehouse.id}/status`, {
        method: 'PATCH',
        body: {
          isActive: nextStatus,
        },
        skipAuthRefresh: true,
      });

      await loadWarehouses();
    } catch (error: unknown) {
      console.error('Error changing warehouse status:', error);

      setErrorMessage(
        getErrorMessage(
          error,
          'No fue posible cambiar el estado del almacén.',
        ),
      );
    } finally {
      setProcessingId(null);
    }
  };

  // Filtros
  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const handleTypeChange = (value: string) => {
    setType(value);
    setPage(1);
  };

  const handleStatusChange = (value: string) => {
    setIsActive(value);
    setPage(1);
  };

  const handlePageSizeChange = (value: number) => {
    setPageSize(value);
    setPage(1);
  };

  const clearFilters = () => {
    setSearch('');
    setType('');
    setIsActive('');
    setPage(1);
  };

  // Nombre del responsable
  const getResponsibleName = (warehouse: Warehouse) => {
    const responsible = warehouse.responsible;

    if (!responsible) return '-';

    const fullName = [
      responsible.firstName,
      responsible.lastName,
    ]
      .filter(Boolean)
      .join(' ');

    return fullName || responsible.email || '-';
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            Gestión de Almacenes
          </h1>

          <p className="mt-1 text-sm text-muted-foreground">
            Administre los almacenes de la organización.
          </p>
        </div>

        {canCreate && (
          <Button
            type="button"
            onClick={openCreateDialog}
          >
            <PlusIcon className="me-2 size-4" aria-hidden />
            Registrar almacén
          </Button>
        )}
      </div>

      {/* Filtros */}
      {canRead && (
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <input
            type="text"
            value={search}
            onChange={(event) =>
              handleSearchChange(event.target.value)
            }
            placeholder="Buscar por código o nombre..."
            className="w-full rounded-md border border-border px-3 py-2 text-sm sm:max-w-sm"
          />

          <select
            value={type}
            onChange={(event) =>
              handleTypeChange(event.target.value)
            }
            className="rounded-md border border-border px-3 py-2 text-sm"
            aria-label="Filtrar por tipo"
          >
            <option value="">Todos los tipos</option>
            <option value="BRANCH">Sucursal</option>
            <option value="CENTRAL">Central</option>
            <option value="SECONDARY">Secundario</option>
            <option value="SHOWROOM">Showroom</option>
            <option value="WORKSHOP">Taller</option>
            <option value="TRANSIT">En tránsito</option>
            <option value="OTHER">Otro</option>
          </select>

          <select
            value={isActive}
            onChange={(event) =>
              handleStatusChange(event.target.value)
            }
            className="rounded-md border border-border px-3 py-2 text-sm"
            aria-label="Filtrar por estado"
          >
            <option value="">Todos los estados</option>
            <option value="true">Activos</option>
            <option value="false">Inactivos</option>
          </select>

          <select
            value={pageSize}
            onChange={(event) =>
              handlePageSizeChange(Number(event.target.value))
            }
            className="rounded-md border border-border px-3 py-2 text-sm"
            aria-label="Cantidad de registros por página"
          >
            <option value={5}>5 por página</option>
            <option value={10}>10 por página</option>
            <option value={20}>20 por página</option>
            <option value={50}>50 por página</option>
          </select>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={clearFilters}
            disabled={!search && !type && isActive === ''}
          >
            Limpiar filtros
          </Button>
        </div>
      )}

      {/* Errores generales */}
      {errorMessage && !isDialogOpen && (
        <div
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
        >
          {errorMessage}
        </div>
      )}

      {/* Tabla */}
      {canRead ? (
        <div className="overflow-x-auto rounded-md border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead>Nombre</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Sucursal</TableHead>
                <TableHead>Responsable</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">
                  Acciones
                </TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {isLoading ? (
                Array.from({ length: 3 }).map((_, index) => (
                  <TableRow key={`skeleton-${index}`}>
                    {Array.from({ length: 7 }).map((__, cellIndex) => (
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

                    <TableCell>
                      <div className="flex flex-col">
                        <span>{row.name}</span>

                        {row.isDefault && (
                          <span className="text-xs text-muted-foreground">
                            Predeterminado
                          </span>
                        )}

                        {row.isSystem && (
                          <span className="text-xs text-muted-foreground">
                            Sistema
                          </span>
                        )}
                      </div>
                    </TableCell>

                    <TableCell>
                      <span className="rounded bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
                        {row.type}
                      </span>
                    </TableCell>

                    <TableCell>
                      {row.branch?.name || '-'}
                    </TableCell>

                    <TableCell>
                      {getResponsibleName(row)}
                    </TableCell>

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
                                aria-label={`Editar almacén ${row.name}`}
                              >
                                <EditIcon
                                  className="size-4"
                                  aria-hidden
                                />
                              </Button>
                            </TooltipTrigger>

                            <TooltipContent>
                              Editar
                            </TooltipContent>
                          </Tooltip>
                        )}

                        {canUpdate && !row.isSystem && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={processingId !== null}
                                onClick={() =>
                                  void handleChangeStatus(row)
                                }
                                aria-label={
                                  row.isActive
                                    ? `Dar de baja ${row.name}`
                                    : `Reactivar ${row.name}`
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
                              {row.isActive
                                ? 'Dar de baja'
                                : 'Reactivar'}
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
                    colSpan={7}
                    className="h-24 text-center text-muted-foreground"
                  >
                    No se encontraron almacenes.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="rounded-md border border-border p-6 text-center text-sm text-muted-foreground">
          No tienes permisos para consultar los almacenes.
        </div>
      )}

      {/* Paginación */}
      {canRead && (
        <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm text-muted-foreground">
            Mostrando{' '}
            {total === 0
              ? 0
              : Math.min((page - 1) * pageSize + 1, total)}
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
              onClick={() =>
                setPage((current) => current - 1)
              }
            >
              Anterior
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={
                page * pageSize >= total || isLoading
              }
              onClick={() =>
                setPage((current) => current + 1)
              }
            >
              Siguiente
            </Button>
          </div>
        </div>
      )}

      {/* Modal de registro y edición */}
      {(canCreate || canUpdate) && (
        <Dialog
          open={isDialogOpen}
          onOpenChange={(open) => {
            if (isSaving) return;

            if (open) {
              setIsDialogOpen(true);
            } else {
              closeDialog();
            }
          }}
        >
          <DialogContent className="max-w-2xl">
            <DialogTitle>
              {formMode === 'create'
                ? 'Registrar nuevo almacén'
                : 'Editar almacén'}
            </DialogTitle>

            <DialogDescription>
              {formMode === 'create'
                ? 'Complete los datos para registrar un almacén.'
                : 'Modifique los datos del almacén seleccionado.'}
            </DialogDescription>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
              >
                {errorMessage}
              </div>
            )}

            <form
              className="mt-4 space-y-4"
              onSubmit={
                formMode === 'create'
                  ? handleCreate
                  : handleUpdate
              }
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Código */}
                <div className="space-y-1">
                  <label
                    htmlFor="warehouse-code"
                    className="text-sm font-medium"
                  >
                    Código *
                  </label>

                  <input
                    id="warehouse-code"
                    type="text"
                    value={formData.code}
                    onChange={(event) =>
                      setFormData((current) => ({
                        ...current,
                        code: event.target.value,
                      }))
                    }
                    disabled={isSaving || formMode === 'update'}
                    required
                    maxLength={30}
                    className="w-full rounded-md border border-border px-3 py-2 text-sm"
                    placeholder="Ej.: ALM-01"
                  />
                </div>

                {/* Nombre */}
                <div className="space-y-1">
                  <label
                    htmlFor="warehouse-name"
                    className="text-sm font-medium"
                  >
                    Nombre *
                  </label>

                  <input
                    id="warehouse-name"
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
                    className="w-full rounded-md border border-border px-3 py-2 text-sm"
                    placeholder="Almacén Principal"
                  />
                </div>

                {/* Tipo */}
                <div className="space-y-1">
                  <label
                    htmlFor="warehouse-type"
                    className="text-sm font-medium"
                  >
                    Tipo
                  </label>

                  <select
                    id="warehouse-type"
                    value={formData.type}
                    onChange={(event) =>
                      setFormData((current) => ({
                        ...current,
                        type: event.target.value,
                        branchId:
                          event.target.value === 'TRANSIT'
                            ? ''
                            : current.branchId,
                      }))
                    }
                    disabled={isSaving}
                    className="w-full rounded-md border border-border px-3 py-2 text-sm"
                  >
                    <option value="BRANCH">Sucursal</option>
                    <option value="CENTRAL">Central</option>
                    <option value="SECONDARY">Secundario</option>
                    <option value="SHOWROOM">Showroom</option>
                    <option value="WORKSHOP">Taller</option>
                    <option value="TRANSIT">En tránsito</option>
                    <option value="OTHER">Otro</option>
                  </select>
                </div>

                {/* Sucursal */}
                <div className="space-y-1">
                  <label
                    htmlFor="warehouse-branch"
                    className="text-sm font-medium"
                  >
                    Sucursal
                  </label>

                  <select
                    id="warehouse-branch"
                    value={formData.branchId}
                    onChange={(event) =>
                      setFormData((current) => ({
                        ...current,
                        branchId: event.target.value,
                      }))
                    }
                    disabled={
                      isSaving ||
                      isLoadingBranches ||
                      formData.type === 'TRANSIT'
                    }
                    required={formData.type !== 'TRANSIT'}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  >
                    <option value="">
                      {isLoadingBranches
                        ? 'Cargando sucursales...'
                        : 'Seleccionar sucursal'}
                    </option>

                    {branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.code} - {branch.name}
                        {!branch.isActive ? ' (Inactiva)' : ''}
                      </option>
                    ))}
                  </select>

                  {branchError && (
                    <p className="text-xs text-destructive">
                      {branchError}
                    </p>
                  )}

                  {!isLoadingBranches &&
                    !branchError &&
                    branches.length === 0 && (
                      <p className="text-xs text-muted-foreground">
                        No hay sucursales disponibles.
                      </p>
                    )}

                  {formData.type === 'TRANSIT' && (
                    <p className="text-xs text-muted-foreground">
                      Los almacenes de tránsito no requieren una sucursal.
                    </p>
                  )}
                </div>

                {/* Responsable */}
                <div className="space-y-1">
                  <label
                    htmlFor="warehouse-responsible"
                    className="text-sm font-medium"
                  >
                    ID del responsable
                  </label>

                  <input
                    id="warehouse-responsible"
                    type="text"
                    value={formData.responsibleId}
                    onChange={(event) =>
                      setFormData((current) => ({
                        ...current,
                        responsibleId: event.target.value,
                      }))
                    }
                    disabled={isSaving}
                    className="w-full rounded-md border border-border px-3 py-2 text-sm"
                    placeholder="ID del usuario"
                  />
                </div>

                {/* Predeterminado */}
                <div className="space-y-1">
                  <label
                    htmlFor="warehouse-default"
                    className="text-sm font-medium"
                  >
                    ¿Es predeterminado?
                  </label>

                  <select
                    id="warehouse-default"
                    value={formData.isDefault}
                    onChange={(event) =>
                      setFormData((current) => ({
                        ...current,
                        isDefault: event.target.value,
                      }))
                    }
                    disabled={isSaving}
                    className="w-full rounded-md border border-border px-3 py-2 text-sm"
                  >
                    <option value="false">No</option>
                    <option value="true">Sí</option>
                  </select>
                </div>

                {/* Dirección */}
                <div className="space-y-1">
                  <label
                    htmlFor="warehouse-address"
                    className="text-sm font-medium"
                  >
                    Dirección
                  </label>

                  <input
                    id="warehouse-address"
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
                    className="w-full rounded-md border border-border px-3 py-2 text-sm"
                  />
                </div>

                {/* Teléfono */}
                <div className="space-y-1">
                  <label
                    htmlFor="warehouse-phone"
                    className="text-sm font-medium"
                  >
                    Teléfono
                  </label>

                  <input
                    id="warehouse-phone"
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
                    className="w-full rounded-md border border-border px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Estado */}
              <div className="flex items-center gap-2">
                <input
                  id="warehouse-active"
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

                <label
                  htmlFor="warehouse-active"
                  className="text-sm"
                >
                  Almacén activo
                </label>
              </div>

              {/* Acciones */}
              <div className="flex justify-end gap-2 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={closeDialog}
                  disabled={isSaving}
                >
                  Cancelar
                </Button>

                <Button
                  type="submit"
                  disabled={
                    isSaving ||
                    (formData.type !== 'TRANSIT' &&
                      (!formData.branchId || branches.length === 0))
                  }
                >
                  {isSaving
                    ? 'Guardando...'
                    : formMode === 'create'
                      ? 'Registrar almacén'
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
