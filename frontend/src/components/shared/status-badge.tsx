import { Badge } from '@/components/ui/badge';

const STATUS_VARIANTS: Record<string, 'success' | 'warning' | 'destructive' | 'info' | 'secondary'> = {
  ACTIVE: 'success',
  INACTIVE: 'secondary',
  PENDING: 'warning',
  BLOCKED: 'destructive',
  REVOKED: 'destructive',
  EXPIRED: 'secondary',
  OK: 'success',
  UP: 'success',
  DOWN: 'destructive',
  ERROR: 'destructive',
};

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Activo',
  INACTIVE: 'Inactivo',
  PENDING: 'Pendiente',
  BLOCKED: 'Bloqueado',
  REVOKED: 'Revocada',
  EXPIRED: 'Expirada',
  OK: 'Operativo',
  UP: 'Conectada',
  DOWN: 'Sin conexión',
  ERROR: 'Error',
};

export function StatusBadge({ status }: { status: string }): React.JSX.Element {
  const normalized = status.toUpperCase();
  return (
    <Badge variant={STATUS_VARIANTS[normalized] ?? 'outline'}>
      {STATUS_LABELS[normalized] ?? status}
    </Badge>
  );
}
