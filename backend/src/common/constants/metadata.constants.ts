
export const METADATA_KEYS = {
  isPublic: 'euma:isPublic',
  skipCsrf: 'euma:skipCsrf',
  permissions: 'euma:permissions',
  permissionsAny: 'euma:permissionsAny',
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
  branch: 'branch',
  capitalType: 'capital_type',
  capitalMovement: 'capital_movement',
  customer: 'customer',
  customerContact: 'customer_contact',
  employee: 'employee',
  participation: 'participation',
  partner: 'partner',
  partnerProductPurchase: 'partner_product_purchase',
  role: 'role',
  seller: 'seller',
  setting: 'setting',
  supplier: 'supplier',
  supplierContact: 'supplier_contact',
  warehouse: 'warehouse',
} as const;

export const PHASE2_AUDIT_ACTIONS = {
  branchCreated: 'branch.created',
  branchUpdated: 'branch.updated',
  branchStatusChanged: 'branch.status_changed',

  capitalTypeCreated: 'capital.type.created',
  capitalTypeUpdated: 'capital.type.updated',
  capitalMovementCreated: 'capital.movement.created',
  capitalMovementConfirmed: 'capital.movement.confirmed',
  capitalMovementCancelled: 'capital.movement.cancelled',
  capitalMovementReversed: 'capital.movement.reversed',

  customerCreated: 'customer.created',
  customerUpdated: 'customer.updated',
  customerStatusChanged: 'customer.status_changed',
  customerContactCreated: 'customer.contact.created',
  customerContactUpdated: 'customer.contact.updated',
  customerContactDeleted: 'customer.contact.deleted',

  employeeCreated: 'employee.created',
  employeeUpdated: 'employee.updated',
  employeeStatusChanged: 'employee.status_changed',

  partnerCreated: 'partner.created',
  partnerUpdated: 'partner.updated',
  partnerDeleted: 'partner.deleted',
  partnerStatusChanged: 'partner.status_changed',
  participationUpdated: 'partner.participation.updated',
  partnerProductPurchaseCreated: 'partner.product_purchase.created',
  partnerProductPurchaseUpdated: 'partner.product_purchase.updated',
  partnerProductPurchaseDeleted: 'partner.product_purchase.deleted',

  roleCreated: 'role.created',
  roleUpdated: 'role.updated',
  rolePermissionsUpdated: 'role.permissions.updated',

  sellerCreated: 'seller.created',
  sellerUpdated: 'seller.updated',
  sellerBranchesUpdated: 'seller.branches.updated',

  settingsUpdated: 'settings.updated',

  supplierCreated: 'supplier.created',
  supplierUpdated: 'supplier.updated',
  supplierStatusChanged: 'supplier.status_changed',
  supplierContactCreated: 'supplier.contact.created',
  supplierContactUpdated: 'supplier.contact.updated',
  supplierContactDeleted: 'supplier.contact.deleted',

  userCreated: 'user.created',
  userUpdated: 'user.updated',
  userStatusChanged: 'user.status_changed',
  userPasswordReset: 'user.password.reset',
  userRolesUpdated: 'user.roles.updated',
  userBranchesUpdated: 'user.branches.updated',
  userSessionsRevoked: 'user.sessions.revoked',

  warehouseCreated: 'warehouse.created',
  warehouseUpdated: 'warehouse.updated',
  warehouseStatusChanged: 'warehouse.status_changed',
} as const;
