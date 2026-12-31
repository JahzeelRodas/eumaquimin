import {
  KeyRound,
  LayoutDashboard,
  MonitorSmartphone,
  QrCode,
  ScrollText,
  UserRound,
  Building2,
  Folder,
  Users,
  UserGroup,
  Truck,
  Settings,
  Box,
  Boxes,
  Ruler,
  ShoppingCart,
  Tags,
  Wallet,
  IdCard,
  type LucideIcon,
} from 'lucide-react';

export interface NavigationItem {
  href: string;
  label: string;
  icon: LucideIcon;
  permission?: string;
  description: string;
}

export interface NavigationGroup {
  label: string;
  items: NavigationItem[];
}

export const NAVIGATION_GROUPS: NavigationGroup[] = [
  {
    label: 'General',
    items: [
      {
        href: '/dashboard',
        label: 'Panel',
        icon: LayoutDashboard,
        description: 'Estadísticas de ventas, vendedores, clientes y productos',
      },
      {
        href: '/dashboard/auditoria',
        label: 'Auditoría',
        icon: ScrollText,
        permission: 'audit.log.read',
        description: 'Registro de actividad del sistema',
      },
    ],
  },
  {
    label: 'Empresarial',
    items: [
      {
        href: '/dashboard/branches',
        label: 'Sucursales',
        icon: Building2,
        permission: 'branches.branch.read',
        description: 'Gestión de sucursales y locales',
      },
      {
        href: '/dashboard/warehouses',
        label: 'Almacenes',
        icon: Folder,
        permission: 'warehouses.warehouse.read',
        description: 'Gestión de almacenes y ubicaciones',
      },
      {
        href: '/dashboard/employees',
        label: 'Empleados',
        icon: Users,
        permission: 'employees.employee.read',
        description: 'Gestión de personal y empleados',
      },
    ],
  },
  {
    label: 'Catálogo',
    items: [
      {
        href: '/dashboard/products',
        label: 'Productos',
        icon: Box,
        permission: 'products.product.read',
        description: 'Gestión del catálogo de productos y variantes',
      },
      {
        href: '/dashboard/categories',
        label: 'Categorías',
        icon: Folder,
        permission: 'products.category.read',
        description: 'Organización y clasificación de productos',
      },
      {
        href: '/dashboard/brands',
        label: 'Marcas',
        icon: Tags,
        permission: 'products.brand.read',
        description: 'Gestión de marcas de productos',
      },
      {
        href: '/dashboard/unit-of-measure',
        label: 'Unidades de medida',
        icon: Ruler,
        permission: 'products.uom.read',
        description: 'Gestión de unidades de medida',
      },
      {
        href: '/dashboard/inventory',
        label: 'Inventario',
        icon: Boxes,
        permission: 'inventory.stock.read',
        description: 'Existencias por almacén y ajustes de stock',
      },
    ],
  },
  {
    label: 'Ventas',
    items: [
      {
        href: '/dashboard/sales',
        label: 'Ventas',
        icon: ShoppingCart,
        permission: 'sales.sale.read',
        description: 'Registro y confirmación de ventas',
      },
      {
        href: '/dashboard/qr',
        label: 'Cuentas QR',
        icon: QrCode,
        permission: 'sales.sale.pay',
        description: 'Gestión de cuentas y códigos QR para cobros',
      },
      {
        href: '/dashboard/sellers',
        label: 'Vendedores',
        icon: UserRound,
        permission: 'sellers.seller.read',
        description: 'Gestión de perfiles de vendedores',
      },
      {
        href: '/dashboard/payouts',
        label: 'Pago a vendedores',
        icon: Wallet,
        permission: 'sellers.payouts.read',
        description: 'Sueldo fijo mensual y asistencia de vendedores',
      },
      {
        href: '/dashboard/asistencia',
        label: 'Asistencia y credenciales',
        icon: IdCard,
        permission: 'sellers.attendance.read',
        description: 'Credenciales QR, escaneo de asistencia y registro manual',
      },
    ],
  },
  {
    label: 'Clientes y Proveedores',
    items: [
      {
        href: '/dashboard/customers',
        label: 'Clientes',
        icon: UserGroup,
        permission: 'customers.customer.read',
        description: 'Gestión de clientes y contactos',
      },
      {
        href: '/dashboard/suppliers',
        label: 'Proveedores',
        icon: Truck,
        permission: 'suppliers.supplier.read',
        description: 'Gestión de proveedores y contactos',
      },
    ],
  },
  {
    label: 'Socios y Capital',
    items: [
      {
        href: '/dashboard/partners',
        label: 'Socios',
        icon: Users,
        permission: 'partners.partner.read',
        description: 'Gestión de socios y participaciones',
      },
      {
        href: '/dashboard/configuration',
        label: 'Configuración',
        icon: Settings,
        permission: 'configuration.setting.read',
        description: 'Configuración del sistema empresarial',
      },
    ],
  },
  {
    label: 'Mi cuenta',
    items: [
      {
        href: '/dashboard/perfil',
        label: 'Perfil',
        icon: UserRound,
        description: 'Datos de usuario, roles y sucursales',
      },
      {
        href: '/dashboard/perfil/sesiones',
        label: 'Sesiones',
        icon: MonitorSmartphone,
        description: 'Sesiones activas y revocación',
      },
      {
        href: '/dashboard/seguridad/contrasena',
        label: 'Contraseña',
        icon: KeyRound,
        description: 'Cambio de contraseña',
      },
    ],
  },
];

export const BREADCRUMB_LABELS: Record<string, string> = {
  dashboard: 'Panel',
  qr: 'Cuentas QR',
  auditoria: 'Auditoría',
  branches: 'Sucursales',
  warehouses: 'Almacenes',
  employees: 'Empleados',
  sellers: 'Vendedores',
  payouts: 'Pago a vendedores',
  asistencia: 'Asistencia y credenciales',
  customers: 'Clientes',
  suppliers: 'Proveedores',
  partners: 'Socios',
  configuration: 'Configuración',
  perfil: 'Perfil',
  sesiones: 'Sesiones',
  seguridad: 'Seguridad',
  contrasena: 'Contraseña',
  '403': 'Sin permiso',
  products: 'Productos',
  categories: 'Categorías',
  brands: 'Marcas',
  'unit-of-measure': 'Unidades de medida',
  inventory: 'Inventario',
  sales: 'Ventas',
};
