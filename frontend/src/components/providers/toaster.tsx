'use client';

import { useTheme } from 'next-themes';
import { Toaster } from 'sonner';

export function AppToaster(): React.JSX.Element {
  const { resolvedTheme } = useTheme();
  return (
    <Toaster
      theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
      position="top-right"
      richColors
      closeButton
    />
  );
}
