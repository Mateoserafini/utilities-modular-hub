import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { mockApi } from '../../../test/api-mock';
import { ReminderForm } from '../ReminderForm';

function renderForm() {
  mockApi({});
  const onSubmit = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ReminderForm
        title="Nuevo recordatorio"
        submitLabel="Agregar"
        pending={false}
        error={null}
        onSubmit={onSubmit}
      />
    </QueryClientProvider>,
  );
  return { onSubmit, user: userEvent.setup() };
}

const date = () => screen.getByLabelText('Fecha');
const time = () => screen.getByLabelText('Hora');
const repeat = () => screen.getByLabelText('Se repite');
const change = (element: HTMLElement, value: string) =>
  fireEvent.change(element, { target: { value } });

/** Recordatorio semanal con hora y aviso; el foco queda en la fecha. */
async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Título'), 'Regar');
  change(date(), '2026-12-09');
  change(time(), '10:00');
  await user.selectOptions(screen.getByLabelText('Aviso'), '15');
  await user.selectOptions(repeat(), 'weekly');
  await user.click(screen.getByRole('checkbox', { name: 'Lunes' }));
  await user.click(date());
}

function expectCleared() {
  expect(time()).toHaveValue('');
  expect(repeat()).toHaveValue('none');
  expect(screen.queryByLabelText('Aviso')).not.toBeInTheDocument();
  expect(screen.queryByRole('checkbox', { name: 'Lunes' })).not.toBeInTheDocument();
}

function expectKept() {
  expect(time()).toHaveValue('10:00');
  expect(screen.getByLabelText('Aviso')).toHaveValue('15');
  expect(repeat()).toHaveValue('weekly');
  expect(screen.getByRole('checkbox', { name: 'Lunes' })).toBeChecked();
}

describe('ReminderForm: vaciar la fecha (CLI-020)', () => {
  it('al salir del campo vacío limpia la hora, el aviso y la repetición', async () => {
    const { user } = renderForm();
    await fill(user);
    change(date(), '');
    expectKept();

    await user.tab();

    expectCleared();
    change(date(), '2026-12-10');
    change(time(), '11:00');
    expect(screen.getByLabelText('Aviso')).toHaveValue('0');
    await user.selectOptions(repeat(), 'weekly');
    expect(screen.getByRole('checkbox', { name: 'Lunes' })).not.toBeChecked();
  });

  it('retipear un tramo de la fecha conserva la hora, el aviso y la repetición', async () => {
    const { user, onSubmit } = renderForm();
    await fill(user);
    change(date(), '');
    change(date(), '2027-12-09');
    await user.tab();
    expectKept();
    await user.click(screen.getByRole('button', { name: 'Agregar' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        date: '2027-12-09',
        time: '10:00',
        recurrence: 'weekly',
        weekdays: [1],
        notifyBeforeMinutes: 15,
      }),
    );
  });

  it('con Enter sin salir del campo no envía hora, aviso ni repetición sin fecha', async () => {
    const { user, onSubmit } = renderForm();
    await fill(user);
    change(date(), '');
    expect(date()).toHaveFocus();

    await user.keyboard('{Enter}');

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const sent = onSubmit.mock.calls[0]![0];
    expect(sent).toMatchObject({ date: null, time: null, recurrence: 'none', weekdays: null });
    expect(sent).not.toHaveProperty('notifyBeforeMinutes');
    expectCleared();
  });

  it('una hora cargada sin haber puesto fecha no se descarta: se pide la fecha', async () => {
    const { user, onSubmit } = renderForm();
    await user.type(screen.getByLabelText('Título'), 'Regar');
    change(time(), '10:00');
    await user.click(date());
    await user.tab();
    expect(time()).toHaveValue('10:00');
    await user.click(screen.getByRole('button', { name: 'Agregar' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Para elegir una hora, elegí también la fecha.',
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
