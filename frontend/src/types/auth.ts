
export type ThemePreference = 'LIGHT' | 'DARK' | 'SYSTEM';

export interface UserBranch {
  id: string;
  code: string;
  name: string;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  username: string | null;
  firstName: string;
  lastName: string;
  status: string;
  mustChangePassword: boolean;
  themePreference: ThemePreference;
  roles: string[];
  permissions: string[];
  branches: UserBranch[];
  isSuperAdmin: boolean;
  hasFinancialAccess: boolean;
  lastLoginAt: string | null;
}

export interface SessionSummary {
  id: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  ipAddress: string | null;
  userAgent: string | null;
  isCurrent: boolean;
}

export interface LoginInput {
  identifier: string;
  password: string;
}

export interface ForgotPasswordResult {
  message: string;
  resetToken?: string;
}

export interface PaginatedResult<T> {
  data: T[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface AuditLogEntry {
  id: string;
  actorUserId: string | null;
  actor: { id: string; email: string; firstName: string; lastName: string } | null;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeData: unknown;
  afterData: unknown;
  ipAddress: string | null;
  userAgent: string | null;
  traceId: string | null;
  createdAt: string;
}

export interface HealthStatus {
  status: 'ok' | 'error';
  database: 'up' | 'down';
  version: string;
  uptimeSeconds: number;
  databaseLatencyMs?: number;
  timestamp: string;
  traceId?: string;
}
