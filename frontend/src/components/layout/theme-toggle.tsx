'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import * as React from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { getErrorMessage } from '@/lib/api-client';
import type { ThemePreference } from '@/types/auth';

const OPTIONS: Array<{ value: 'light' | 'dark' | 'system'; label: string; icon: typeof Sun }> = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Oscuro', icon: Moon },
  { value: 'system', label: 'Automático', icon: Monitor },
];

export function ThemeToggle(): React.JSX.Element {
  const { theme, setTheme } = useTheme();
  const { user, updateTheme } = useAuth();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => setMounted(true), []);

  async function choose(value: 'light' | 'dark' | 'system'): Promise<void> {
    setTheme(value);
    if (!user) return;
    const preference = value.toUpperCase() as ThemePreference;
    try {
      await updateTheme(preference);
    } catch (error) {
      toast.error('No se pudo guardar el tema', {
        description: getErrorMessage(error),
      });
      setTheme(user.themePreference.toLowerCase());
    }
  }

  const current = mounted ? (theme ?? 'system') : 'system';
  const CurrentIcon = OPTIONS.find((option) => option.value === current)?.icon ?? Monitor;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Cambiar tema">
          <CurrentIcon className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuLabel>Tema de la interfaz</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {OPTIONS.map((option) => {
          const Icon = option.icon;
          return (
            <DropdownMenuItem key={option.value} onSelect={() => void choose(option.value)}>
              <Icon className="size-4" aria-hidden />
              <span className="flex-1">{option.label}</span>
              {current === option.value ? (
                <span className="size-1.5 rounded-full bg-accent" aria-hidden />
              ) : null}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
