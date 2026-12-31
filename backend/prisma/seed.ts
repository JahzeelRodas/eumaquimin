/* Seed idempotente de roles, permisos y superadministrador (F1-05). */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

try {
  process.loadEnvFile('.env');
} catch {
  // .env es opcional si las variables ya están en el entorno.
}

const prisma = new PrismaClient();

interface PermissionDefinition {
  module: string;
  resource: string;
  actions: string[];
}

const ACTION_LABELS: Record<string, string> = {
  create: 'crear',
  read: 'consultar',
  write: 'registrar',
  update: 'editar',
  delete: 'eliminar',
  approve: 'aprobar',
  reject: 'rechazar',
  cancel: 'anular',
  export: 'exportar',
  print: 'imprimir',
  pay: 'cobrar',
  authorize: 'autorizar',
  view_financial: 'ver información financiera',
  force_approve: 'forzar aprobación',
};

const DEFINITIONS: PermissionDefinition[] = [
  { module: 'audit', resource: 'log', actions: ['read', 'export'] },
  { module: 'security', resource: 'financial', actions: ['view_financial'] },
  { module: 'security', resource: 'approval', actions: ['force_approve'] },
  { module: 'users', resource: 'user', actions: ['read', 'create', 'update', 'delete', 'authorize'] },
  { module: 'roles', resource: 'role', actions: ['read', 'create', 'update', 'authorize'] },
  { module: 'roles', resource: 'permission', actions: ['read'] },
  { module: 'branches', resource: 'branch', actions: ['read', 'create', 'update', 'delete'] },
  { module: 'warehouses', resource: 'warehouse', actions: ['read', 'create', 'update', 'delete'] },
  { module: 'partners', resource: 'partner', actions: ['read', 'create', 'update', 'delete'] },
  { module: 'capital', resource: 'movement', actions: ['read', 'create', 'approve', 'cancel', 'view_financial'] },
  { module: 'capital', resource: 'type', actions: ['read', 'create', 'update'] },
  { module: 'employees', resource: 'employee', actions: ['read', 'create', 'update', 'delete'] },
  { module: 'sellers', resource: 'seller', actions: ['read', 'create', 'update', 'delete'] },
  { module: 'sellers', resource: 'attendance', actions: ['read', 'write'] },
  { module: 'sellers', resource: 'payouts', actions: ['read', 'create'] },
  { module: 'customers', resource: 'customer', actions: ['read', 'create', 'update', 'delete'] },
  { module: 'suppliers', resource: 'supplier', actions: ['read', 'create', 'update', 'delete'] },
  { module: 'products', resource: 'product', actions: ['read', 'create', 'update', 'delete', 'authorize', 'view_financial', 'print'] },
  { module: 'products', resource: 'category', actions: ['read', 'create', 'update', 'delete'] },
  { module: 'products', resource: 'brand', actions: ['read', 'create', 'update', 'delete'] },
  { module: 'products', resource: 'uom', actions: ['read', 'create', 'update'] },
  { module: 'products', resource: 'variant', actions: ['read', 'create', 'update'] },
  { module: 'products', resource: 'unit', actions: ['read', 'create', 'update'] },
  { module: 'products', resource: 'barcode', actions: ['read', 'create', 'update', 'delete', 'print'] },
  { module: 'inventory', resource: 'stock', actions: ['read', 'export', 'authorize'] },
  { module: 'inventory', resource: 'kardex', actions: ['read', 'export'] },
  { module: 'inventory', resource: 'reservation', actions: ['read', 'create', 'update', 'cancel'] },
  { module: 'inventory', resource: 'transfer', actions: ['read', 'create', 'update', 'approve', 'authorize', 'cancel'] },
  { module: 'inventory', resource: 'adjustment', actions: ['read', 'create', 'approve', 'cancel'] },
  { module: 'inventory', resource: 'count', actions: ['read', 'create', 'update', 'approve'] },
  { module: 'purchases', resource: 'request', actions: ['read', 'create', 'update', 'approve', 'reject'] },
  { module: 'purchases', resource: 'order', actions: ['read', 'create', 'update', 'approve', 'cancel', 'print'] },
  { module: 'purchases', resource: 'receipt', actions: ['read', 'create', 'update', 'approve', 'cancel'] },
  { module: 'purchases', resource: 'return', actions: ['read', 'create', 'approve'] },
  { module: 'sales', resource: 'quotation', actions: ['read', 'create', 'update', 'delete', 'approve', 'reject', 'cancel', 'print'] },
  { module: 'sales', resource: 'sale', actions: ['read', 'create', 'update', 'delete', 'approve', 'cancel', 'pay', 'authorize', 'print', 'view_financial'] },
  { module: 'sales', resource: 'delivery', actions: ['read', 'create', 'update', 'approve', 'cancel'] },
  { module: 'sales', resource: 'payment', actions: ['read', 'create', 'update', 'approve', 'cancel', 'view_financial'] },
  { module: 'sales', resource: 'return', actions: ['read', 'create', 'approve', 'authorize'] },
  { module: 'commissions', resource: 'rule', actions: ['read', 'create', 'update', 'authorize'] },
  { module: 'commissions', resource: 'commission', actions: ['read', 'approve', 'reject', 'authorize', 'view_financial'] },
  { module: 'commissions', resource: 'settlement', actions: ['read', 'create', 'approve', 'authorize', 'cancel', 'view_financial'] },
  { module: 'manufacturing', resource: 'bom', actions: ['read', 'create', 'update'] },
  { module: 'manufacturing', resource: 'order', actions: ['read', 'create', 'update', 'approve', 'authorize', 'cancel'] },
  { module: 'documents', resource: 'template', actions: ['read', 'create', 'update'] },
  { module: 'documents', resource: 'document', actions: ['read', 'create', 'print', 'view_financial'] },
  { module: 'files', resource: 'file', actions: ['read', 'create', 'delete'] },
  { module: 'reports', resource: 'sales', actions: ['read', 'export'] },
  { module: 'reports', resource: 'inventory', actions: ['read', 'export'] },
  { module: 'reports', resource: 'purchases', actions: ['read', 'export'] },
  { module: 'reports', resource: 'sellers', actions: ['read', 'export'] },
  { module: 'reports', resource: 'commissions', actions: ['read', 'export'] },
  { module: 'reports', resource: 'partners', actions: ['read', 'export', 'view_financial'] },
  { module: 'dashboard', resource: 'summary', actions: ['read'] },
  { module: 'dashboard', resource: 'sales', actions: ['read'] },
  { module: 'dashboard', resource: 'inventory', actions: ['read'] },
  { module: 'configuration', resource: 'setting', actions: ['read', 'update'] },
  { module: 'configuration', resource: 'company', actions: ['read', 'update'] },
];

