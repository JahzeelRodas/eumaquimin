
'use client';

import * as React from 'react';
import {
  Search,
  Plus,
  Pencil,
  Power,
  X,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Ruler,
} from 'lucide-react';

import { usePermissions } from '@/hooks/use-permissions';
import { apiFetch } from '@/lib/api-client';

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
import { ExportExcelButton } from '@/components/shared/export-excel-button';

import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

// ---------------------------------------------------------
// Tipos
// ---------------------------------------------------------

type UnitOfMeasure = {
  id: string;
  code: string;
  name: string;
  symbol: string;
  decimalPlaces: number;
  description: string | null;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
  _count?: {
    products?: number;
    variants?: number;
  };
};

type UnitForm = {
  code: string;
  name: string;
  symbol: string;
  decimalPlaces: number;
  description: string;
  isActive: boolean;
};

type ListResponse = {
  rows: UnitOfMeasure[];
  total: number;
};

const INITIAL_FORM: UnitForm = {
  code: '',
  name: '',
  symbol: '',
  decimalPlaces: 0,
  description: '',
  isActive: true,
};

// ---------------------------------------------------------
// Normalización de respuesta
// ---------------------------------------------------------

function normalizeResponse(result: any): ListResponse {
  const candidates = [
    result?.data?.rows,
    result?.data?.items,
    result?.data?.data?.rows,
    result?.data?.data?.items,
    result?.rows,
    result?.items,
    result?.data,
    result,
  ];

  const rows = candidates.find(Array.isArray) ?? [];

  const totalCandidates = [
    result?.data?.total,
    result?.data?.meta?.total,
    result?.data?.pagination?.total,
    result?.total,
    result?.meta?.total,
    result?.pagination?.total,
  ];

  const total = totalCandidates.find(
    (value) => typeof value === 'number',
  );

  return {
    rows,
    total: total ?? rows.length,
  };
}

// ---------------------------------------------------------
// Mensajes de error
// ---------------------------------------------------------

function getErrorMessage(error: unknown): string {
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }

  return 'Ocurrió un error inesperado. Intente nuevamente.';
}

// ---------------------------------------------------------
// Componente
// ---------------------------------------------------------

