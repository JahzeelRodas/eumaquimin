import {
  KeyRound,
  LayoutDashboard,
  MonitorSmartphone,
  ScrollText,
  UserRound,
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
        description: 'Resumen de la fundación del sistema',
      },
      {
        href: '/dashboard/auditoria',
        label: 'Auditoría',
        icon: ScrollText,
        permission: 'audit.log.read',
        description: 'Registro append-only de actividad',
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
  auditoria: 'Auditoría',
  perfil: 'Perfil',
  sesiones: 'Sesiones',
  seguridad: 'Seguridad',
  contrasena: 'Contraseña',
  '403': 'Sin permiso',
};
