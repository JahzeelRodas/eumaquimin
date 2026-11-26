import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';

describe('componentes base', () => {
  it('renderiza el botón con su contenido', () => {
    render(<Button>Guardar cambios</Button>);
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeInTheDocument();
  });

  it('traduce estados conocidos y conserva desconocidos', () => {
    const { rerender } = render(<StatusBadge status="ACTIVE" />);
    expect(screen.getByText('Activo')).toBeInTheDocument();

    rerender(<StatusBadge status="CUSTOM_STATE" />);
    expect(screen.getByText('CUSTOM_STATE')).toBeInTheDocument();
  });
});
