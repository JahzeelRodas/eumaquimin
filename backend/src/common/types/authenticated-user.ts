export interface AuthenticatedUserBranch {
  id: string;
  code: string;
  name: string;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  status: string;
  mustChangePassword: boolean;
  themePreference: 'LIGHT' | 'DARK' | 'SYSTEM';
  sessionId: string;
  roles: string[];
  permissions: string[];
  branches: AuthenticatedUserBranch[];
  isSuperAdmin: boolean;
  hasFinancialAccess: boolean;
}

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  type: 'access';
  iat?: number;
  exp?: number;
  iss?: string;
  aud?: string;
}
