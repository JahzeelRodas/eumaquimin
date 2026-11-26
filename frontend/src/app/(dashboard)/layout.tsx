import type * as React from 'react';
import { AppShell } from '@/components/layout/app-shell';

export default function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>): React.JSX.Element {
  return <AppShell>{children}</AppShell>;
}
