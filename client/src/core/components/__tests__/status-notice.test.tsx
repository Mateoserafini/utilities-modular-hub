import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusNotice } from '../StatusNotice';

describe('StatusNotice (IMP-040)', () => {
  it.each([
    ['saved', 'text-sm font-semibold text-positive'],
    ['hint', 'text-sm text-ink-muted'],
    ['page', 'font-semibold text-positive'],
  ] as const)('%s: role="status" con su texto y sus clases', (variant, classes) => {
    render(<StatusNotice variant={variant}>Listo.</StatusNotice>);
    const notice = screen.getByRole('status');
    expect(notice.tagName).toBe('P');
    expect(notice).toHaveTextContent('Listo.');
    expect(notice).toHaveAttribute('class', classes);
  });

  it('suma las clases propias del lugar', () => {
    render(
      <StatusNotice variant="hint" className="mb-4">
        Listo.
      </StatusNotice>,
    );
    expect(screen.getByRole('status')).toHaveAttribute('class', 'text-sm text-ink-muted mb-4');
  });
});
