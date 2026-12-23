import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '../../core/api/http';
import { authOk, meOk, mockApi } from '../../test/api-mock';
import { App } from '../App';

function renderAt(path: string) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

function api() {
  return mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk()],
  });
}

const rect = (left: number, top: number, width: number, height: number) =>
  DOMRect.fromRect({ x: left, y: top, width, height });

beforeEach(() => setAccessToken(null));
afterEach(() => vi.restoreAllMocks());

describe('botón flotante: no tapa contenido', () => {
  it('se aparta mientras tiene un control debajo y vuelve cuando queda libre', async () => {
    let controlTop = 600;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      if (this.getAttribute('aria-label') === 'Acción rápida') return rect(318, 590, 56, 56);
      // El interruptor de Cómo pagar hace de control de la página.
      if (this.matches('main input')) return rect(200, controlTop, 170, 48);
      return rect(0, 0, 0, 0);
    });
    api();
    renderAt('/payments');
    const fab = await screen.findByRole('button', { name: 'Acción rápida' });
    await waitFor(() => expect(fab.parentElement).toHaveAttribute('data-covering'));

    controlTop = 100;
    fireEvent.scroll(window);
    await waitFor(() => expect(fab.parentElement).not.toHaveAttribute('data-covering'));

    controlTop = 600;
    fireEvent.scroll(window);
    await waitFor(() => expect(fab.parentElement).toHaveAttribute('data-covering'));

    // Con teclado sigue disponible: al abrir el menú se muestra.
    fab.focus();
    await userEvent.setup().keyboard('{Enter}');
    expect(screen.getByRole('menu', { name: 'Acción rápida' })).toBeInTheDocument();
    expect(fab.parentElement).not.toHaveAttribute('data-covering');
  });

  it.each([
    ['/modules', 'Módulos'],
    ['/profile', 'Perfil'],
  ])('en %s (ajustes) no se muestra', async (path, title) => {
    api();
    renderAt(path);
    await screen.findByRole('heading', { name: title });
    await waitFor(() =>
      expect(document.querySelector('main [data-hide-fab]')).toBeInTheDocument(),
    );
  });
});
