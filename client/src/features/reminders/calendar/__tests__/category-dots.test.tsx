import { render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../../app/App';
import { setAccessToken } from '../../../../core/api/http';
import {
  CID,
  HEALTH_RGB,
  RID,
  TODAY,
  WORK_RGB,
  createWorld,
  mockWorld,
  reminder,
  type World,
} from '../../__tests__/category-fixtures';

let world: World;

function renderAt(path: string) {
  window.history.pushState({}, '', path);
  render(<App retry={false} />);
}

const day = (label: string) => screen.findByRole('button', { name: new RegExp(`^${label}`) });
const dots = (button: HTMLElement) => [...button.querySelectorAll<HTMLElement>('[data-dot]')];
const labelDots = (button: HTMLElement) => [
  ...button.querySelectorAll<HTMLElement>('[data-label-dot]'),
];

beforeEach(() => {
  setAccessToken(null);
  world = createWorld();
  world.reminders = [
    reminder({ id: RID(1), title: 'A con salud', date: TODAY, categoryId: CID(1) }),
    reminder({ id: RID(2), title: 'B sin categoría', date: TODAY }),
    reminder({
      id: RID(3),
      title: 'C hecho',
      date: TODAY,
      categoryId: CID(2),
      doneAt: '2026-12-09T12:00:00.000Z',
    }),
    reminder({ id: RID(4), title: 'D mañana', date: '2026-12-10', categoryId: CID(2) }),
  ];
});

describe('Puntos de categoría en el calendario (CU-21)', () => {
  it('Mes en Mobile: un punto por recordatorio con el color de su categoría; sin categoría es neutro; hecho es hueco y conserva el color', async () => {
    mockWorld(world);
    renderAt(`/reminders?vista=mes&fecha=${TODAY}`);
    const button = await day('miércoles 9 de diciembre de 2026');
    await waitFor(() => expect(dots(button)[0]?.style.backgroundColor).toBe(HEALTH_RGB));
    const [salud, neutral, hecho] = dots(button) as [HTMLElement, HTMLElement, HTMLElement];
    expect(dots(button)).toHaveLength(3);
    expect(salud.style.backgroundColor).toBe(HEALTH_RGB);
    expect(neutral.style.backgroundColor).toBe('');
    expect(neutral).toHaveClass('bg-ink-muted');
    // Hecho: hueco (sin relleno) pero con el color de su categoría.
    expect(hecho.style.backgroundColor).toBe('transparent');
    expect(hecho.style.borderColor).toBe(WORK_RGB);
  });

  it('Mes: hasta 3 puntos aunque haya más recordatorios', async () => {
    world.reminders.push(reminder({ id: RID(5), title: 'E extra', date: TODAY }));
    mockWorld(world);
    renderAt(`/reminders?vista=mes&fecha=${TODAY}`);
    const button = await day('miércoles 9 de diciembre de 2026, 4 recordatorios');
    expect(dots(button)).toHaveLength(3);
  });

  it('Mes en Desktop: un punto de color antes de cada título', async () => {
    mockWorld(world);
    renderAt(`/reminders?vista=mes&fecha=${TODAY}`);
    const button = await day('miércoles 9 de diciembre de 2026');
    await waitFor(() => expect(labelDots(button)[0]?.style.backgroundColor).toBe(HEALTH_RGB));
    const labels = [...button.querySelectorAll('[data-label]')];
    expect(labels.map((l) => l.textContent)).toEqual(['A con salud', 'B sin categoría', 'C hecho']);
    for (const label of labels) expect(label.firstElementChild).toHaveAttribute('data-label-dot');
    expect(labelDots(button)[1]).toHaveClass('bg-ink-muted');
    expect(labelDots(button)[2]?.style.borderColor).toBe(WORK_RGB);
    expect(labelDots(button)[2]?.style.backgroundColor).toBe('transparent');
  });

  it('Semana: un punto de color antes de cada título', async () => {
    mockWorld(world);
    renderAt(`/reminders?vista=semana&fecha=${TODAY}`);
    const button = await day('miércoles 9 de diciembre de 2026');
    await waitFor(() => expect(labelDots(button)[0]?.style.backgroundColor).toBe(HEALTH_RGB));
    expect(labelDots(button)).toHaveLength(3);
    const tomorrow = await day('jueves 10 de diciembre de 2026');
    expect(labelDots(tomorrow)[0]?.style.backgroundColor).toBe(WORK_RGB);
  });

  it('los puntos llevan un aro que contrasta: claro sobre el día elegido (fondo ink), de tinta en los demás', async () => {
    mockWorld(world);
    renderAt(`/reminders?vista=mes&fecha=${TODAY}`);
    const selected = await day('miércoles 9 de diciembre de 2026');
    const other = await day('jueves 10 de diciembre de 2026');
    await waitFor(() => expect(dots(other)[0]?.style.backgroundColor).toBe(WORK_RGB));
    for (const dot of [...dots(selected), ...labelDots(selected)]) {
      expect(dot).toHaveClass('ring-1', 'ring-canvas');
    }
    for (const dot of [...dots(other), ...labelDots(other)]) {
      expect(dot).toHaveClass('ring-1', 'ring-ink-muted');
      expect(dot).not.toHaveClass('ring-canvas');
    }
    // El color de la categoría no se altera para ganar contraste.
    expect(dots(selected)[0]?.style.backgroundColor).toBe(HEALTH_RGB);
  });

  it('los puntos nunca son la única señal: el nombre de la categoría está en el detalle', async () => {
    mockWorld(world);
    renderAt(`/reminders?vista=mes&fecha=${TODAY}`);
    const detail = await screen.findByRole('region', { name: 'Miércoles 9 de diciembre de 2026' });
    await waitFor(() => expect(within(detail).getByText('Salud')).toBeInTheDocument());
    expect(within(detail).getByText('Trabajo')).toBeInTheDocument();
  });

  it('si fallan las categorías, los puntos son neutros y el calendario sigue funcionando', async () => {
    world.categoriesFail = true;
    mockWorld(world);
    renderAt(`/reminders?vista=mes&fecha=${TODAY}`);
    const button = await day('miércoles 9 de diciembre de 2026');
    await waitFor(() =>
      expect(world.calls.some((c) => c.path.endsWith('/reminders/categories'))).toBe(true),
    );
    expect(dots(button)).toHaveLength(3);
    expect(dots(button)[0]).toHaveClass('bg-ink-muted');
    expect(dots(button)[0]?.style.backgroundColor).toBe('');
  });
});
