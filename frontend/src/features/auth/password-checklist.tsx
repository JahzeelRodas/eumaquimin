'use client';

import { CircleCheck, Circle } from 'lucide-react';
import { passwordCriteria } from '@/schemas/auth';
import { cn } from '@/lib/utils';

export function PasswordChecklist({ password }: { password: string }): React.JSX.Element {
  const criteria = passwordCriteria(password);
  return (
    <ul className="grid gap-1.5 text-xs sm:grid-cols-2" aria-label="Requisitos de contraseña">
      {criteria.map((criterion) => (
        <li
          key={criterion.id}
          className={cn(
            'flex items-center gap-1.5',
            criterion.met ? 'text-success' : 'text-muted-foreground',
          )}
        >
          {criterion.met ? (
            <CircleCheck className="size-3.5 shrink-0" aria-hidden />
          ) : (
            <Circle className="size-3.5 shrink-0" aria-hidden />
          )}
          {criterion.label}
        </li>
      ))}
    </ul>
  );
}
