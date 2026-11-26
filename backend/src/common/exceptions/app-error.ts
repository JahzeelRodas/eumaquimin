export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number = 400,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'La solicitud contiene datos inválidos.', details?: unknown) {
    super('VALIDATION_ERROR', message, 400, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(code = 'AUTH_UNAUTHORIZED', message = 'Credenciales o sesión no válidas.') {
    super(code, message, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(code = 'AUTH_FORBIDDEN', message = 'No tiene permiso para realizar esta acción.', details?: unknown) {
    super(code, message, 403, details);
  }
}

export class NotFoundError extends AppError {
  constructor(code = 'NOT_FOUND', message = 'El recurso solicitado no existe.') {
    super(code, message, 404);
  }
}

export class ConflictError extends AppError {
  constructor(code = 'CONFLICT', message = 'La operación entra en conflicto con el estado actual.', details?: unknown) {
    super(code, message, 409, details);
  }
}

export class BusinessRuleError extends AppError {
  constructor(code: string, message: string, details?: unknown) {
    super(code, message, 422, details);
  }
}

export class AccountLockedError extends AppError {
  constructor(message = 'La cuenta está bloqueada temporalmente. Intente más tarde.') {
    super('AUTH_ACCOUNT_LOCKED', message, 423);
  }
}
