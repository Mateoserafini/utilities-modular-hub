import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App';

function stubFetch(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
}

describe('App', () => {
  it('muestra el título', () => {
    stubFetch(200, { data: { status: 'ok', db: 'up' } });
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Utilities Hub' })).toBeInTheDocument();
  });

  it('muestra API: ok cuando health responde ok', async () => {
    stubFetch(200, { data: { status: 'ok', db: 'up' } });
    render(<App />);
    expect(await screen.findByText('API: ok')).toHaveAttribute('data-testid', 'api-status');
  });

  it('muestra API: degraded cuando health responde 503', async () => {
    stubFetch(503, { data: { status: 'degraded', db: 'down' } });
    render(<App />);
    expect(await screen.findByText('API: degraded')).toBeInTheDocument();
  });

  it('muestra API: unreachable si la respuesta no cumple el esquema', async () => {
    stubFetch(200, { foo: 1 });
    render(<App />);
    expect(await screen.findByText('API: unreachable')).toBeInTheDocument();
  });

  it('muestra API: unreachable si fetch falla', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network'); }));
    render(<App />);
    expect(await screen.findByText('API: unreachable')).toBeInTheDocument();
  });
});