export function UnitOfMeasurePage() {
  const { can } = usePermissions();

  // -------------------------------------------------------
  // Permisos
  // -------------------------------------------------------

  const canRead = can('products.uom.read');
  const canCreate = can('products.uom.create');
  const canUpdate = can('products.uom.update');

  // -------------------------------------------------------
  // Estado del listado
  // -------------------------------------------------------

  const [rows, setRows] = React.useState<UnitOfMeasure[]>([]);
  const [total, setTotal] = React.useState(0);

  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);

  const [search, setSearch] = React.useState('');
  const [searchInput, setSearchInput] = React.useState('');

  const [isActive, setIsActive] = React.useState('true');

  const [loading, setLoading] = React.useState(true);
  const [errorMessage, setErrorMessage] = React.useState('');

  // -------------------------------------------------------
  // Estado del formulario
  // -------------------------------------------------------

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const [formMode, setFormMode] = React.useState<'create' | 'update'>(
    'create',
  );

  const [editingId, setEditingId] = React.useState<string | null>(null);

  const [formData, setFormData] =
    React.useState<UnitForm>(INITIAL_FORM);

  const [formError, setFormError] = React.useState('');

  // -------------------------------------------------------
  // Estado de desactivación
  // -------------------------------------------------------

  const [changingStatusId, setChangingStatusId] =
    React.useState<string | null>(null);

  // -------------------------------------------------------
  // Búsqueda con debounce
  // -------------------------------------------------------

  React.useEffect(() => {
    const timeout = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);

    return () => window.clearTimeout(timeout);
  }, [searchInput]);

  // -------------------------------------------------------
  // Cargar unidades de medida
  // -------------------------------------------------------

  const loadUnits = React.useCallback(async () => {
    if (!canRead) {
      setRows([]);
      setTotal(0);
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMessage('');

    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });

      if (search) {
        params.set('search', search);
      }

      if (isActive !== 'all') {
        params.set('isActive', isActive);
      }

      // apiFetch agrega automáticamente /api/v1.
      // El controlador de unidades utiliza la ruta /units.
      const result = await apiFetch(
        `/units?${params.toString()}`,
      );

      const normalized = normalizeResponse(result);

      setRows(normalized.rows);
      setTotal(normalized.total);
    } catch (error) {
      console.error('Error loading units of measure:', error);

      setRows([]);
      setTotal(0);
      setErrorMessage(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [canRead, page, pageSize, search, isActive]);

  React.useEffect(() => {
    void loadUnits();
  }, [loadUnits]);

  // -------------------------------------------------------
  // Paginación
  // -------------------------------------------------------

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const firstRecord =
    total === 0 ? 0 : (page - 1) * pageSize + 1;

  const lastRecord = Math.min(page * pageSize, total);

  // -------------------------------------------------------
  // Apertura del formulario
  // -------------------------------------------------------

  const openCreateDialog = () => {
    setFormMode('create');
    setEditingId(null);
    setFormData(INITIAL_FORM);
    setFormError('');
    setDialogOpen(true);
  };

  const openEditDialog = (unit: UnitOfMeasure) => {
    setFormMode('update');
    setEditingId(unit.id);

    setFormData({
      code: unit.code ?? '',
      name: unit.name ?? '',
      symbol: unit.symbol ?? '',
      decimalPlaces: unit.decimalPlaces ?? 0,
      description: unit.description ?? '',
      isActive: unit.isActive,
    });

    setFormError('');
    setDialogOpen(true);
  };

  const closeDialog = () => {
    if (saving) return;

    setDialogOpen(false);
    setEditingId(null);
    setFormData(INITIAL_FORM);
    setFormError('');
  };

  // -------------------------------------------------------
  // Actualización de campos
  // -------------------------------------------------------

  const updateFormField = <K extends keyof UnitForm>(
    field: K,
    value: UnitForm[K],
  ) => {
    setFormData((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  // -------------------------------------------------------
  // Guardar unidad de medida
  // -------------------------------------------------------

  const handleSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();

    if (saving) return;

    if (!formData.name.trim()) {
      setFormError('El nombre de la unidad de medida es obligatorio.');
      return;
    }

    if (formMode === 'create' && !formData.code.trim()) {
      setFormError('El código de la unidad de medida es obligatorio.');
      return;
    }

    if (!formData.symbol.trim()) {
      setFormError('El símbolo de la unidad de medida es obligatorio.');
      return;
    }

    if (
      !Number.isInteger(formData.decimalPlaces) ||
      formData.decimalPlaces < 0
    ) {
      setFormError(
        'La cantidad de decimales debe ser un número entero igual o mayor que cero.',
      );
      return;
    }

    if (formMode === 'update' && !editingId) {
      setFormError(
        'No se encontró la unidad de medida que desea actualizar.',
      );
      return;
    }

    setSaving(true);
    setFormError('');

    try {
      if (formMode === 'create') {
        const createPayload = {
          code: formData.code.trim().toUpperCase(),
          name: formData.name.trim(),
          symbol: formData.symbol.trim(),
          decimalPlaces: formData.decimalPlaces,
          description: formData.description.trim() || undefined,
          isActive: formData.isActive,
        };

        await apiFetch('/units', {
          method: 'POST',
          body: createPayload,
        });
      } else {
        const updatePayload = {
          name: formData.name.trim(),
          symbol: formData.symbol.trim(),
          decimalPlaces: formData.decimalPlaces,
          description: formData.description.trim() || null,
          isActive: formData.isActive,
        };

        await apiFetch(`/units/${editingId}`, {
          method: 'PATCH',
          body: updatePayload,
        });
      }

      setDialogOpen(false);
      setEditingId(null);
      setFormData(INITIAL_FORM);
      setFormError('');

      await loadUnits();
    } catch (error) {
      console.error('Error saving unit of measure:', error);
      setFormError(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  // -------------------------------------------------------
  // Activar / desactivar unidad de medida
  // -------------------------------------------------------

  const handleStatusChange = async (unit: UnitOfMeasure) => {
    if (changingStatusId || !canUpdate) return;

    const nextStatus = !unit.isActive;

    const confirmed = window.confirm(
      nextStatus
        ? `¿Desea reactivar la unidad de medida "${unit.name}"?`
        : `¿Desea dar de baja la unidad de medida "${unit.name}"?\n\n` +
          'La unidad se conservará en el catálogo y podrá consultarse en el filtro de inactivas.',
    );

    if (!confirmed) return;

    setChangingStatusId(unit.id);
    setErrorMessage('');

    try {
      await apiFetch(`/units/${unit.id}`, {
        method: 'PATCH',
        body: {
          isActive: nextStatus,
        },
      });

      await loadUnits();
    } catch (error) {
      console.error('Error changing unit status:', error);

      setErrorMessage(
        `No fue posible ${
          nextStatus ? 'reactivar' : 'dar de baja'
        } la unidad "${unit.name}". ${getErrorMessage(error)}`,
      );
    } finally {
      setChangingStatusId(null);
    }
  };

  // -------------------------------------------------------
  // Limpiar filtros
  // -------------------------------------------------------

  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setIsActive('true');
    setPage(1);
  };

  // -------------------------------------------------------
  // Render sin permisos
  // -------------------------------------------------------

  if (!canRead) {
    return (
      <div className="space-y-4 p-6">
        <h1 className="text-2xl font-bold text-foreground">
          Unidades de Medida
        </h1>

        <div className="rounded-lg border border-border p-6 text-sm text-muted-foreground">
          No tienes permisos para consultar las unidades de medida.
        </div>
      </div>
    );
  }

  // -------------------------------------------------------
  // Render principal
  // -------------------------------------------------------

  return (
    <div className="space-y-6 p-6">
      {/* Encabezado */}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-primary/10 p-2">
            <Ruler className="size-6 text-primary" />
          </div>

          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Unidades de Medida
            </h1>

            <p className="mt-1 text-sm text-muted-foreground">
              Administra las unidades utilizadas en el catálogo de productos.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportExcelButton
            path="/units/export"
            params={{
              search: search || undefined,
              isActive: isActive === 'all' ? undefined : isActive === 'true',
            }}
            fallbackFilename="unidades-medida.xlsx"
          />

          {canCreate && (
            <Button onClick={openCreateDialog}>
              <Plus className="mr-2 size-4" />
              Nueva unidad
            </Button>
          )}
        </div>
      </div>

      {/* Filtros */}

      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Buscar por código, nombre o símbolo..."
            className="pl-9"
          />
        </div>

        <div className="w-full sm:w-44">
          <select
            value={isActive}
            onChange={(event) => {
              setIsActive(event.target.value);
              setPage(1);
            }}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
          >
            <option value="true">Solo activas</option>
            <option value="false">Solo inactivas</option>
            <option value="all">Todas</option>
          </select>
        </div>

        <Button
          variant="outline"
          onClick={clearFilters}
          disabled={!searchInput && isActive === 'true'}
        >
          <X className="mr-2 size-4" />
          Limpiar
        </Button>

        <Button
          variant="outline"
          size="icon"
          onClick={() => void loadUnits()}
          disabled={loading}
          title="Actualizar listado"
        >
          <RefreshCw
            className={`size-4 ${loading ? 'animate-spin' : ''}`}
          />
        </Button>
      </div>

      {/* Mensajes de error */}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
        >
          <div className="flex items-center justify-between gap-3">
            <span>{errorMessage}</span>

            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadUnits()}
            >
              Reintentar
            </Button>
          </div>
        </div>
      )}

      {/* Tabla */}

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">N.º</TableHead>
                <TableHead>Código</TableHead>
                <TableHead>Nombre</TableHead>
                <TableHead>Símbolo</TableHead>
                <TableHead>Decimales</TableHead>
                <TableHead>Estado</TableHead>

                {canUpdate && (
                  <TableHead className="text-right">
                    Acciones
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>

            <TableBody>
              {loading ? (
                Array.from({ length: 5 }).map((_, index) => (
                  <TableRow key={`skeleton-${index}`}>
                    <TableCell>
                      <Skeleton className="h-4 w-6" />
                    </TableCell>

                    <TableCell>
                      <Skeleton className="h-4 w-20" />
                    </TableCell>

                    <TableCell>
                      <Skeleton className="h-4 w-36" />
                    </TableCell>

                    <TableCell>
                      <Skeleton className="h-4 w-12" />
                    </TableCell>

                    <TableCell>
                      <Skeleton className="h-4 w-8" />
                    </TableCell>

                    <TableCell>
                      <Skeleton className="h-5 w-16" />
                    </TableCell>

                    {canUpdate && (
                      <TableCell>
                        <Skeleton className="ml-auto h-8 w-20" />
                      </TableCell>
                    )}
                  </TableRow>
                ))
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={canUpdate ? 7 : 6}
                    className="h-32 text-center text-muted-foreground"
                  >
                    {search
                      ? 'No se encontraron unidades con ese criterio.'
                      : 'Todavía no existen unidades de medida registradas.'}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((unit, index) => (
                  <TableRow key={unit.id}>
                    <TableCell className="text-muted-foreground">
                      {(page - 1) * pageSize + index + 1}
                    </TableCell>

                    <TableCell className="font-medium">
                      {unit.code || '-'}
                    </TableCell>

                    <TableCell className="font-medium text-foreground">
                      {unit.name}
                    </TableCell>

                    <TableCell>
                      {unit.symbol || '-'}
                    </TableCell>

                    <TableCell>
                      {unit.decimalPlaces ?? 0}
                    </TableCell>

                    <TableCell>
                      <span
                        className={
                          unit.isActive
                            ? 'inline-flex rounded-full bg-green-100 px-2.5 py-1 text-xs font-medium text-green-800 dark:bg-green-900/30 dark:text-green-300'
                            : 'inline-flex rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-800 dark:bg-red-900/30 dark:text-red-300'
                        }
                      >
                        {unit.isActive ? 'Activa' : 'Inactiva'}
                      </span>
                    </TableCell>

                    {canUpdate && (
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="outline"
                            size="icon"
                            onClick={() => openEditDialog(unit)}
                            title="Editar unidad"
                          >
                            <Pencil className="size-4" />
                          </Button>

                          <Button
                            variant="outline"
                            size="icon"
                            onClick={() => void handleStatusChange(unit)}
                            disabled={changingStatusId !== null}
                            title={
                              unit.isActive
                                ? 'Dar de baja'
                                : 'Reactivar unidad'
                            }
                          >
                            {changingStatusId === unit.id ? (
                              <RefreshCw className="size-4 animate-spin" />
                            ) : (
                              <Power
                                className={`size-4 ${
                                  unit.isActive
                                    ? 'text-destructive'
                                    : 'text-green-600'
                                }`}
                              />
                            )}
                          </Button>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Paginación */}

        <div className="flex flex-col gap-3 border-t border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-muted-foreground">
            Mostrando{' '}
            <span className="font-medium text-foreground">
              {firstRecord} - {lastRecord}
            </span>{' '}
            de{' '}
            <span className="font-medium text-foreground">
              {total}
            </span>{' '}
            {total === 1 ? 'registro' : 'registros'}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Label
                htmlFor="unit-page-size"
                className="text-xs text-muted-foreground"
              >
                Mostrar
              </Label>

              <select
                id="unit-page-size"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>

            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                onClick={() =>
                  setPage((previous) => Math.max(1, previous - 1))
                }
                disabled={page <= 1 || loading}
                title="Página anterior"
              >
                <ChevronLeft className="size-4" />
              </Button>

              <span className="min-w-20 text-center text-sm text-muted-foreground">
                Página {page} de {totalPages}
              </span>

              <Button
                variant="outline"
                size="icon"
                onClick={() =>
                  setPage((previous) =>
                    Math.min(totalPages, previous + 1),
                  )
                }
                disabled={page >= totalPages || loading}
                title="Página siguiente"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal crear / editar */}

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
      >
        <DialogContent className="sm:max-w-[540px]">
          <DialogTitle>
            {formMode === 'create'
              ? 'Registrar unidad de medida'
              : 'Editar unidad de medida'}
          </DialogTitle>

          <DialogDescription>
            {formMode === 'create'
              ? 'Completa la información para registrar una nueva unidad de medida.'
              : 'Modifica la información de la unidad. El código no puede modificarse.'}
          </DialogDescription>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Código y nombre */}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="unit-code">
                  Código <span className="text-destructive">*</span>
                </Label>

                <Input
                  id="unit-code"
                  value={formData.code}
                  onChange={(event) =>
                    updateFormField('code', event.target.value)
                  }
                  placeholder="Ej. UND"
                  maxLength={60}
                  disabled={saving || formMode === 'update'}
                  required={formMode === 'create'}
                />

                {formMode === 'update' && (
                  <p className="text-xs text-muted-foreground">
                    El código es inmutable después de crear la unidad.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="unit-name">
                  Nombre <span className="text-destructive">*</span>
                </Label>

                <Input
                  id="unit-name"
                  value={formData.name}
                  onChange={(event) =>
                    updateFormField('name', event.target.value)
                  }
                  placeholder="Ej. Unidad"
                  maxLength={160}
                  disabled={saving}
                  required
                />
              </div>
            </div>

            {/* Símbolo y decimales */}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="unit-symbol">
                  Símbolo <span className="text-destructive">*</span>
                </Label>

                <Input
                  id="unit-symbol"
                  value={formData.symbol}
                  onChange={(event) =>
                    updateFormField('symbol', event.target.value)
                  }
                  placeholder="Ej. und"
                  maxLength={30}
                  disabled={saving}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="unit-decimals">
                  Cantidad de decimales
                </Label>

                <Input
                  id="unit-decimals"
                  type="number"
                  min={0}
                  step={1}
                  value={formData.decimalPlaces}
                  onChange={(event) =>
                    updateFormField(
                      'decimalPlaces',
                      Number(event.target.value),
                    )
                  }
                  disabled={saving}
                />
              </div>
            </div>

            {/* Descripción */}

            <div className="space-y-2">
              <Label htmlFor="unit-description">
                Descripción
              </Label>

              <textarea
                id="unit-description"
                value={formData.description}
                onChange={(event) =>
                  updateFormField('description', event.target.value)
                }
                placeholder="Descripción de la unidad de medida..."
                rows={3}
                disabled={saving}
                className="flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              />
            </div>

            {/* Estado */}

            <div className="flex items-center gap-3">
              <input
                id="unit-active"
                type="checkbox"
                checked={formData.isActive}
                onChange={(event) =>
                  updateFormField('isActive', event.target.checked)
                }
                disabled={saving}
                className="size-4 rounded border-input accent-primary"
              />

              <Label
                htmlFor="unit-active"
                className="cursor-pointer"
              >
                Unidad activa
              </Label>
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
              >
                {formError}
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={closeDialog}
                disabled={saving}
              >
                Cancelar
              </Button>

              <Button type="submit" disabled={saving}>
                {saving ? (
                  <>
                    <RefreshCw className="mr-2 size-4 animate-spin" />
                    Guardando...
                  </>
                ) : (
                  <>
                    {formMode === 'create' ? (
                      <Plus className="mr-2 size-4" />
                    ) : (
                      <Pencil className="mr-2 size-4" />
                    )}

                    {formMode === 'create'
                      ? 'Registrar unidad'
                      : 'Guardar cambios'}
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
