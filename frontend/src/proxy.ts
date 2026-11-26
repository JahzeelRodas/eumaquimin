import { NextResponse, type NextRequest } from 'next/server';

/**
 * Protección temprana de rutas. La autoridad real es el backend: esta comprobación
 * solo evita renderizar el panel cuando no existe ninguna cookie de sesión.
 */
export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  const hasSession =
    request.cookies.has('euma_access') || request.cookies.has('euma_refresh');

  if (pathname.startsWith('/dashboard') && !hasSession) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*'],
};
