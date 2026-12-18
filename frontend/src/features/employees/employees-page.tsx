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
  EditIcon,
  PlusIcon,
  CopyIcon,
  CheckIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/api-client';

interface Employee {
  id: string;
  code: string;
  firstName: string;
  lastName: string;
  documentType?: string | null;
  documentNumber?: string | null;
  position?: string | null;
  department?: string | null;
  phone?: string | null;
  email?: string | null;
  branchId?: string | null;
  userId?: string | null;
  hireDate?: string | null;
  status: string;
  notes?: string | null;

  branch?: {
    id: string;
    code: string;
    name: string;
  } | null;

  user?: {
    id: string;
    email: string;
    username?: string | null;
    firstName?: string | null;
    lastName?: string | null;
  } | null;

  seller?: {
    id: string;
    code: string;
    isActive: boolean;
  } | null;
}

interface EmployeeFormData {
  code: string;
  firstName: string;
  lastName: string;
  documentNumber: string;
  position: string;
  department: string;
  phone: string;
  email: string;
  branchId: string;
  hireDate: string;
  status: string;
  notes: string;
  isSeller: boolean;
}

interface EmployeeCredentials {
  username: string;
  email: string;
  temporaryPassword: string;
}

interface EmployeeCreateResponse extends Employee {
  credentials?: EmployeeCredentials;
}

interface EmployeeListResponse {
  data?: Employee[];
  meta?: {
    page?: number;
    pageSize?: number;
    total?: number;
    totalPages?: number;
  };
}

interface Branch {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

interface BranchListResponse {
  data?: Branch[];
  meta?: {
    page?: number;
    pageSize?: number;
    total?: number;
    totalPages?: number;
  };
}

const INITIAL_FORM: EmployeeFormData = {
  code: '',
  firstName: '',
  lastName: '',
  documentNumber: '',
  position: '',
  department: '',
  phone: '',
  email: '',
  branchId: '',
  hireDate: '',
  status: 'ACTIVE',
  notes: '',
  isSeller: false,
};

const inputClass =
  'w-full rounded border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-50';

const labelClass = 'mb-1 block text-sm font-medium text-foreground';

function isSellerEmployee(employee: Employee): boolean {
  if (employee.seller) return true;
  if (employee.code?.trim().toUpperCase().startsWith('VEN-')) return true;
  return (employee.position ?? '').trim().toLowerCase() === 'vendedor';
}

function getNextEmployeeCode(
  employees: Employee[],
  isSeller: boolean,
): string {
  const prefix = isSeller ? 'VEN' : 'USU';
  const pattern = new RegExp(`^${prefix}-(\\d+)$`, 'i');
  let maxNumber = 0;

  for (const emp of employees) {
    const matchesPrefix = isSeller
      ? isSellerEmployee(emp)
      : !isSellerEmployee(emp);

    if (!matchesPrefix) continue;

    const code = (emp.code ?? '').trim();
    const match = code.match(pattern);

    if (match?.[1]) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNumber) {
        maxNumber = parsed;
      }
    } else {
      const trailingMatch = code.match(/(\d+)$/);
      if (trailingMatch?.[1]) {
        const parsed = Number.parseInt(trailingMatch[1], 10);
        if (Number.isFinite(parsed) && parsed > maxNumber) {
          maxNumber = parsed;
        }
      }
    }
  }

  const nextNumber = maxNumber + 1;
  const padded = String(nextNumber).padStart(3, '0');
  return `${prefix}-${padded}`;
}

