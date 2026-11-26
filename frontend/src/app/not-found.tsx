import { FileQuestion } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function NotFound(): React.JSX.Element {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="w-full max-w-md space-y-5 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-xl bg-primary text-lg font-black text-primary-foreground">
          E
        </span>
        <div className="flex justify-center text-muted-foreground">
          <FileQuestion className="size-10" aria-hidden />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Error 404</p>
          <h1 className="mt-2 text-2xl font-bold">Página no encontrada</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            La dirección solicitada no existe o fue movida. Verifique el enlace o regrese al panel.
          </p>
        </div>
        <div className="flex justify-center gap-2">
          <Button asChild>
            <Link href="/dashboard">Ir al panel</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/login">Iniciar sesión</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