const PERMISSIONS = DEFINITIONS.flatMap((definition) =>
  definition.actions.map((action) => ({
    code: `${definition.module}.${definition.resource}.${action}`,
    module: definition.module,
    action,
    name: `${definition.module}.${definition.resource}: ${ACTION_LABELS[action] ?? action}`,
  })),
);

const ALL_CODES = PERMISSIONS.map((permission) => permission.code);
const READ_CODES = ALL_CODES.filter((code) => code.endsWith('.read'));
const EXPORT_CODES = ALL_CODES.filter((code) => code.endsWith('.export'));

function codesMatching(...suffixes: string[]): string[] {
  return ALL_CODES.filter((code) => suffixes.some((suffix) => code.endsWith(suffix)));
}

function codesStartingWith(...prefixes: string[]): string[] {
  return ALL_CODES.filter((code) => prefixes.some((prefix) => code.startsWith(prefix)));
}

const ROLE_DEFINITIONS: Array<{
  code: string;
  name: string;
  description: string;
  permissions: string[];
}> = [
  {
    code: 'SUPER_ADMIN',
    name: 'Superadministrador',
    description: 'Acceso total al sistema. No puede eliminarse a sí mismo.',
    permissions: ALL_CODES,
  },
  {
    code: 'ADMIN',
    name: 'Administrador',
    description: 'Administración funcional y de seguridad.',
    permissions: ALL_CODES,
  },
  {
    code: 'GERENTE',
    name: 'Gerente',
    description: 'Visión y aprobación gerencial.',
    permissions: Array.from(
      new Set([
        ...READ_CODES,
        ...EXPORT_CODES,
        ...codesMatching('.approve', '.reject', '.authorize', '.cancel', '.view_financial'),
        // Asistencia (manual y por QR) y liquidación de sueldo a vendedores.
        'sellers.attendance.write',
        'sellers.payouts.create',
      ]),
    ),
  },
  {
    code: 'RESP_SUCURSAL',
    name: 'Responsable de sucursal',
    description: 'Operación de su sucursal.',
    permissions: Array.from(
      new Set([
        ...READ_CODES,
        ...codesMatching('.create', '.update', '.approve', '.print', '.write'),
      ]),
    ),
  },
  {
    code: 'RESP_ALMACEN',
    name: 'Responsable de almacén',
    description: 'Operación de inventario de su almacén.',
    permissions: Array.from(
      new Set([
        ...codesStartingWith('inventory.'),
        'products.product.read',
        'products.variant.read',
        'products.unit.read',
        'products.barcode.read',
        'products.uom.read',
        'products.category.read',
        'products.brand.read',
        'warehouses.warehouse.read',
        'warehouses.warehouse.update',
        'branches.branch.read',
        'audit.log.read',
        'inventory.stock.read',
        'inventory.stock.export',
        'inventory.kardex.read',
        'inventory.kardex.export',
      ]),
    ),
  },
  {
    code: 'VENDEDOR',
    name: 'Vendedor',
    description: 'Ventas y cotizaciones propias.',
    permissions: [
      'sales.sale.read',
      'sales.sale.create',
      'sales.sale.update',
      'sales.sale.pay',
      'sales.sale.print',
      'sales.quotation.read',
      'sales.quotation.create',
      'sales.quotation.update',
      'sales.quotation.print',
      'sales.delivery.read',
      'sales.payment.read',
      'customers.customer.read',
      'customers.customer.create',
      'customers.customer.update',
      'products.product.read',
      'products.variant.read',
      'products.unit.read',
      'products.barcode.read',
      'products.uom.read',
      'products.category.read',
      'products.brand.read',
      'inventory.stock.read',
      'branches.branch.read',
      'commissions.commission.read',
      'dashboard.summary.read',
      'dashboard.sales.read',
    ],
  },
  {
    code: 'COMPRAS',
    name: 'Compras',
    description: 'Compras, proveedores y recepciones.',
    permissions: Array.from(
      new Set([
        ...READ_CODES,
        ...codesStartingWith('purchases.', 'suppliers.'),
        'products.product.read',
        'products.variant.read',
        'products.unit.read',
        'inventory.stock.read',
        'inventory.kardex.read',
      ]),
    ),
  },
  {
    code: 'FINANZAS',
    name: 'Finanzas',
    description: 'Capital, pagos, comisiones y reportes financieros.',
    permissions: Array.from(
      new Set([
        ...READ_CODES,
        ...EXPORT_CODES,
        ...codesStartingWith('capital.', 'sales.payment.', 'commissions.', 'reports.partners.'),
        ...codesMatching('.view_financial'),
        'security.financial.view_financial',
      ]),
    ),
  },
  {
    code: 'CONTABILIDAD',
    name: 'Contabilidad',
    description: 'Consulta contable y financiera.',
    permissions: Array.from(
      new Set([
        ...READ_CODES,
        ...EXPORT_CODES,
        'security.financial.view_financial',
        'capital.movement.view_financial',
        'sales.sale.view_financial',
        'sales.payment.view_financial',
        'commissions.commission.view_financial',
        'commissions.settlement.view_financial',
        'reports.partners.view_financial',
      ]),
    ),
  },
  {
    code: 'AUDITOR',
    name: 'Auditor',
    description: 'Solo lectura y exportación. Sin acceso financiero implícito.',
    permissions: Array.from(new Set([...READ_CODES, ...EXPORT_CODES])),
  },
  {
    code: 'REVISOR',
    name: 'Revisor',
    description: 'Aprueba o rechaza flujos designados sin crear ni editar.',
    permissions: Array.from(
      new Set([...READ_CODES, ...codesMatching('.approve', '.reject')]),
    ),
  },
];

