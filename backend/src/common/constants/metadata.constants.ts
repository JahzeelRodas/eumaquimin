export const METADATA_KEYS = {
  isPublic: 'euma:isPublic',
  skipCsrf: 'euma:skipCsrf',
  permissions: 'euma:permissions',
  idempotent: 'euma:idempotent',
  branchScope: 'euma:branchScope',
  requireDifferentUser: 'euma:requireDifferentUser',
} as const;

export const AUDIT_ACTIONS = {
  userLoggedIn: 'auth.login.succeeded',
  loginFailed: 'auth.login.failed',
  userLoggedOut: 'auth.logout',
  allSessionsRevoked: 'auth.sessions.revoked_all',
  sessionRevoked: 'auth.session.revoked',
  refreshReuseDetected: 'auth.refresh.reuse_detected',
  passwordResetRequested: 'auth.password_reset.requested',
  passwordResetCompleted: 'auth.password_reset.completed',
  passwordChanged: 'auth.password.changed',
  themeChanged: 'auth.theme.changed',
  idempotencyKeyReused: 'security.idempotency.key_reused',
  idempotencyKeyConflict: 'security.idempotency.in_progress',
} as const;

export const ENTITY_TYPES = {
  user: 'user',
  session: 'session',
  idempotencyKey: 'idempotency_key',
} as const;
