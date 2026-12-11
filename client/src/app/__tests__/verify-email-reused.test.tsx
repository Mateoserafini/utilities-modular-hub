import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { setAccessToken } from '../../core/api/http';
import { authOk, mockApi } from '../../test/api-mock';
import { App } from '../App';

const INVALID_TOKEN = 'El link de verificación no es válido o venció. Pedí uno nuevo.';

beforeEach(() => setAccessToken(null));

describe('página /verify-email con un link ya usado', () => {
  it('con sesión y el email ya verificado, avisa que ya está verificado y ofrece ir al Hub', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/auth/verify-email': () => [
        400,
        { error: { code: 'INVALID_TOKEN', message: INVALID_TOKEN, details: [] } },
      ],
    });
    window.history.pushState({}, '', '/verify-email?token=usado');
    render(<App />);

    expect(await screen.findByRole('status')).toHaveTextContent('Tu email ya está verificado.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir al Hub' })).toHaveAttribute('href', '/');
  });
});
