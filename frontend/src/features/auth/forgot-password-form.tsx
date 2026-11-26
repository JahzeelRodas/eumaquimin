'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, KeyRound, Loader2, Mail, MailCheck } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/forms/form-field';
import { apiFetch, getErrorMessage } from '@/lib/api-client';
import { forgotPasswordSchema, type ForgotPasswordValues } from '@/schemas/auth';
import type { ForgotPasswordResult } from '@/types/auth';

export function ForgotPasswordForm(): React.JSX.Element {
  const [result, setResult] = React.useState<ForgotPasswordResult | null>(null);
  const [formError, setFormError] = React.useState<unknown>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  async function onSubmit(values: ForgotPasswordValues): Promise<void> {
    setFormError(null);
    try {
      const response = await apiFetch<ForgotPasswordResult>('/auth/forgot-password', {
        method: 'POST',
        body: values,
        skipAuthRefresh: true,
      });
      setResult(response);
    } catch (error) {
      setFormError(error);
    }
  }

  return (
    <div className="space-y-6">
      <Card className="border-border/80 shadow-md">
        <CardHeader>
          <div className="mb-2 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <KeyRound className="size-5" aria-hidden />
          </div>
          <CardTitle className="text-xl">Recuperar contraseña</CardTitle>
          <CardDescription>
            Ingrese su correo corporativo. Si está registrado, recibirá las instrucciones para
            restablecer su contraseña.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {result ? (
            <div className="space-y-4">
              <Alert variant="success">
                <MailCheck aria-hidden />
                <AlertTitle>Solicitud registrada</AlertTitle>
                <AlertDescription>{result.message}</AlertDescription>
              </Alert>

              {result.resetToken ? (
                <Alert variant="warning">
                  <AlertTitle>Entorno de desarrollo</AlertTitle>
                  <AlertDescription className="space-y-2">
                    <p>
                      El envío de correos aún no está configurado (DP-33). Use este enlace temporal:
                    </p>
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/reset-password?token=${encodeURIComponent(result.resetToken)}`}>
                        Abrir enlace de restablecimiento
                      </Link>
                    </Button>
                  </AlertDescription>
                </Alert>
              ) : null}

              <Button asChild variant="outline" className="w-full">
                <Link href="/login">
                  <ArrowLeft className="size-4" aria-hidden />
                  Volver al inicio de sesión
                </Link>
              </Button>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
              {formError ? (
                <Alert variant="destructive">
                  <AlertTitle>No se pudo procesar la solicitud</AlertTitle>
                  <AlertDescription>{getErrorMessage(formError)}</AlertDescription>
                </Alert>
              ) : null}

              <FormField
                id="email"
                label="Correo electrónico"
                error={errors.email?.message}
                required
              >
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                  <Input
                    id="email"
                    type="email"
                    autoComplete="username"
                    placeholder="usuario@empresa.com"
                    className="pl-9"
                    aria-invalid={Boolean(errors.email)}
                    {...register('email')}
                  />
                </div>
              </FormField>

              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Mail className="size-4" aria-hidden />
                )}
                {isSubmitting ? 'Enviando…' : 'Enviar instrucciones'}
              </Button>

              <Button asChild variant="ghost" className="w-full">
                <Link href="/login">
                  <ArrowLeft className="size-4" aria-hidden />
                  Volver al inicio de sesión
                </Link>
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
