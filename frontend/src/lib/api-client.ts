const API_BASE = '/api/v1';

const AUTH_ENDPOINTS_WITHOUT_REFRESH = [
  '/auth/login',
  '/auth/refresh',
  '/auth/forgot-password',
  '/auth/reset-password',
];

const AUTH_ENDPOINTS_WITHOUT_SESSION_REDIRECT = [
  ...AUTH_ENDPOINTS_WITHOUT_REFRESH,
  '/auth/logout',
  '/auth/logout-all',
];

const PUBLIC_AUTH_PATHS = ['/login', '/forgot-password', '/reset-password'];
let sessionExpiredRedirected = false;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly traceId?: string;

  constructor(input: {
    status: number;
    code: string;
    message: string;
    details?: unknown;
    traceId?: string;
  }) {
    super(input.message);
    this.name = 'ApiError';
    this.status = input.status;
    this.code = input.code;
    this.details = input.details;
    this.traceId = input.traceId;
  }
}

export interface ApiFetchOptions extends Omit<RequestInit, 'body' | 'headers'> {
  body?: unknown;
  headers?: Record<string, string>;
  idempotencyKey?: string;
  skipAuthRefresh?: boolean;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function readCookie(name: string): string | undefined {
  if (!isBrowser()) return undefined;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(';')) {
    const value = part.trim();
    if (value.startsWith(prefix)) return decodeURIComponent(value.slice(prefix.length));
  }
  return undefined;
}

function isMutation(method: string): boolean {
  return !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
}

function shouldSkipRefresh(path: string): boolean {
  return AUTH_ENDPOINTS_WITHOUT_REFRESH.some((endpoint) => path.startsWith(endpoint));
}

function shouldRedirectToLogin(path: string): boolean {
  if (!isBrowser() || sessionExpiredRedirected) return false;
  if (
    AUTH_ENDPOINTS_WITHOUT_SESSION_REDIRECT.some((endpoint) =>
      path.startsWith(endpoint),
    )
  ) {
    return false;
  }
  return !PUBLIC_AUTH_PATHS.some(
    (publicPath) =>
      window.location.pathname === publicPath ||
      window.location.pathname.startsWith(`${publicPath}/`),
  );
}

function redirectToLoginForExpiredSession(path: string): void {
  if (!shouldRedirectToLogin(path)) return;
  sessionExpiredRedirected = true;

  const current = `${window.location.pathname}${window.location.search}`;
  const params = new URLSearchParams({ expired: '1' });
  if (current.startsWith('/dashboard') && current !== '/dashboard') {
    params.set('next', current);
  }

  window.location.replace(`/login?${params.toString()}`);
}

function prepareBody(body: unknown): { body: BodyInit | undefined; contentType?: string } {
  if (body === undefined || body === null) return { body: undefined };
  if (
    body instanceof FormData ||
    body instanceof Blob ||
    body instanceof ArrayBuffer ||
    body instanceof URLSearchParams
  ) {
    return { body: body as BodyInit };
  }
  return { body: JSON.stringify(body), contentType: 'application/json' };
}

async function parseError(response: Response): Promise<ApiError> {
  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }
  return new ApiError({
    status: response.status,
    code: typeof payload.code === 'string' ? payload.code : `HTTP_${response.status}`,
    message:
      typeof payload.message === 'string'
        ? payload.message
        : 'No se pudo completar la solicitud. Intente nuevamente.',
    details: payload.details,
    traceId: typeof payload.traceId === 'string' ? payload.traceId : undefined,
  });
}

async function execute<T>(path: string, options: ApiFetchOptions): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const { body, contentType } = prepareBody(options.body);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...options.headers,
  };
  if (contentType) headers['Content-Type'] = contentType;

  if (isMutation(method)) {
    const csrfToken = readCookie('euma_csrf');
    if (csrfToken) headers['x-csrf-token'] = csrfToken;
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    method,
    body,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });

  if (!response.ok) throw await parseError(response);
  if (response.status === 204) return undefined as T;

  const text = await response.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

let refreshInFlight: Promise<boolean> | null = null;

export async function refreshAccessToken(): Promise<boolean> {
  if (!isBrowser()) return false;
  refreshInFlight ??= (async () => {
    try {
      const response = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      return response.ok;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  try {
    return await execute<T>(path, options);
  } catch (error) {
    const isUnauthorized =
      error instanceof ApiError && error.status === 401 && isBrowser();

    if (!isUnauthorized) throw error;

    // Las mutaciones suelen usar skipAuthRefresh para no repetir operaciones.
    // Si aun así la sesión ya no es válida, enviamos al login.
    if (options.skipAuthRefresh || shouldSkipRefresh(path)) {
      redirectToLoginForExpiredSession(path);
      throw error;
    }

    const refreshed = await refreshAccessToken();
    if (!refreshed) {
      redirectToLoginForExpiredSession(path);
      throw error;
    }

    try {
      return await execute<T>(path, options);
    } catch (retryError) {
      if (retryError instanceof ApiError && retryError.status === 401) {
        redirectToLoginForExpiredSession(path);
      }
      throw retryError;
    }
  }
}

export interface ApiDownloadOptions {
  fallbackFilename?: string;
  headers?: Record<string, string>;
  skipAuthRefresh?: boolean;
}

export interface ApiDownloadResult {
  blob: Blob;
  filename: string;
  contentType: string | null;
}

function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;

  const utf8Match = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^"|"$/g, ''));
    } catch {
      // Si el nombre UTF-8 está mal codificado, se intenta con el nombre ASCII.
    }
  }

  const asciiMatch = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
  return asciiMatch?.[1]?.trim() || fallback;
}

async function executeDownload(
  path: string,
  options: ApiDownloadOptions,
): Promise<ApiDownloadResult> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ...options.headers,
    },
  });

  if (!response.ok) throw await parseError(response);

  const blob = await response.blob();
  return {
    blob,
    filename: filenameFromDisposition(
      response.headers.get('content-disposition'),
      options.fallbackFilename ?? 'exportacion.xlsx',
    ),
    contentType: response.headers.get('content-type'),
  };
}

export async function apiDownload(
  path: string,
  options: ApiDownloadOptions = {},
): Promise<ApiDownloadResult> {
  try {
    return await executeDownload(path, options);
  } catch (error) {
    const isUnauthorized =
      error instanceof ApiError && error.status === 401 && isBrowser();

    if (!isUnauthorized) throw error;

    if (options.skipAuthRefresh || shouldSkipRefresh(path)) {
      redirectToLoginForExpiredSession(path);
      throw error;
    }

    const refreshed = await refreshAccessToken();
    if (!refreshed) {
      redirectToLoginForExpiredSession(path);
      throw error;
    }

    try {
      return await executeDownload(path, options);
    } catch (retryError) {
      if (retryError instanceof ApiError && retryError.status === 401) {
        redirectToLoginForExpiredSession(path);
      }
      throw retryError;
    }
  }
}

export function buildQuery(
  params: Record<string, string | number | boolean | null | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Ocurrió un error inesperado.';
}
