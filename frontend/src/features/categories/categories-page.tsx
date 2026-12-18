
'use client';

import * as React from 'react';
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  X,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  FolderTree,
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

type Category = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  parentId?: string | null;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
};

type CategoryForm = {
  code: string;
  name: string;
  description: string;
  isActive: boolean;
};

type ListResponse = {
  rows: Category[];
  total: number;
};

const INITIAL_FORM: CategoryForm = {
  code: '',
  name: '',
  description: '',
  isActive: true,
};

function normalizeCategoryResponse(result: any): ListResponse {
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

export function CategoriesPage() {
  const { can } = usePermissions();

  // ---------------------------------------------------------
  // Permisos
  // ---------------------------------------------------------

  const canRead = can('products.category.read');
  const canCreate = can('products.category.create');
  const canUpdate = can('products.category.update');
  const canDelete = can('products.category.delete');

  // ---------------------------------------------------------
  // Estado del listado
  // ---------------------------------------------------------

  const [rows, setRows] = React.useState<Category[]>([]);
  const [total, setTotal] = React.useState(0);

  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);

  const [search, setSearch] = React.useState('');
  const [searchInput, setSearchInput] = React.useState('');

  const [isActive, setIsActive] = React.useState('true');

  const [loading, setLoading] = React.useState(true);
  const [errorMessage, setErrorMessage] = React.useState('');

  // ---------------------------------------------------------
  // Estado del formulario
  // ---------------------------------------------------------

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const [formMode, setFormMode] = React.useState<'create' | 'update'>(
    'create',
  );

  const [editingId, setEditingId] = React.useState<string | null>(null);

  const [formData, setFormData] =
    React.useState<CategoryForm>(INITIAL_FORM);

  const [formError, setFormError] = React.useState('');

  // ---------------------------------------------------------
  // Estado de baja lógica
  // ---------------------------------------------------------

  const [deletingId, setDeletingId] = React.useState<string | null>(null);

  // ---------------------------------------------------------
  // Búsqueda con debounce
  // ---------------------------------------------------------

  React.useEffect(() => {
    const timeout = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);

    return () => window.clearTimeout(timeout);
  }, [searchInput]);

  // ---------------------------------------------------------
  // Carga de categorías
  // ---------------------------------------------------------

  const loadCategories = React.useCallback(async () => {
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

      const result = await apiFetch(
        `/categories?${params.toString()}`,
      );

      const normalized = normalizeCategoryResponse(result);

      setRows(normalized.rows);
      setTotal(normalized.total);
    } catch (error) {
      console.error('Error loading categories:', error);
      setRows([]);
      setTotal(0);
      setErrorMessage(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [canRead, page, pageSize, search, isActive]);

  React.useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  // ---------------------------------------------------------
  // Paginación
  // ---------------------------------------------------------

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const firstRecord =
    total === 0 ? 0 : (page - 1) * pageSize + 1;

  const lastRecord = Math.min(page * pageSize, total);

  // ---------------------------------------------------------
  // Apertura del formulario
  // ---------------------------------------------------------

  const openCreateDialog = () => {
    setFormMode('create');
    setEditingId(null);
    setFormData(INITIAL_FORM);
    setFormError('');
    setDialogOpen(true);
  };

  const openEditDialog = (category: Category) => {
    setFormMode('update');
    setEditingId(category.id);

    setFormData({
      code: category.code ?? '',
      name: category.name ?? '',
      description: category.description ?? '',
      isActive: category.isActive,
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

  // ---------------------------------------------------------
  // Actualización de campos
  // ---------------------------------------------------------

  const updateFormField = <K extends keyof CategoryForm>(
    field: K,
    value: CategoryForm[K],
  ) => {
    setFormData((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  // ---------------------------------------------------------
  // Guardar categoría
  // ---------------------------------------------------------

  const handleSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();

    if (saving) return;

    if (!formData.name.trim()) {
      setFormError('El nombre de la categoría es obligatorio.');
      return;
    }

    if (formMode === 'create' && !formData.code.trim()) {
      setFormError('El código de la categoría es obligatorio.');
      return;
    }

    if (formMode === 'update' && !editingId) {
      setFormError('No se encontró la categoría que desea actualizar.');
      return;
    }

    setSaving(true);
    setFormError('');

    try {
      if (formMode === 'create') {
        // El DTO de creación admite el código.
        const createPayload = {
          code: formData.code.trim(),
          name: formData.name.trim(),
          description: formData.description.trim() || undefined,
          isActive: formData.isActive,
        };

        await apiFetch('/categories', {
          method: 'POST',
          body: createPayload,
        });
      } else {
        // IMPORTANTE:
        // UpdateCategoryDto no admite el campo code.
        // El código permanece inmutable después de crear la categoría.
        const updatePayload = {
          name: formData.name.trim(),
          description: formData.description.trim() || null,
          isActive: formData.isActive,
        };

        await apiFetch(`/categories/${editingId}`, {
          method: 'PATCH',
          body: updatePayload,
        });
      }

      setDialogOpen(false);
      setEditingId(null);
      setFormData(INITIAL_FORM);
      setFormError('');

      await loadCategories();
    } catch (error) {
      console.error('Error saving category:', error);
      setFormError(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  // ---------------------------------------------------------
  // Baja lógica
  // ---------------------------------------------------------

  const handleDelete = async (category: Category) => {
    if (deletingId) return;

    const confirmed = window.confirm(
      `¿Está seguro de dar de baja la categoría "${category.name}"?\n\n` +
      'Esta operación la marcará como eliminada y desactivada. ' +
      'No se borrarán físicamente sus datos.',
    );

    if (!confirmed) return;

    setDeletingId(category.id);
    setErrorMessage('');

    try {
      await apiFetch(`/categories/${category.id}`, {
        method: 'DELETE',
      });

      // Si se elimina el último registro de una página,
      // retrocedemos a la página anterior.
      const remaining = total - 1;

      if (page > 1 && remaining <= (page - 1) * pageSize) {
        setPage((previous) => previous - 1);
      } else {
        await loadCategories();
      }
    } catch (error) {
      console.error('Error giving category deactivation:', error);

      setErrorMessage(
        `No fue posible dar de baja la categoría "${category.name}". ` +
        getErrorMessage(error),
      );
    } finally {
      setDeletingId(null);
    }
  };

  // ---------------------------------------------------------
  // Limpiar filtros
  // ---------------------------------------------------------

  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setIsActive('true');
    setPage(1);
  };

  // ---------------------------------------------------------
  // Render
  // ---------------------------------------------------------

  if (!canRead) {
    return (
      <div className="space-y-4 p-6">
        <h1 className="text-2xl font-bold text-foreground">
          Gestión de Categorías
        </h1>

        <div className="rounded-lg border border-border p-6 text-sm text-muted-foreground">
          No tienes permisos para consultar las categorías.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      {/* Encabezado */}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-primary/10 p-2">
              <FolderTree className="size-6 text-primary" />
            </div>

            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                Gestión de Categorías
              </h1>

              <p className="mt-1 text-sm text-muted-foreground">
                Administra las categorías del catálogo de productos.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportExcelButton
            path="/categories/export"
            params={{
              search: search || undefined,
              isActive: isActive === 'all' ? undefined : isActive === 'true',
            }}
            fallbackFilename="categorias.xlsx"
          />

          {canCreate && (
            <Button onClick={openCreateDialog}>
              <Plus className="mr-2 size-4" />
              Nueva categoría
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
            placeholder="Buscar por nombre o código..."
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
          onClick={() => void loadCategories()}
          disabled={loading}
          title="Actualizar listado"
        >
          <RefreshCw
            className={`size-4 ${loading ? 'animate-spin' : ''}`}
          />
        </Button>
      </div>

      {/* Mensaje de error */}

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
              onClick={() => void loadCategories()}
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
                <TableHead>Descripción</TableHead>
                <TableHead>Estado</TableHead>

                {(canUpdate || canDelete) && (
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
                      <Skeleton className="h-4 w-40" />
                    </TableCell>

                    <TableCell>
                      <Skeleton className="h-5 w-16" />
                    </TableCell>

                    {(canUpdate || canDelete) && (
                      <TableCell>
                        <Skeleton className="ml-auto h-8 w-20" />
                      </TableCell>
                    )}
                  </TableRow>
                ))
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={canUpdate || canDelete ? 6 : 5}
                    className="h-32 text-center text-muted-foreground"
                  >
                    {search
                      ? 'No se encontraron categorías con ese criterio.'
                      : 'Todavía no existen categorías registradas.'}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((category, index) => (
                  <TableRow key={category.id}>
                    <TableCell className="text-muted-foreground">
                      {(page - 1) * pageSize + index + 1}
                    </TableCell>

                    <TableCell className="font-medium">
                      {category.code || '-'}
                    </TableCell>

                    <TableCell className="font-medium text-foreground">
                      {category.name}
                    </TableCell>

                    <TableCell className="max-w-xs truncate text-muted-foreground">
                      {category.description || '-'}
                    </TableCell>

                    <TableCell>
                      <span
                        className={
                          category.isActive
                            ? 'inline-flex rounded-full bg-green-100 px-2.5 py-1 text-xs font-medium text-green-800 dark:bg-green-900/30 dark:text-green-300'
                            : 'inline-flex rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-800 dark:bg-red-900/30 dark:text-red-300'
                        }
                      >
                        {category.isActive ? 'Activa' : 'Inactiva'}
                      </span>
                    </TableCell>

                    {(canUpdate || canDelete) && (
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          {canUpdate && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() => openEditDialog(category)}
                              title="Editar categoría"
                            >
                              <Pencil className="size-4" />
                            </Button>
                          )}

                          {canDelete && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() => void handleDelete(category)}
                              disabled={deletingId !== null}
                              title="Dar de baja categoría"
                            >
                              {deletingId === category.id ? (
                                <RefreshCw className="size-4 animate-spin" />
                              ) : (
                                <Trash2 className="size-4 text-destructive" />
                              )}
                            </Button>
                          )}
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
                htmlFor="page-size"
                className="text-xs text-muted-foreground"
              >
                Mostrar
              </Label>

              <select
                id="page-size"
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
          if (!open) {
            closeDialog();
          }
        }}
      >
        <DialogContent className="sm:max-w-[520px]">
          <DialogTitle>
            {formMode === 'create'
              ? 'Crear nueva categoría'
              : 'Editar categoría'}
          </DialogTitle>

          <DialogDescription>
            {formMode === 'create'
              ? 'Registra una nueva categoría para organizar los productos.'
              : 'Modifica la información de la categoría seleccionada. El código no puede modificarse.'}
          </DialogDescription>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Nombre */}

            <div className="space-y-2">
              <Label htmlFor="category-name">
                Nombre <span className="text-destructive">*</span>
              </Label>

              <Input
                id="category-name"
                value={formData.name}
                onChange={(event) =>
                  updateFormField('name', event.target.value)
                }
                placeholder="Ej. Herramientas"
                maxLength={160}
                disabled={saving}
                required
                autoFocus
              />
            </div>

            {/* Código */}

            <div className="space-y-2">
              <Label htmlFor="category-code">
                Código <span className="text-destructive">*</span>
              </Label>

              <Input
                id="category-code"
                value={formData.code}
                onChange={(event) =>
                  updateFormField('code', event.target.value)
                }
                placeholder="Ej. HERR"
                maxLength={60}
                disabled={saving || formMode === 'update'}
                readOnly={formMode === 'update'}
                required={formMode === 'create'}
              />

              {formMode === 'update' && (
                <p className="text-xs text-muted-foreground">
                  El código es inmutable después de crear la categoría.
                </p>
              )}
            </div>

            {/* Descripción */}

            <div className="space-y-2">
              <Label htmlFor="category-description">
                Descripción
              </Label>

              <textarea
                id="category-description"
                value={formData.description}
                onChange={(event) =>
                  updateFormField('description', event.target.value)
                }
                placeholder="Descripción de la categoría..."
                rows={3}
                disabled={saving}
                className="flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              />
            </div>

            {/* Estado */}

            <div className="flex items-center gap-3">
              <input
                id="category-active"
                type="checkbox"
                checked={formData.isActive}
                onChange={(event) =>
                  updateFormField('isActive', event.target.checked)
                }
                disabled={saving}
                className="size-4 rounded border-input accent-primary"
              />

              <Label
                htmlFor="category-active"
                className="cursor-pointer"
              >
                Categoría activa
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
                      ? 'Crear categoría'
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
