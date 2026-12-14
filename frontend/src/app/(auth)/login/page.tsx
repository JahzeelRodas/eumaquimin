import type { Metadata } from 'next';
import { LoginForm } from '@/features/auth/login-form';

export const metadata: Metadata = { title: 'Iniciar sesión' };

function sanitizeNext(value: string | string[] | undefined): string {
  if (typeof value !== 'string') return '/dashboard';
  if (!value.startsWith('/') || value.startsWith('//')) return '/dashboard';
  return value;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.JSX.Element> {
  const params = await searchParams;
  const nextPath = sanitizeNext(params.next);
  const notice =
    params.changed === '1'
      ? 'Su contraseña fue actualizada. Inicie sesión nuevamente.'
      : params.reset === '1'
        ? 'Contraseña restablecida correctamente. Inicie sesión con su nueva contraseña.'
        : params.expired === '1'
          ? 'Su sesión expiró. Inicie sesión nuevamente para continuar.'
          : undefined;

  return <LoginForm nextPath={nextPath} notice={notice} />;
}
