'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/forms/form-field';
import { PasswordChecklist } from '@/features/auth/password-checklist';
import { apiFetch, getErrorMessage } from '@/lib/api-client';
import {
  createResetPasswordSchema,
  type ResetPasswordValues,
} from '@/schemas/auth';

export function ResetPasswordForm({ token }: { token: string }): React.JSX.Element {
  const router = useRouter();
  const [showPassword, setShowPassword] = React.useState(false);
  const [formError, setFormError] = React.useState<unknown>(null);
  const [completed, setCompleted] = React.useState(false);
  const schema = React.useMemo(() => createResetPasswordSchema(), []);
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordValues>({
    resolver: zodResolver(schema),
    defaultValues: { token, newPassword: '', confirmPassword: '' },
  });

  const newPassword = watch('newPassword') ?? '';

  async function onSubmit(values: ResetPasswordValues): Promise<void> {
    setFormError(null);
    try {
      await apiFetch('/auth/reset-password', {
        method: 'POST',
        body: { token: values.token, newPassword: values.newPassword },
        skipAuthRefresh: true,
      });
      setCompleted(true);
    } catch (error) {
      setFormError(error);
    }
  }

  if (!token) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Enlace no válido</CardTitle>
          <CardDescription>
            El enlace de recuperación no incluye un token. Solicite uno nuevo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild className="w-full">
            <Link href="/forgot-password">Solicitar un nuevo enlace</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border/80 shadow-md">
      <CardHeader>
        <div className="mb-2 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <KeyRound className="size-5" aria-hidden />
        </div>
        <CardTitle className="text-xl">Nueva contraseña</CardTitle>
        <CardDescription>
          Defina una contraseña robusta. Al guardarla se cerrarán todas sus sesiones activas.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {completed ? (
          <div className="space-y-4">
            <Alert variant="success">
              <CheckCircle2 aria-hidden />
              <AlertTitle>Contraseña restablecida</AlertTitle>
              <AlertDescription>
                Ya puede iniciar sesión con su nueva contraseña.
              </AlertDescription>
            </Alert>
            <Button className="w-full" onClick={() => router.replace('/login?changed=1')}>
              Ir al inicio de sesión
            </Button>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            {formError ? (
              <Alert variant="destructive">
                <AlertTitle>No se pudo restablecer la contraseña</AlertTitle>
                <AlertDescription>{getErrorMessage(formError)}</AlertDescription>
              </Alert>
            ) : null}

            <FormField
              id="newPassword"
              label="Nueva contraseña"
              error={errors.newPassword?.message}
              required
            >
              <div className="relative">
                <Input
                  id="newPassword"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  className="pr-10"
                  aria-invalid={Boolean(errors.newPassword)}
                  {...register('newPassword')}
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

            <PasswordChecklist password={newPassword} />

            <FormField
              id="confirmPassword"
              label="Confirmar contraseña"
              error={errors.confirmPassword?.message}
              required
            >
              <Input
                id="confirmPassword"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                aria-invalid={Boolean(errors.confirmPassword)}
                {...register('confirmPassword')}
              />
            </FormField>

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <KeyRound className="size-4" aria-hidden />
              )}
              {isSubmitting ? 'Guardando…' : 'Restablecer contraseña'}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
