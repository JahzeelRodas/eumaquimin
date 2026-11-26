import type { Metadata } from 'next';
import { ChangePasswordForm } from '@/features/auth/change-password-form';
import { PageHeader } from '@/components/shared/page-header';
import { KeyRound } from 'lucide-react';

export const metadata: Metadata = { title: 'Cambiar contraseña' };

export default async function ChangePasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.JSX.Element> {
  const params = await searchParams;
  const required = params.required === '1';
  return (
    <div className="space-y-6">
      <PageHeader
        icon={KeyRound}
        title="Seguridad de la cuenta"
        description="Actualice su contraseña y revise las recomendaciones de seguridad."
      />
      <ChangePasswordForm required={required} />
    </div>
  );
}