async function main(): Promise<void> {
  const email = process.env.SEED_SUPERADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_SUPERADMIN_PASSWORD;
  const firstName = process.env.SEED_SUPERADMIN_FIRST_NAME?.trim() || 'Super';
  const lastName = process.env.SEED_SUPERADMIN_LAST_NAME?.trim() || 'Administrador';

  if (!email || !password) {
    throw new Error(
      'Faltan SEED_SUPERADMIN_EMAIL y SEED_SUPERADMIN_PASSWORD. Use .env (nunca valores reales en el repositorio).',
    );
  }
  if (password.length < 12) {
    throw new Error('SEED_SUPERADMIN_PASSWORD debe tener al menos 12 caracteres.');
  }

  for (const permission of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: permission.code },
      update: {
        name: permission.name,
        module: permission.module,
        action: permission.action,
      },
      create: {
        code: permission.code,
        name: permission.name,
        module: permission.module,
        action: permission.action,
        isSystem: true,
      },
    });
  }

  const permissionRows = await prisma.permission.findMany();
  const permissionByCode = new Map(permissionRows.map((row) => [row.code, row.id]));

  for (const roleDefinition of ROLE_DEFINITIONS) {
    const role = await prisma.role.upsert({
      where: { code: roleDefinition.code },
      update: {
        name: roleDefinition.name,
        description: roleDefinition.description,
      },
      create: {
        code: roleDefinition.code,
        name: roleDefinition.name,
        description: roleDefinition.description,
        isSystem: true,
      },
    });

    const permissionIds = roleDefinition.permissions
      .map((code) => permissionByCode.get(code))
      .filter((id): id is string => Boolean(id));

    await prisma.$transaction([
      prisma.rolePermission.deleteMany({ where: { roleId: role.id } }),
      prisma.rolePermission.createMany({
        data: permissionIds.map((permissionId) => ({
          roleId: role.id,
          permissionId,
        })),
        skipDuplicates: true,
      }),
    ]);
  }

  const superAdminRole = await prisma.role.findUniqueOrThrow({
    where: { code: 'SUPER_ADMIN' },
  });
  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing) {
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: existing.id, roleId: superAdminRole.id } },
      update: {},
      create: { userId: existing.id, roleId: superAdminRole.id },
    });
    console.log(`Superadministrador existente conservado: ${email}`);
  } else {
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        firstName,
        lastName,
        status: 'ACTIVE',
        mustChangePassword: true,
        roles: { create: { roleId: superAdminRole.id } },
      },
    });
    console.log(`Superadministrador creado: ${user.email} (debe cambiar la contraseña al ingresar)`);
  }

  console.log(
    `Seed completado: ${PERMISSIONS.length} permisos, ${ROLE_DEFINITIONS.length} roles.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error('Seed falló:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
