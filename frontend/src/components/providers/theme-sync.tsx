'use client';

import { useTheme } from 'next-themes';
import * as React from 'react';
import { useAuth } from '@/components/providers/auth-provider';

/** Sincroniza la preferencia persistida en el backend con next-themes. */
export function ThemeSync(): null {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const applied = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!user) return;
    const preference = user.themePreference.toLowerCase();
    if (applied.current === preference) return;
    applied.current = preference;
    if (theme !== preference) setTheme(preference);
  }, [user, theme, setTheme]);

  return null;
}
