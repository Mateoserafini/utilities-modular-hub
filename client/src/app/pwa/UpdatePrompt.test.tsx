import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UpdatePrompt } from './UpdatePrompt';

const sw = vi.hoisted(() => ({ needRefresh: false, update: vi.fn() }));

vi.mock('./useServiceWorkerUpdate', async () => {
  const { useState } = await import('react');
  return {
    useServiceWorkerUpdate: () => {
      const [needRefresh, setNeedRefresh] = useState(sw.needRefresh);
      return { needRefresh, update: sw.update, dismiss: () => setNeedRefresh(false) };
    },
  };
});

describe('UpdatePrompt', () => {
  beforeEach(() => {
    sw.needRefresh = false;
    sw.update.mockReset();
  });

  it('no muestra nada si no hay versión nueva', () => {
    render(<UpdatePrompt />);
    expect(screen.queryByText('Hay una versión nueva')).not.toBeInTheDocument();
  });

  it('muestra el aviso cuando hay versión nueva, sin recargar solo', () => {
    sw.needRefresh = true;
    render(<UpdatePrompt />);
    expect(screen.getByRole('status')).toHaveTextContent('Hay una versión nueva');
    expect(sw.update).not.toHaveBeenCalled();
  });

  it('Recargar activa la versión nueva', async () => {
    sw.needRefresh = true;
    render(<UpdatePrompt />);
    await userEvent.click(screen.getByRole('button', { name: 'Recargar' }));
    expect(sw.update).toHaveBeenCalledTimes(1);
  });

  it('descartar oculta el aviso sin recargar', async () => {
    sw.needRefresh = true;
    render(<UpdatePrompt />);
    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(screen.queryByText('Hay una versión nueva')).not.toBeInTheDocument();
    expect(sw.update).not.toHaveBeenCalled();
  });
});
