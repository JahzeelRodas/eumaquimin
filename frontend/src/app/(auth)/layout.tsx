import { CheckCircle2, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
import type * as React from 'react';

const HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: 'Seguridad primero',
    description: 'Autenticación con cookies httpOnly, CSRF y auditoría append-only.',
  },
  {
    icon: TrendingUp,
    title: 'Base escalable',
    description: 'Arquitectura modular preparada para inventario, compras y ventas.',
  },
  {
    icon: Sparkles,
    title: 'Experiencia clara',
    description: 'Interfaz consistente, temas claro/oscuro y estados de carga definidos.',
  },
];

export default function AuthLayout({
  children,
}: Readonly<{ children: React.ReactNode }>): React.JSX.Element {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-primary p-10 text-primary-foreground lg:flex lg:flex-col lg:justify-between">
        <div className="surface-grid absolute inset-0 opacity-30" aria-hidden />
        <div className="relative">
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-xl bg-accent text-lg font-black text-accent-foreground shadow-md">
              E
            </span>
            <div>
              <p className="text-sm font-bold tracking-[0.16em]">EUMAQUIMIN</p>
              <p className="text-[11px] uppercase tracking-[0.22em] text-primary-foreground/70">
                ERP empresarial
              </p>
            </div>
          </div>

          <div className="mt-16 max-w-lg">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
              Fase 1 · Fundación
            </p>
            <h1 className="mt-4 text-3xl font-bold leading-tight xl:text-4xl">
              Una base sólida para operar con orden y trazabilidad.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-primary-foreground/80">
              Acceda al panel administrativo para gestionar usuarios, sesiones, permisos y la
              auditoría del sistema.
            </p>
          </div>

          <ul className="mt-10 space-y-4">
            {HIGHLIGHTS.map((highlight) => {
              const Icon = highlight.icon;
              return (
                <li key={highlight.title} className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-foreground/10 text-accent">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{highlight.title}</p>
                    <p className="text-xs text-primary-foreground/70">{highlight.description}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="relative flex items-center gap-2 text-xs text-primary-foreground/70">
          <CheckCircle2 className="size-4 text-accent" aria-hidden />
          <span>Entorno local · Sin datos de producción</span>
        </div>
      </aside>

      <main className="flex items-center justify-center bg-background px-5 py-10 sm:px-8">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
