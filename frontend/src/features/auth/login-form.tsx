
'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Loader2, LockKeyhole, LogIn, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { useAuth } from '@/components/providers/auth-provider';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/forms/form-field';
import { getErrorMessage, ApiError } from '@/lib/api-client';
import { loginSchema, type LoginValues } from '@/schemas/auth';

export interface LoginFormProps {
  nextPath: string;
  notice?: string;
}

export function LoginForm({ nextPath, notice }: LoginFormProps): React.JSX.Element {
  const { login } = useAuth();
  const router = useRouter();
  const [showPassword, setShowPassword] = React.useState(false);
  const [formError, setFormError] = React.useState<unknown>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: '', password: '' },
  });

  async function onSubmit(values: LoginValues): Promise<void> {
    setFormError(null);

    try {
      await login(values);
      router.replace(nextPath);
      router.refresh();
    } catch (error) {
      setFormError(error);
    }
  }

  const traceId = formError instanceof ApiError ? formError.traceId : undefined;

  return (
    <div className="space-y-6">
      <div className="lg:hidden">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-primary text-lg font-black text-primary-foreground shadow-md">
            E
          </span>
          <div>
            <p className="text-sm font-bold tracking-[0.16em]">EUMAQUIMIN</p>
            <p className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
              ERP empresarial
            </p>
          </div>
        </div>
      </div>

      <Card className="border-border/80 shadow-md">
        <CardHeader>
          <CardTitle className="text-xl">Iniciar sesión</CardTitle>
          <CardDescription>
            Ingrese con su correo electrónico o nombre de usuario para acceder al panel administrativo.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            {notice ? (
              <Alert variant="success">
                <AlertTitle>Operación completada</AlertTitle>
                <AlertDescription>{notice}</AlertDescription>
              </Alert>
            ) : null}

            {formError ? (
              <Alert variant="destructive">
                <AlertTitle>No se pudo iniciar sesión</AlertTitle>
                <AlertDescription>
                  <p>{getErrorMessage(formError)}</p>
                  {traceId ? (
                    <p className="mt-1 font-mono text-xs text-muted-foreground">
                      traceId: {traceId}
                    </p>
                  ) : null}
                </AlertDescription>
              </Alert>
            ) : null}

            <FormField
              id="identifier"
              label="Correo electrónico o nombre de usuario"
              error={errors.identifier?.message}
              required
            >
              <div className="relative">
                <UserRound
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  id="identifier"
                  type="text"
                  autoComplete="username"
                  placeholder="usuario@empresa.com o jrodas"
                  className="pl-9"
                  aria-invalid={Boolean(errors.identifier)}
                  aria-describedby={errors.identifier ? 'identifier-error' : undefined}
                  {...register('identifier')}
                />
              </div>
            </FormField>

            <FormField
              id="password"
              label="Contraseña"
              error={errors.password?.message}
              required
            >
              <div className="relative">
                <LockKeyhole
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••••••"
                  className="pl-9 pr-10"
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'password-error' : undefined}
                  {...register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-muted-foreground transition-colors hover:text-foreground"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden />
                  ) : (
                    <Eye className="size-4" aria-hidden />
                  )}
                </button>
              </div>
            </FormField>

            <div className="flex items-center justify-between text-sm">
              <Link
                href="/forgot-password"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                ¿Olvidó su contraseña?
              </Link>
            </div>

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <LogIn className="size-4" aria-hidden />
              )}
              {isSubmitting ? 'Verificando…' : 'Ingresar'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <p className="text-center text-xs text-muted-foreground">
        Acceso restringido. Toda la actividad queda registrada en la auditoría del sistema.
      </p>
    </div>
  );
}