export function EmployeesPage() {
  const router = useRouter();
  const { can } = usePermissions();

  // List state
  const [rows, setRows] = React.useState<Employee[]>([]);
  const [allEmployeesForCode, setAllEmployeesForCode] = React.useState<
    Employee[]
  >([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);
  const [search, setSearch] = React.useState('');
  const [status, setStatus] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(true);

  // Form state
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [formMode, setFormMode] = React.useState<'create' | 'update'>(
    'create',
  );
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [formData, setFormData] =
    React.useState<EmployeeFormData>(INITIAL_FORM);
  const [formError, setFormError] = React.useState('');

  // Temporary credentials
  const [credentialsOpen, setCredentialsOpen] = React.useState(false);
  const [credentials, setCredentials] =
    React.useState<EmployeeCredentials | null>(null);
  const [copiedCredentials, setCopiedCredentials] = React.useState(false);

  // Branches
  const [branches, setBranches] = React.useState<Branch[]>([]);
  const [isLoadingBranches, setIsLoadingBranches] =
    React.useState(false);

  const canCreate = can('employees.employee.create');
  const canUpdate = can('employees.employee.update');
  const canRead = can('employees.employee.read');

  // Load employees to calculate next correlative code accurately
  const loadCodeReferenceEmployees = React.useCallback(async () => {
    if (!canRead) {
      setAllEmployeesForCode([]);
      return;
    }

    try {
      const params = new URLSearchParams({
        page: '1',
        pageSize: '100',
      });

      const result = await apiFetch<EmployeeListResponse>(
        `/employees?${params.toString()}`,
        {
          skipAuthRefresh: true,
        },
      );

      setAllEmployeesForCode(result?.data ?? []);
    } catch {
      // Si falla la consulta de referencia, se usa la lista ya cargada
    }
  }, [canRead]);

  // Load employees
  const loadEmployees = React.useCallback(async () => {
    if (!canRead) {
      setRows([]);
      setTotal(0);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);

    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });

      if (search.trim()) {
        params.set('search', search.trim());
      }

      if (status) {
        params.set('status', status);
      }

      const result = await apiFetch<EmployeeListResponse>(
        `/employees?${params.toString()}`,
        {
          skipAuthRefresh: true,
        },
      );

      setRows(result?.data ?? []);
      setTotal(result?.meta?.total ?? 0);
    } catch (error) {
      console.error('Error loading employees:', error);
      setRows([]);
      setTotal(0);
    } finally {
      setIsLoading(false);
    }
  }, [canRead, page, pageSize, search, status]);

  React.useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  React.useEffect(() => {
    loadCodeReferenceEmployees();
  }, [loadCodeReferenceEmployees]);

  // Load active branches
  const loadBranches = React.useCallback(async () => {
    setIsLoadingBranches(true);

    try {
      const params = new URLSearchParams({
        page: '1',
        pageSize: '100',
        isActive: 'true',
      });

      const result = await apiFetch<BranchListResponse>(
        `/branches?${params.toString()}`,
        {
          skipAuthRefresh: true,
        },
      );

      setBranches(result?.data ?? []);
    } catch (error) {
      console.error('Error loading branches:', error);
      setBranches([]);
    } finally {
      setIsLoadingBranches(false);
    }
  }, []);

  React.useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  const codeSourceList =
    allEmployeesForCode.length > 0 ? allEmployeesForCode : rows;

  // Keep generated code synchronized when creating an employee
  React.useEffect(() => {
    if (!dialogOpen || formMode !== 'create') return;

    const generated = getNextEmployeeCode(
      codeSourceList,
      formData.isSeller,
    );

    setFormData((previous) =>
      previous.code === generated
        ? previous
        : { ...previous, code: generated },
    );
  }, [dialogOpen, formMode, formData.isSeller, codeSourceList]);

  // Form helpers
  const updateField = <K extends keyof EmployeeFormData>(
    field: K,
    value: EmployeeFormData[K],
  ) => {
    setFormData((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const openCreateDialog = () => {
    const initialCode = getNextEmployeeCode(codeSourceList, false);
    setFormMode('create');
    setEditingId(null);
    setFormError('');
    setFormData({
      ...INITIAL_FORM,
      code: initialCode,
      isSeller: false,
    });
    setDialogOpen(true);
  };

  const openEditDialog = (employee: Employee) => {
    setFormMode('update');
    setEditingId(employee.id);
    setFormError('');

    setFormData({
      code: employee.code ?? '',
      firstName: employee.firstName ?? '',
      lastName: employee.lastName ?? '',
      documentNumber: employee.documentNumber ?? '',
      position: employee.position ?? '',
      department: employee.department ?? '',
      phone: employee.phone ?? '',
      email: employee.email ?? '',
      branchId: employee.branch?.id ?? employee.branchId ?? '',
      hireDate: employee.hireDate
        ? employee.hireDate.substring(0, 10)
        : '',
      status: employee.status ?? 'ACTIVE',
      notes: employee.notes ?? '',
      isSeller: isSellerEmployee(employee),
    });

    setDialogOpen(true);
  };

  const closeDialog = () => {
    if (isSaving) return;

    setDialogOpen(false);
    setEditingId(null);
    setFormMode('create');
    setFormData({ ...INITIAL_FORM });
    setFormError('');
  };

  const copyCredentials = async () => {
    if (!credentials) return;

    const text = [
      'CREDENCIALES DE ACCESO - EUMAQUIMIN',
      `Usuario: ${credentials.username}`,
      `Correo: ${credentials.email}`,
      `Contraseña temporal: ${credentials.temporaryPassword}`,
      '',
      'Por seguridad, deberá cambiar la contraseña en su primer inicio de sesión.',
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedCredentials(true);

      window.setTimeout(() => {
        setCopiedCredentials(false);
      }, 2500);
    } catch (error) {
      console.error('Error copying credentials:', error);
    }
  };

  const closeCredentialsDialog = () => {
    setCredentialsOpen(false);
    setCredentials(null);
    setCopiedCredentials(false);
  };

  // Save employee
  const handleSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();

    if (isSaving) return;

    setFormError('');

    if (formMode === 'create' && formData.isSeller && !formData.email.trim()) {
      setFormError(
        'El correo electrónico es obligatorio para crear el usuario del vendedor.',
      );
      return;
    }

    setIsSaving(true);

    const resolvedCode =
      formMode === 'create'
        ? formData.code.trim() ||
          getNextEmployeeCode(codeSourceList, formData.isSeller)
        : formData.code.trim();

    const payload = {
      ...(formMode === 'create'
        ? {
            code: resolvedCode,
          }
        : {}),

      firstName: formData.firstName.trim(),
      lastName: formData.lastName.trim(),
      documentType: 'CI',
      documentNumber: formData.documentNumber.trim(),
      position: formData.position.trim(),
      department: formData.department.trim() || null,
      phone: formData.phone.trim() || null,
      email: formData.email.trim().toLowerCase() || null,
      branchId: formData.branchId || null,
      userId: null,

      hireDate: formData.hireDate
        ? new Date(`${formData.hireDate}T00:00:00`)
        : null,

      status: formData.status,
      notes: formData.notes.trim() || null,

      // Solo se utiliza durante la creación.
      ...(formMode === 'create'
        ? { isSeller: formData.isSeller }
        : {}),
    };

    try {
      if (formMode === 'create') {
        const result = await apiFetch<EmployeeCreateResponse>(
          '/employees',
          {
            method: 'POST',
            body: payload,
            skipAuthRefresh: true,
          },
        );

        if (result?.credentials) {
          setCredentials(result.credentials);
          setCredentialsOpen(true);
        }
      } else {
        if (!editingId) {
          throw new Error(
            'No se encontró el identificador del empleado.',
          );
        }

        await apiFetch(`/employees/${editingId}`, {
          method: 'PATCH',
          body: payload,
          skipAuthRefresh: true,
        });
      }

      setDialogOpen(false);
      setEditingId(null);
      setFormMode('create');
      setFormData({ ...INITIAL_FORM });
      setFormError('');

      await loadCodeReferenceEmployees();
      await loadEmployees();
      router.refresh();
    } catch (error) {
      console.error(
        formMode === 'create'
          ? 'Error creating employee:'
          : 'Error updating employee:',
        error,
      );

      setFormError(
        error instanceof Error
          ? error.message
          : 'No se pudo guardar el empleado. Verifique los datos e intente nuevamente.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const totalPages = Math.max(
    1,
    Math.ceil(total / pageSize),
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground">
            Gestión de Empleados
          </h1>

          <p className="mt-1 text-sm text-muted-foreground">
            Administra los empleados registrados en la empresa.
          </p>
        </div>

        {(canRead || canCreate) && (
          <div className="flex flex-wrap items-center gap-2">
            {canRead && (
              <ExportExcelButton
                path="/employees/export"
                params={{
                  search: search.trim() || undefined,
                  status: status || undefined,
                }}
                fallbackFilename="empleados.xlsx"
              />
            )}

            {canCreate && (
              <Button onClick={openCreateDialog}>
                <PlusIcon className="me-2 size-4" aria-hidden />
                Nuevo empleado
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className={labelClass}>
            Buscar empleado
          </label>

          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Buscar por código, nombre o documento..."
            className={inputClass}
          />
        </div>

        <div className="w-full sm:w-48">
          <label className={labelClass}>
            Estado
          </label>

          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            className={inputClass}
          >
            <option value="">Todos</option>
            <option value="ACTIVE">Activo</option>
            <option value="INACTIVE">Inactivo</option>
          </select>
        </div>

        <Button
          variant="outline"
          onClick={() => {
            setSearch('');
            setStatus('');
            setPage(1);
          }}
        >
          Limpiar filtros
        </Button>
      </div>

      {/* Employees table */}
      <div className="w-full overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Nombres</TableHead>
              <TableHead>Apellidos</TableHead>
              <TableHead>C.I.</TableHead>
              <TableHead>Cargo</TableHead>
              <TableHead>Departamento</TableHead>
              <TableHead>Teléfono</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Sucursal</TableHead>
              <TableHead>Estado</TableHead>

              {canUpdate && (
                <TableHead>Acciones</TableHead>
              )}
            </TableRow>
          </TableHeader>

          <TableBody>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, index) => (
                <TableRow key={`skeleton-${index}`}>
                  {Array.from({
                    length: canUpdate ? 11 : 10,
                  }).map((__, cellIndex) => (
                    <TableCell key={cellIndex}>
                      <Skeleton className="h-5 w-20" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={canUpdate ? 11 : 10}
                  className="h-24 text-center text-muted-foreground"
                >
                  No se encontraron empleados.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium">
                    {row.code}
                  </TableCell>

                  <TableCell>{row.firstName}</TableCell>
                  <TableCell>{row.lastName}</TableCell>
                  <TableCell>{row.documentNumber || '-'}</TableCell>
                  <TableCell>{row.position || '-'}</TableCell>
                  <TableCell>{row.department || '-'}</TableCell>
                  <TableCell>{row.phone || '-'}</TableCell>
                  <TableCell>{row.email || '-'}</TableCell>

                  <TableCell>
                    {row.branch
                      ? `${row.branch.code} - ${row.branch.name}`
                      : '-'}
                  </TableCell>

                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <span
                        className={cn(
                          'inline-flex w-fit rounded px-2 py-1 text-xs font-medium',
                          row.status === 'ACTIVE'
                            ? 'bg-green-100 text-green-800'
                            : 'bg-red-100 text-red-800',
                        )}
                      >
                        {row.status === 'ACTIVE'
                          ? 'Activo'
                          : 'Inactivo'}
                      </span>

                      {row.seller && (
                        <span className="inline-flex w-fit rounded bg-blue-100 px-2 py-1 text-xs font-medium text-blue-800">
                          Vendedor
                        </span>
                      )}
                    </div>
                  </TableCell>

                  {canUpdate && (
                    <TableCell>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => openEditDialog(row)}
                        title="Editar empleado"
                        aria-label={`Editar empleado ${row.firstName} ${row.lastName}`}
                      >
                        <EditIcon className="size-4" aria-hidden />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      {canRead && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>Mostrar</span>

            <select
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setPage(1);
              }}
              className="rounded border border-border bg-background px-2 py-1"
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>

            <span>registros</span>
          </div>

          <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground sm:justify-end">
            <span>
              Mostrando{' '}
              {total === 0 ? 0 : (page - 1) * pageSize + 1}
              {' - '}
              {Math.min(page * pageSize, total)}
              {' de '}
              {total}
            </span>

            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || isLoading}
              onClick={() =>
                setPage((current) => Math.max(1, current - 1))
              }
            >
              Anterior
            </Button>

            <span>
              Página {page} de {totalPages}
            </span>

            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || isLoading}
              onClick={() => setPage((current) => current + 1)}
            >
              Siguiente
            </Button>
          </div>
        </div>
      )}

      {/* Create / Edit dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogTitle>
            {formMode === 'create'
              ? 'Crear empleado'
              : 'Editar empleado'}
          </DialogTitle>

          <DialogDescription>
            {formMode === 'create'
              ? 'Complete los datos para registrar un nuevo empleado.'
              : 'Actualice la información del empleado seleccionado.'}
          </DialogDescription>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Código */}
              <div>
                <label className={labelClass}>
                  Código <span className="text-red-500">*</span>
                </label>

                <input
                  type="text"
                  value={formData.code}
                  readOnly
                  disabled={isSaving || formMode === 'update'}
                  required
                  className={inputClass}
                  placeholder={formData.isSeller ? 'VEN-001' : 'USU-001'}
                />

                {formMode === 'create' && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Generado automáticamente ({formData.isSeller ? 'VEN-### para vendedor' : 'USU-### para usuario'}).
                  </p>
                )}
              </div>

              {/* Primer nombre */}
              <div>
                <label className={labelClass}>
                  Primer nombre <span className="text-red-500">*</span>
                </label>

                <input
                  type="text"
                  value={formData.firstName}
                  onChange={(event) =>
                    updateField('firstName', event.target.value)
                  }
                  disabled={isSaving}
                  required
                  className={inputClass}
                  placeholder="Ej.: Juan"
                />
              </div>

              {/* Apellidos */}
              <div>
                <label className={labelClass}>
                  Apellidos <span className="text-red-500">*</span>
                </label>

                <input
                  type="text"
                  value={formData.lastName}
                  onChange={(event) =>
                    updateField('lastName', event.target.value)
                  }
                  disabled={isSaving}
                  required
                  className={inputClass}
                  placeholder="Ej.: Pérez García"
                />
              </div>

              {/* Cédula */}
              <div>
                <label className={labelClass}>
                  Número de Cédula de Identidad{' '}
                  <span className="text-red-500">*</span>
                </label>

                <input
                  type="text"
                  inputMode="numeric"
                  value={formData.documentNumber}
                  onChange={(event) =>
                    updateField('documentNumber', event.target.value)
                  }
                  disabled={isSaving}
                  required
                  className={inputClass}
                  placeholder="Ej.: 1234567"
                />

                <p className="mt-1 text-xs text-muted-foreground">
                  Cédula de Identidad de Bolivia.
                </p>
              </div>

              {/* Cargo */}
              <div>
                <label className={labelClass}>
                  Cargo <span className="text-red-500">*</span>
                </label>

                <input
                  type="text"
                  value={formData.position}
                  onChange={(event) => {
                    const nextPosition = event.target.value;
                    const normalized = nextPosition.trim().toLowerCase();
                    setFormData((previous) => ({
                      ...previous,
                      position: nextPosition,
                      isSeller:
                        formMode === 'create' && normalized === 'vendedor'
                          ? true
                          : previous.isSeller,
                    }));
                  }}
                  disabled={isSaving}
                  required
                  className={inputClass}
                  placeholder="Ej.: Vendedor"
                />
              </div>

              {/* Departamento */}
              <div>
                <label className={labelClass}>Departamento</label>

                <input
                  type="text"
                  value={formData.department}
                  onChange={(event) =>
                    updateField('department', event.target.value)
                  }
                  disabled={isSaving}
                  className={inputClass}
                  placeholder="Ej.: Ventas"
                />
              </div>

              {/* Teléfono */}
              <div>
                <label className={labelClass}>Teléfono</label>

                <input
                  type="tel"
                  value={formData.phone}
                  onChange={(event) =>
                    updateField('phone', event.target.value)
                  }
                  disabled={isSaving}
                  className={inputClass}
                  placeholder="Ej.: 70000000"
                />
              </div>

              {/* Email */}
              <div>
                <label className={labelClass}>
                  Correo electrónico
                  {formMode === 'create' && formData.isSeller && (
                    <span className="text-red-500"> *</span>
                  )}
                </label>

                <input
                  type="email"
                  value={formData.email}
                  onChange={(event) =>
                    updateField('email', event.target.value)
                  }
                  disabled={isSaving}
                  required={formMode === 'create' && formData.isSeller}
                  className={inputClass}
                  placeholder="empleado@empresa.com"
                />

                {formMode === 'create' && formData.isSeller && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Se utilizará para crear la cuenta de acceso del vendedor.
                  </p>
                )}
              </div>

              {/* Sucursal */}
              <div>
                <label className={labelClass}>Sucursal</label>

                <select
                  value={formData.branchId}
                  onChange={(event) =>
                    updateField('branchId', event.target.value)
                  }
                  disabled={isSaving || isLoadingBranches}
                  className={inputClass}
                >
                  <option value="">
                    {isLoadingBranches
                      ? 'Cargando sucursales...'
                      : 'Sin sucursal'}
                  </option>

                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.code} - {branch.name}
                    </option>
                  ))}
                </select>

                <p className="mt-1 text-xs text-muted-foreground">
                  Seleccione la sucursal a la que pertenece el empleado.
                </p>
              </div>

              {/* Fecha contratación */}
              <div>
                <label className={labelClass}>
                  Fecha de contratación
                </label>

                <input
                  type="date"
                  value={formData.hireDate}
                  onChange={(event) =>
                    updateField('hireDate', event.target.value)
                  }
                  disabled={isSaving}
                  className={inputClass}
                />
              </div>

              {/* Estado */}
              <div>
                <label className={labelClass}>Estado</label>

                <select
                  value={formData.status}
                  onChange={(event) =>
                    updateField('status', event.target.value)
                  }
                  disabled={isSaving}
                  className={inputClass}
                >
                  <option value="ACTIVE">Activo</option>
                  <option value="INACTIVE">Inactivo</option>
                </select>
              </div>

              {/* Es vendedor */}
              {formMode === 'create' && (
                <div className="sm:col-span-2">
                  <div className="rounded-lg border border-border p-4">
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={formData.isSeller}
                        onChange={(event) => {
                          const checked = event.target.checked;

                          setFormData((previous) => ({
                            ...previous,
                            isSeller: checked,
                          }));
                        }}
                        disabled={isSaving}
                        className="mt-1 size-4 rounded border-border accent-primary"
                      />

                      <span className="space-y-1">
                        <span className="block text-sm font-semibold text-foreground">
                          Este empleado también será vendedor
                        </span>

                        <span className="block text-xs text-muted-foreground">
                          Se creará automáticamente su cuenta de usuario,
                          perfil de vendedor y código VEN-XXXX.
                        </span>
                      </span>
                    </label>

                    {formData.isSeller && (
                      <div className="mt-3 rounded-md bg-blue-50 p-3 text-sm text-blue-900">
                        <strong>Creación automática de acceso</strong>
                        <p className="mt-1">
                          El sistema generará un usuario y una contraseña
                          temporal. Las credenciales se mostrarán una sola
                          vez después del registro.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Notas */}
              <div className="sm:col-span-2">
                <label className={labelClass}>Notas</label>

                <textarea
                  value={formData.notes}
                  onChange={(event) =>
                    updateField('notes', event.target.value)
                  }
                  disabled={isSaving}
                  rows={3}
                  className={inputClass}
                  placeholder="Observaciones adicionales"
                />
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              >
                {formError}
              </div>
            )}

            <DialogFooter>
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
                    ? 'Registrar empleado'
                    : 'Guardar cambios'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Temporary credentials dialog */}
      <Dialog
        open={credentialsOpen}
        onOpenChange={(open) => {
          if (!open) closeCredentialsDialog();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogTitle>
            Vendedor registrado correctamente
          </DialogTitle>

          <DialogDescription>
            Se creó el empleado, su cuenta de usuario y su perfil de
            vendedor. Guarda estas credenciales antes de cerrar esta
            ventana.
          </DialogDescription>

          {credentials && (
            <div className="space-y-4">
              <div className="rounded-lg border border-border p-4">
                <div className="space-y-3">
                  <div>
                    <p className="text-xs text-muted-foreground">
                      Usuario
                    </p>
                    <p className="break-all font-semibold">
                      {credentials.username}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-muted-foreground">
                      Correo electrónico
                    </p>
                    <p className="break-all font-semibold">
                      {credentials.email}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-muted-foreground">
                      Contraseña temporal
                    </p>
                    <p className="break-all rounded bg-muted p-2 font-mono text-sm font-semibold">
                      {credentials.temporaryPassword}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Formato: NombreApellido+dd/MM/yyyy
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <strong>Importante:</strong> esta contraseña se muestra
                únicamente en este momento. El vendedor deberá cambiarla
                cuando inicie sesión por primera vez.
              </div>

              <DialogFooter className="flex-col sm:flex-col">
                <Button
                  type="button"
                  className="w-full"
                  onClick={copyCredentials}
                >
                  {copiedCredentials ? (
                    <>
                      <CheckIcon className="me-2 size-4" />
                      Credenciales copiadas
                    </>
                  ) : (
                    <>
                      <CopyIcon className="me-2 size-4" />
                      Copiar credenciales
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={closeCredentialsDialog}
                >
                  Cerrar
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}