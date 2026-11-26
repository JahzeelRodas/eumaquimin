'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, KeyRound, Loader2, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/forms/form-field';
import { PasswordChecklist } from '@/features/auth/password-checklist';
import { apiFetch, getErrorMessage } from '@/lib/api-client';
import {
  createChangePasswordSchema,
  type ChangePasswordValues,
} from '@/schemas/auth';

export function ChangePasswordForm({ required = false }: { required?: boolean }): React.JSX.Element {
  const { user } = useAuth();
  const router = useRouter();
  const [showPasswords, setShowPasswords] = React.useState(false);
  const [formError, setFormError] = React.useState<unknown>(null);

  const schema = React.useMemo(
    () =>
      createChangePasswordSchema({
        email: user?.email,
        firstName: user?.firstName,
        lastName: user?.lastName,
      }),
    [user],
  );

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const newPassword = watch('newPassword') ?? '';

  async function onSubmit(values: ChangePasswordValues): Promise<void> {
    setFormError(null);
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: {
          currentPassword: values.currentPassword,
          newPassword: values.newPassword,
        },
      });
      toast.success('Contraseña actualizada. Inicie sesión nuevamente.');
      router.replace('/login?changed=1');
      router.refresh();
    } catch (error) {
      setFormError(error);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card>
        <CardHeader>
          <CardTitle>Cambiar contraseña</CardTitle>
          <CardDescription>
            Por seguridad, al guardar la nueva contraseña se revocarán todas sus sesiones activas.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            {required ? (
              <Alert variant="warning">
                <ShieldAlert aria-hidden />
                <AlertTitle>Debe cambiar su contraseña</AlertTitle>
                <AlertDescription>
                  Su cuenta utiliza una contraseña temporal. Defina una contraseña personal antes
                  de continuar.
                </AlertDescription>
              </Alert>
            ) : null}

            {formError ? (
              <Alert variant="destructive">
                <AlertTitle>No se pudo cambiar la contraseña</AlertTitle>
                <AlertDescription>{getErrorMessage(formError)}</AlertDescription>
              </Alert>
            ) : null}

            <FormField
              id="currentPassword"
              label="Contraseña actual"
              error={errors.currentPassword?.message}
              required
            >
              <div className="relative">
                <Input
                  id="currentPassword"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="pr-10"
                  aria-invalid={Boolean(errors.currentPassword)}
                  {...register('currentPassword')}
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((current) => !current)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-muted-foreground transition-colors hover:text-foreground"
                  aria-label={showPasswords ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
                >
                  {showPasswords ? (
                    <EyeOff className="size-4" aria-hidden />
                  ) : (
                    <Eye className="size-4" aria-hidden />
                  )}
                </button>
              </div>
            </FormField>

            <FormField
              id="newPassword"
              label="Nueva contraseña"
              error={errors.newPassword?.message}
              required
            >
              <Input
                id="newPassword"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                aria-invalid={Boolean(errors.newPassword)}
                {...register('newPassword')}
              />
            </FormField>

            <PasswordChecklist password={newPassword} />

            <FormField
              id="confirmPassword"
              label="Confirmar nueva contraseña"
              error={errors.confirmPassword?.message}
              required
            >
              <Input
                id="confirmPassword"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                aria-invalid={Boolean(errors.confirmPassword)}
                {...register('confirmPassword')}
              />
            </FormField>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <KeyRound className="size-4" aria-hidden />
                )}
                {isSubmitting ? 'Guardando…' : 'Actualizar contraseña'}
              </Button>
              <Button asChild variant="outline">
                <Link href="/dashboard/perfil">Cancelar</Link>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="h-fit">
        <CardHeader>
          <CardTitle className="text-sm">Buenas prácticas</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>Use una contraseña única que no utilice en otros servicios.</p>
          <p>No comparta su contraseña ni la almacene en lugares inseguros.</p>
          <p>Si sospecha un acceso no autorizado, cierre todas las sesiones y avise al administrador.</p>
        </CardContent>
      </Card>
    </div>
  );
}
