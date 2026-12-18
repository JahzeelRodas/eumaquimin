
'use client';

import * as React from 'react';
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
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/ui/tooltip';
import {
  EditIcon,
  PlusIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/api-client';
import { usePermissions } from '@/hooks/use-permissions';

type SellerRow = {
  id: string;
  code: string;
  isActive: boolean;
  user?: {
    id?: string;
    email?: string;
    username?: string | null;
    firstName?: string;
    lastName?: string;
  };
  employee?: {
    id?: string;
    code?: string;
    firstName?: string;
    lastName?: string;
    fullName?: string;
  } | null;
  branches?: Array<{
    id?: string;
    branchId?: string;
    code?: string;
    name?: string;
    branch?: {
      id?: string;
      code?: string;
      name?: string;
    };
  }>;
};

type SellerListResponse = {
  data?: SellerRow[];
  meta?: {
    total?: number;
    page?: number;
    pageSize?: number;
    totalPages?: number;
  };
};

type UserOption = {
  id: string;
  email: string;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  status?: string;
};

type UserListResponse = {
  data?: UserOption[];
  meta?: {
    total?: number;
  };
};

type EmployeeOption = {
  id: string;
  code: string;
  firstName: string;
  lastName: string;
  fullName?: string;
  userId?: string | null;
  status?: string;
};

type EmployeeListResponse = {
  data?: EmployeeOption[];
  meta?: {
    total?: number;
  };
};

type BranchOption = {
  id: string;
  code: string;
  name: string;
  isActive?: boolean;
};

type BranchListResponse = {
  data?: BranchOption[];
  meta?: {
    total?: number;
  };
};

type SellerForm = {
  userId: string;
  employeeId: string;
  isActive: boolean;
  branchIds: string[];
};

const emptyForm: SellerForm = {
  userId: '',
  employeeId: '',
  isActive: true,
  branchIds: [],
};

const inputClass =
  'w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-50';

const labelClass =
  'mb-1 block text-sm font-medium text-foreground';

export function SellersPage() {
  const { can } = usePermissions();

  const [rows, setRows] = React.useState<SellerRow[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);
  const [search, setSearch] = React.useState('');

  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const [refreshKey, setRefreshKey] = React.useState(0);

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [formMode, setFormMode] =
    React.useState<'create' | 'update'>('create');
  const [editingId, setEditingId] =
    React.useState<string | null>(null);
  const [formData, setFormData] =
    React.useState<SellerForm>(emptyForm);

  // Catálogos para los selectores.
  const [users, setUsers] = React.useState<UserOption[]>([]);
  const [employees, setEmployees] =
    React.useState<EmployeeOption[]>([]);
  const [branches, setBranches] =
    React.useState<BranchOption[]>([]);

  const [loadingCatalogs, setLoadingCatalogs] =
    React.useState(false);
  const [catalogError, setCatalogError] = React.useState('');

  const canRead = can('sellers.seller.read');
  const canCreate = can('sellers.seller.create');
  const canUpdate = can('sellers.seller.update');

  // ------------------------------------------------------------
  // Cargar vendedores
  // ------------------------------------------------------------

  React.useEffect(() => {
    if (!canRead) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    const loadSellers = async () => {
      setLoading(true);
      setError('');

      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: String(pageSize),
          search: search.trim(),
        });

        const result = await apiFetch<SellerListResponse>(
          `/sellers?${params.toString()}`,
          { skipAuthRefresh: true },
        );

        if (cancelled) return;

        setRows(result?.data ?? []);
        setTotal(result?.meta?.total ?? 0);
      } catch (err) {
        if (cancelled) return;

        console.error('Error loading sellers:', err);
        setError('No fue posible cargar los vendedores.');
        setRows([]);
        setTotal(0);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadSellers();

    return () => {
      cancelled = true;
    };
  }, [page, pageSize, search, refreshKey, canRead]);

  // ------------------------------------------------------------
  // Cargar catálogos
  // ------------------------------------------------------------

  const loadCatalogs = React.useCallback(async () => {
    setLoadingCatalogs(true);
    setCatalogError('');

    try {
      const usersParams = new URLSearchParams({
        page: '1',
        pageSize: '100',
        availableForSeller: 'true',
      });

      const employeesParams = new URLSearchParams({
        page: '1',
        pageSize: '100',
        availableForSeller: 'true',
      });

      const branchesParams = new URLSearchParams({
        page: '1',
        pageSize: '100',
        isActive: 'true',
      });

      const [usersResult, employeesResult, branchesResult] =
        await Promise.all([
          apiFetch<UserListResponse>(
            `/users?${usersParams.toString()}`,
            { skipAuthRefresh: true },
          ),
          apiFetch<EmployeeListResponse>(
            `/employees?${employeesParams.toString()}`,
            { skipAuthRefresh: true },
          ),
          apiFetch<BranchListResponse>(
            `/branches?${branchesParams.toString()}`,
            { skipAuthRefresh: true },
          ),
        ]);

      setUsers(usersResult?.data ?? []);
      setEmployees(employeesResult?.data ?? []);
      setBranches(branchesResult?.data ?? []);
    } catch (err) {
      console.error('Error loading seller catalogs:', err);
      setCatalogError(
        'No fue posible cargar los usuarios, empleados o sucursales. Verifica tus permisos e intenta nuevamente.',
      );
    } finally {
      setLoadingCatalogs(false);
    }
  }, []);

  // ------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------

  const totalPages = Math.max(
    1,
    Math.ceil(total / pageSize),
  );

  const updateField = <K extends keyof SellerForm>(
    field: K,
    value: SellerForm[K],
  ) => {
    setFormData((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const getSellerBranchIds = (seller: SellerRow): string[] => {
    return (seller.branches ?? [])
      .map((item) =>
        item.branchId ?? item.id ?? item.branch?.id,
      )
      .filter((id): id is string => Boolean(id));
  };

  const getEmployeeName = (employee: EmployeeOption) => {
    return (
      employee.fullName ||
      [employee.firstName, employee.lastName]
        .filter(Boolean)
        .join(' ') ||
      employee.code
    );
  };

  const getUserName = (user: UserOption) => {
    const fullName = [
      user.firstName,
      user.lastName,
    ]
      .filter(Boolean)
      .join(' ');

    return user.username || fullName || user.email;
  };

  // ------------------------------------------------------------
  // Abrir formularios
  // ------------------------------------------------------------

  const openCreateDialog = () => {
    setFormMode('create');
    setEditingId(null);
    setFormData({ ...emptyForm });
    setError('');
    setCatalogError('');
    setDialogOpen(true);

    void loadCatalogs();
  };

  const openEditDialog = (seller: SellerRow) => {
    const currentEmployee = seller.employee;

    setFormMode('update');
    setEditingId(seller.id);

    setFormData({
      userId: seller.user?.id ?? '',
      employeeId: currentEmployee?.id ?? '',
      isActive: seller.isActive,
      branchIds: getSellerBranchIds(seller),
    });

    setError('');
    setCatalogError('');
    setDialogOpen(true);

    void loadCatalogs();
  };

  const closeDialog = (open: boolean) => {
    if (saving) return;

    setDialogOpen(open);

    if (!open) {
      setFormData({ ...emptyForm });
      setEditingId(null);
      setFormMode('create');
      setError('');
      setCatalogError('');
    }
  };

  // ------------------------------------------------------------
  // Sucursales múltiples
  // ------------------------------------------------------------

  const handleBranchSelection = (
    event: React.ChangeEvent<HTMLSelectElement>,
  ) => {
    const selectedIds = Array.from(
      event.target.selectedOptions,
      (option) => option.value,
    );

    updateField('branchIds', selectedIds);
  };

  // ------------------------------------------------------------
  // Guardar vendedor
  // ------------------------------------------------------------

  const handleSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();

    if (saving) return;

    setError('');

    if (formMode === 'create' && !formData.userId) {
      setError('Selecciona un usuario para crear el perfil de vendedor.');
      return;
    }

    setSaving(true);

    try {
      if (formMode === 'create') {
        // El backend genera automáticamente el código VEN-XXXX.
        await apiFetch('/sellers', {
          method: 'POST',
          body: {
            userId: formData.userId,
            employeeId: formData.employeeId || null,
            isActive: formData.isActive,
            branchIds: formData.branchIds,
          },
          skipAuthRefresh: true,
        });
      } else {
        if (!editingId) {
          throw new Error(
            'No se encontró el identificador del vendedor.',
          );
        }

        await apiFetch(`/sellers/${editingId}`, {
          method: 'PATCH',
          body: {
            employeeId: formData.employeeId || null,
            isActive: formData.isActive,
          },
          skipAuthRefresh: true,
        });

        await apiFetch(`/sellers/${editingId}/branches`, {
          method: 'PUT',
          body: {
            branchIds: formData.branchIds,
          },
          skipAuthRefresh: true,
        });
      }

      setDialogOpen(false);
      setFormData({ ...emptyForm });
      setEditingId(null);
      setFormMode('create');
      setPage(1);
      setRefreshKey((current) => current + 1);

      // Actualizar opciones para que el usuario recién asignado
      // deje de aparecer como disponible.
      void loadCatalogs();
    } catch (err) {
      console.error('Error saving seller:', err);

      setError(
        err instanceof Error
          ? err.message
          : 'No fue posible guardar el vendedor. Verifica los datos e intenta nuevamente.',
      );
    } finally {
      setSaving(false);
    }
  };

  // ------------------------------------------------------------
  // Sin permiso de lectura
  // ------------------------------------------------------------

  if (!canRead) {
    return (
      <div className="py-10 text-center text-muted-foreground">
        No tienes permisos para consultar los vendedores.
      </div>
    );
  }

  // ------------------------------------------------------------
  // Render
  // ------------------------------------------------------------

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            Gestión de Vendedores
          </h1>

          <p className="mt-1 text-sm text-muted-foreground">
            Consulta y administra los vendedores registrados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportExcelButton
            path="/sellers/export"
            params={{ search: search.trim() || undefined }}
            fallbackFilename="vendedores.xlsx"
          />

          {canCreate && (
            <Button onClick={openCreateDialog}>
              <PlusIcon className="me-2 size-4" aria-hidden />
              Nuevo vendedor
            </Button>
          )}
        </div>
      </div>

      {/* Búsqueda */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder="Buscar por código o usuario..."
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/20 sm:max-w-md"
        />

        <div className="flex items-center gap-2">
          <label className="text-sm text-muted-foreground">
            Mostrar
          </label>

          <select
            value={pageSize}
            onChange={(event) => {
              setPageSize(Number(event.target.value));
              setPage(1);
            }}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm"
          >
            <option value={5}>5</option>
            <option value={10}>10</option>
            <option value={20}>20</option>
            <option value={50}>50</option>
          </select>
        </div>
      </div>

      {/* Tabla */}
      <div className="overflow-hidden rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Usuario</TableHead>
              <TableHead>Empleado</TableHead>
              <TableHead>Sucursales</TableHead>
              <TableHead>Estado</TableHead>
              {canUpdate && <TableHead>Acciones</TableHead>}
            </TableRow>
          </TableHeader>

          <TableBody>
            {loading ? (
              Array.from({ length: 4 }).map((_, index) => (
                <TableRow key={index}>
                  {Array.from({
                    length: canUpdate ? 6 : 5,
                  }).map((__, cellIndex) => (
                    <TableCell key={cellIndex}>
                      <Skeleton className="h-5 w-24" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={canUpdate ? 6 : 5}
                  className="h-28 text-center text-muted-foreground"
                >
                  {error || 'No se encontraron vendedores.'}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => {
                const employeeName =
                  row.employee?.fullName ||
                  [
                    row.employee?.firstName,
                    row.employee?.lastName,
                  ]
                    .filter(Boolean)
                    .join(' ') ||
                  '-';

                return (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">
                      {row.code}
                    </TableCell>

                    <TableCell>
                      {row.user?.email || '-'}
                    </TableCell>

                    <TableCell>{employeeName}</TableCell>

                    <TableCell>
                      {row.branches?.length ?? 0}
                    </TableCell>

                    <TableCell>
                      <span
                        className={cn(
                          'inline-flex rounded-full px-2 py-1 text-xs font-medium',
                          row.isActive
                            ? 'bg-green-100 text-green-800'
                            : 'bg-red-100 text-red-800',
                        )}
                      >
                        {row.isActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </TableCell>

                    {canUpdate && (
                      <TableCell>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => openEditDialog(row)}
                              aria-label={`Editar vendedor ${row.code}`}
                            >
                              <EditIcon className="size-4" />
                            </Button>
                          </TooltipTrigger>

                          <TooltipContent>
                            Editar vendedor
                          </TooltipContent>
                        </Tooltip>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Paginación */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Mostrando{' '}
          {total === 0 ? 0 : (page - 1) * pageSize + 1}
          {' - '}
          {Math.min(page * pageSize, total)}
          {' de '}
          {total} registros
        </p>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1 || loading}
            onClick={() =>
              setPage((current) => current - 1)
            }
          >
            Anterior
          </Button>

          <span className="text-sm text-muted-foreground">
            Página {page} de {totalPages}
          </span>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= totalPages || loading}
            onClick={() =>
              setPage((current) => current + 1)
            }
          >
            Siguiente
          </Button>
        </div>
      </div>

      {/* Formulario */}
      <Dialog open={dialogOpen} onOpenChange={closeDialog}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogTitle>
            {formMode === 'create'
              ? 'Crear vendedor'
              : 'Editar vendedor'}
          </DialogTitle>

          <DialogDescription>
            {formMode === 'create'
              ? 'Selecciona el usuario existente y configura su perfil de vendedor.'
              : 'Actualiza el empleado asociado, las sucursales y el estado del vendedor.'}
          </DialogDescription>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Código automático */}
            {formMode === 'update' && (
              <div>
                <label className={labelClass}>
                  Código de vendedor
                </label>

                <input
                  type="text"
                  value={
                    rows.find((row) => row.id === editingId)?.code ?? ''
                  }
                  disabled
                  className={inputClass}
                />

                <p className="mt-1 text-xs text-muted-foreground">
                  El código es asignado automáticamente por el sistema.
                </p>
              </div>
            )}

            {/* Usuario */}
            {formMode === 'create' && (
              <div>
                <label className={labelClass}>
                  Usuario <span className="text-red-500">*</span>
                </label>

                <select
                  value={formData.userId}
                  onChange={(event) =>
                    updateField('userId', event.target.value)
                  }
                  disabled={saving || loadingCatalogs}
                  required
                  className={inputClass}
                >
                  <option value="">
                    {loadingCatalogs
                      ? 'Cargando usuarios...'
                      : 'Selecciona un usuario'}
                  </option>

                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {getUserName(user)} — {user.email}
                    </option>
                  ))}
                </select>

                <p className="mt-1 text-xs text-muted-foreground">
                  Se muestran usuarios activos que todavía no tienen un
                  perfil de vendedor.
                </p>

                {!loadingCatalogs && users.length === 0 && (
                  <p className="mt-1 text-xs text-amber-700">
                    No hay usuarios disponibles para asignar como vendedores.
                  </p>
                )}
              </div>
            )}

            {/* Empleado opcional */}
            <div>
              <label className={labelClass}>
                Empleado asociado
              </label>

              <select
                value={formData.employeeId}
                onChange={(event) =>
                  updateField('employeeId', event.target.value)
                }
                disabled={saving || loadingCatalogs}
                className={inputClass}
              >
                <option value="">
                  Sin empleado asociado
                </option>

                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.code} — {getEmployeeName(employee)}
                  </option>
                ))}

                {formMode === 'update' &&
                  formData.employeeId &&
                  !employees.some(
                    (employee) => employee.id === formData.employeeId,
                  ) && (
                    <option value={formData.employeeId}>
                      Empleado actualmente asociado
                    </option>
                  )}
              </select>

              <p className="mt-1 text-xs text-muted-foreground">
                Opcional. El vendedor puede existir sin estar vinculado a
                un empleado.
              </p>
            </div>

            {/* Sucursales */}
            <div>
              <label className={labelClass}>
                Sucursales asignadas
              </label>

              <select
                multiple
                value={formData.branchIds}
                onChange={handleBranchSelection}
                disabled={saving || loadingCatalogs}
                className={`${inputClass} min-h-36`}
              >
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.code} — {branch.name}
                  </option>
                ))}
              </select>

              <p className="mt-1 text-xs text-muted-foreground">
                Puedes seleccionar varias sucursales. En Windows,
                mantén presionada la tecla Ctrl mientras seleccionas.
              </p>
            </div>

            {/* Estado */}
            <div>
              <label className={labelClass}>
                Estado
              </label>

              <select
                value={formData.isActive ? 'true' : 'false'}
                onChange={(event) =>
                  updateField(
                    'isActive',
                    event.target.value === 'true',
                  )
                }
                disabled={saving}
                className={inputClass}
              >
                <option value="true">Activo</option>
                <option value="false">Inactivo</option>
              </select>
            </div>

            {catalogError && (
              <div
                role="alert"
                className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
              >
                {catalogError}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => closeDialog(false)}
              >
                Cancelar
              </Button>

              <Button
                type="submit"
                disabled={
                  saving ||
                  loadingCatalogs ||
                  (formMode === 'create' && users.length === 0)
                }
              >
                {saving
                  ? 'Guardando...'
                  : formMode === 'create'
                    ? 'Crear vendedor'
                    : 'Guardar cambios'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
