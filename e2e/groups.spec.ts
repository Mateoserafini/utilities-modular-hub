import { expect, test, type Browser, type Page } from '@playwright/test';
import { GROUP_INVITE_INVALID_MESSAGE } from '../shared/src/groups';
import { lowContrast } from './contrast';
import {
  expectNoHorizontalScroll,
  openMenuIfMobile,
  registerUnverifiedViaUi,
  registerViaUi,
  uniqueEmail,
  verifyEmailViaHook,
} from './helpers';

// Cada persona usa su propio contexto (sesión y almacenamiento propios) contra el server real.

async function newPerson(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

/** Crea el grupo desde la pantalla "Grupos" y devuelve su URL y un link de invitación. */
async function createGroupWithLink(page: Page, name: string) {
  await page.goto('/groups');
  await page.getByRole('button', { name: 'Nuevo grupo' }).click();
  const form = page.getByRole('form', { name: 'Nuevo grupo' });
  await form.getByLabel('Nombre del grupo').fill(name);
  await form.getByRole('button', { name: 'Crear grupo' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  const url = page.url();
  await page.getByRole('button', { name: 'Generar link', exact: true }).click();
  const link = await page.getByLabel('Link de invitación').inputValue();
  expect(link).toContain('/groups/join#');
  return { url, link };
}

async function joinViaLink(page: Page, link: string, groupUrl: string): Promise<void> {
  await page.goto(link);
  await page.getByRole('button', { name: 'Unirme' }).click();
  await expect(page).toHaveURL(groupUrl);
}

async function addExpense(
  page: Page,
  expense: { description: string; amount: string; currency?: 'USD'; without?: string },
): Promise<void> {
  await page.getByRole('button', { name: 'Agregar gasto' }).click();
  const form = page.getByRole('form', { name: 'Nuevo gasto' });
  await form.getByLabel('Descripción').fill(expense.description);
  if (expense.currency) await form.getByLabel('Moneda').selectOption(expense.currency);
  await form.getByLabel('Monto').fill(expense.amount);
  if (expense.without) {
    await form.getByRole('checkbox', { name: new RegExp(`^${expense.without}`) }).uncheck();
  }
  await expectNoHorizontalScroll(page);
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toBeHidden();
}

/** Toca el atajo "Registrar pago" de una deuda y guarda el pago ya completado. */
async function settle(page: Page, debt: string): Promise<void> {
  const shortcut = page.getByRole('button', { name: `Registrar pago: ${debt}` });
  await shortcut.click();
  const form = page.getByRole('form', { name: 'Registrar pago' });
  await expectNoHorizontalScroll(page);
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toBeHidden();
  await expect(shortcut).toBeHidden();
}

const transfers = (page: Page, currency: 'pesos' | 'dólares') =>
  page.getByRole('list', { name: `Quién le paga a quién en ${currency}` }).getByRole('paragraph');

const nets = (page: Page, currency: 'pesos' | 'dólares') =>
  page.getByRole('list', { name: `Saldo de cada uno en ${currency}` }).getByRole('listitem');

test('Grupos: invitar con un link a alguien sin cuenta, que verifica en otra pestaña y se une', async ({
  page,
  browser,
  isMobile,
  browserName,
  context,
}) => {
  test.slow();
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  }
  await registerViaUi(page, 'Ana', uniqueEmail('grupo-admin'));
  await page.goto('/modules');
  await expect(page.getByRole('switch', { name: 'Grupos' })).toBeChecked();
  await openMenuIfMobile(page, isMobile);
  await page
    .getByRole('navigation', { name: 'Principal' })
    .last()
    .getByRole('link', { name: 'Grupos' })
    .click();
  await expect(page).toHaveURL(/\/groups$/);
  const group = await createGroupWithLink(page, 'Viaje a Bariloche con los de siempre');
  await expectNoHorizontalScroll(page);

  // "Copiar link" y "Compartir": el menú del sistema no se puede abrir acá, se comprueba el pedido.
  await page.getByRole('button', { name: 'Copiar link' }).click();
  await expect(page.getByText('Link copiado.')).toBeVisible();
  if (browserName === 'chromium') {
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(group.link);
  }
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        document.body.dataset.shared = data.url;
      },
    });
  });
  // Escribir otra vez vuelve a dibujar el link, ahora con "Compartir" disponible.
  await page.getByRole('button', { name: 'Copiar link' }).click();
  await page.getByRole('button', { name: 'Compartir' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-shared', group.link);

  const guest = await newPerson(browser);
  await guest.goto(group.link);
  await expect(guest).toHaveURL(/\/login$/);
  await expect(guest.getByText(/Te invitaron a un grupo/)).toBeVisible();

  const email = uniqueEmail('grupo-invitado');
  await registerUnverifiedViaUi(guest, 'Beto', email);

  // El mail se abre en otra pestaña: la invitación guardada en el navegador sigue ahí.
  const mailTab = await guest.context().newPage();
  await verifyEmailViaHook(mailTab, email);
  await mailTab.goto('/');
  await expect(mailTab).toHaveURL(/\/groups\/join$/);
  await expect(
    mailTab.getByRole('heading', { name: 'Viaje a Bariloche con los de siempre' }),
  ).toBeVisible();
  await expect(mailTab.getByText('Te invita Ana · 1 persona')).toBeVisible();
  await expectNoHorizontalScroll(mailTab);
  await mailTab.getByRole('button', { name: 'Unirme' }).click();
  await expect(mailTab).toHaveURL(group.url);
  await expect(mailTab.getByText('2 personas', { exact: true })).toBeVisible();

  // Quien ya es miembro y abre el link de nuevo va directo al grupo.
  await mailTab.goto(group.link);
  await expect(mailTab).toHaveURL(group.url);

  await mailTab.goto('/groups');
  await expect(mailTab.getByRole('list', { name: 'Mis grupos' }).getByRole('link')).toContainText(
    'Viaje a Bariloche con los de siempre',
  );
  await expectNoHorizontalScroll(mailTab);

  // El admin saca a un miembro, que deja de ver el grupo; y un link cancelado no sirve.
  await page.reload();
  await page.getByRole('button', { name: 'Sacar a Beto' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('button', { name: 'Sacar a Beto' })).toHaveCount(0);
  await mailTab.goto(group.url);
  await expect(mailTab.getByRole('heading', { name: 'No encontramos este grupo' })).toBeVisible();

  await page.getByRole('button', { name: 'Generar un link nuevo' }).click();
  const cancelled = await page.getByLabel('Link de invitación').inputValue();
  await page.getByRole('button', { name: 'Cancelar link' }).click();
  await expect(page.getByRole('button', { name: 'Generar link', exact: true })).toBeVisible();
  await mailTab.goto(cancelled);
  await expect(mailTab.getByRole('alert')).toHaveText(GROUP_INVITE_INVALID_MESSAGE);
  await guest.context().close();
});

test('Grupos: tres personas anotan gastos, saldan, salen y el admin elimina el grupo', async ({
  page: ana,
  browser,
}) => {
  test.slow();
  const beto = await newPerson(browser);
  const carla = await newPerson(browser);
  await registerViaUi(ana, 'Ana', uniqueEmail('grupo-ana'));
  await registerViaUi(beto, 'Beto', uniqueEmail('grupo-beto'));
  await registerViaUi(carla, 'Carla', uniqueEmail('grupo-carla'));

  const group = await createGroupWithLink(ana, 'Finde');
  await joinViaLink(beto, group.link, group.url);
  await joinViaLink(carla, group.link, group.url);

  // $ 100 entre dos: Carla queda afuera.
  await ana.reload();
  await addExpense(ana, { description: 'Cena', amount: '100', without: 'Carla' });
  await expect(transfers(ana, 'pesos')).toHaveText(['Beto te paga $ 50,00']);
  await beto.reload();
  await expect(transfers(beto, 'pesos')).toHaveText(['Le pagás $ 50,00 a Ana']);

  // Otro entre los tres, anotado por Beto, que después corrige el suyo.
  await addExpense(beto, { description: 'Nafta', amount: '60' });
  const movements = beto.getByRole('region', { name: 'Movimientos' });
  await expect(movements.getByRole('button', { name: 'Editar Cena' })).toHaveCount(0);
  await expect(movements.getByRole('button', { name: /^Eliminar/ })).toHaveCount(0);
  await movements.getByRole('button', { name: 'Editar Nafta' }).click();
  const edit = beto.getByRole('form', { name: 'Editar Nafta' });
  await edit.getByLabel('Monto').fill('90');
  await edit.getByRole('button', { name: 'Guardar' }).click();
  await expect(edit).toBeHidden();
  await expect(nets(beto, 'pesos')).toHaveText(
    ['Ana Le deben $ 20,00', 'Vos Te deben $ 10,00', 'Carla Debe $ 30,00'],
    { useInnerText: true },
  );

  // Dólares aparte: los saldos en pesos no cambian.
  await ana.reload();
  await addExpense(ana, { description: 'Museo', amount: '30', currency: 'USD' });
  await expect(nets(ana, 'dólares')).toHaveText(
    ['Vos Te deben US$ 20,00', 'Beto Debe US$ 10,00', 'Carla Debe US$ 10,00'],
    { useInnerText: true },
  );
  await expect(transfers(ana, 'pesos')).toHaveText([
    'Carla te paga $ 20,00',
    'Carla le paga $ 10,00 a Beto',
  ]);
  await expectNoHorizontalScroll(ana);
  await beto.reload();
  await expect(nets(beto, 'dólares')).toHaveText(
    ['Ana Le deben US$ 20,00', 'Vos Debés US$ 10,00', 'Carla Debe US$ 10,00'],
    { useInnerText: true },
  );
  // Se lee en los dos temas.
  for (const theme of ['dark', 'light'] as const) {
    expect(await lowContrast(ana, theme)).toEqual([]);
  }

  // El admin edita y elimina lo que anotó otra persona.
  await addExpense(beto, { description: 'Peaje', amount: '30' });
  await ana.reload();
  await ana.getByRole('button', { name: 'Editar Nafta' }).click();
  const adminEdit = ana.getByRole('form', { name: 'Editar Nafta' });
  await adminEdit.getByLabel('Descripción').fill('Combustible');
  await adminEdit.getByRole('button', { name: 'Guardar' }).click();
  await expect(ana.getByRole('button', { name: 'Editar Combustible' })).toBeVisible();
  await ana.getByRole('button', { name: 'Eliminar Peaje' }).click();
  await ana.getByRole('button', { name: 'Confirmar' }).click();
  await expect(ana.getByRole('button', { name: 'Editar Peaje' })).toHaveCount(0);
  await expect(nets(ana, 'pesos')).toHaveText(
    ['Vos Te deben $ 20,00', 'Beto Le deben $ 10,00', 'Carla Debe $ 30,00'],
    { useInnerText: true },
  );

  // Con deuda no se puede salir.
  await carla.reload();
  await carla.getByRole('button', { name: 'Salir del grupo' }).click();
  await carla.getByRole('button', { name: 'Confirmar' }).click();
  await expect(
    carla.getByText('Para salir, tu saldo tiene que estar en cero en las dos monedas.'),
  ).toBeVisible();
  await expect(carla).toHaveURL(group.url);
  await carla.getByRole('button', { name: 'Cancelar' }).click();

  await settle(carla, 'Carla a Ana, $ 20,00');
  await settle(carla, 'Carla a Beto, $ 10,00');
  await settle(carla, 'Carla a Ana, US$ 10,00');
  await expect(carla.getByRole('group', { name: 'Pesos' })).toContainText('Están al día.');
  await expect(transfers(carla, 'dólares')).toHaveText(['Beto le paga US$ 10,00 a Ana']);

  // Saldada, sale.
  await carla.getByRole('button', { name: 'Salir del grupo' }).click();
  await carla.getByRole('button', { name: 'Confirmar' }).click();
  await expect(carla).toHaveURL(/\/groups$/);
  await expect(carla.getByText(/Todavía no tenés grupos/)).toBeVisible();
  await carla.goto(group.url);
  await expect(carla.getByRole('heading', { name: 'No encontramos este grupo' })).toBeVisible();

  // Queda un saldo en dólares: eliminar avisa, y borra el grupo para todos.
  await ana.reload();
  await ana.getByRole('button', { name: 'Eliminar grupo' }).click();
  await expect(ana.getByText('Atención: todavía hay saldos sin saldar.')).toBeVisible();
  await expectNoHorizontalScroll(ana);
  await ana.getByRole('button', { name: 'Confirmar' }).click();
  await expect(ana).toHaveURL(/\/groups$/);
  await beto.reload();
  await expect(beto.getByRole('heading', { name: 'No encontramos este grupo' })).toBeVisible();

  await beto.context().close();
  await carla.context().close();
});
