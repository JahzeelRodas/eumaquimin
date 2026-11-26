import type { Metadata } from 'next';
import * as React from 'react';
import { AppToaster } from '@/components/providers/toaster';
import { AuthProvider } from '@/components/providers/auth-provider';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { TooltipProvider } from '@/components/ui/tooltip';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'EUMAQUIMIN ERP',
    template: '%s · EUMAQUIMIN ERP',
  },
  description: 'Sistema de gestión empresarial EUMAQUIMIN — Fase 1: fundación del sistema.',
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>): React.JSX.Element {
  return (
    <html lang="es" suppressHydrationWarning>
      <body className="min-h-screen bg-background text-foreground antialiased">
        <ThemeProvider>
          <AuthProvider>
            <TooltipProvider delayDuration={150}>
              {children}
              <AppToaster />
            </TooltipProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
