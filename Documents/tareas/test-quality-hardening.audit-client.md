# T3 audit: client and e2e tests (gentle-ai-explore, read-only)

## Cross-cutting
- client/src/test/api-mock.ts:31: an unmatched route silently returns 404 → throw `Unmocked: <METHOD> <url>` so the test fails. Add the mocks that tests really need; never relax.
- Absence checks that pass vacuously, without first awaiting a present region: profile-modules.test.tsx:21/27, hub.test.tsx:110/114/160 → await the positive region first, or assert the endpoint was not requested.

## App.test.tsx
- REDESIGN 146 logout: assert the POST to /auth/logout, the heading 'Iniciar sesión', and that /habits then redirects to login; stop using getAllByRole(...)[0].
- ADD /auth/logout 500 still lands on /login; a data call returns 401 and refresh returns 401 mid-session → login; fetch throws during login → 'No se pudo conectar con el servidor.'; register 400 shows the server message.

## google-avatar.test.tsx
- REDESIGN 88 split into "shows the initial" and "upload shows the photo and sends a multipart POST".
- ADD upload 500 → 'No se pudo subir la foto.' and the initial stays.

## profile-modules.test.tsx
- REDESIGN 21 (vacuous absence); 106 the name and scenario contradict each other → rename it to show the server's message.
- ADD PATCH /users/me 500 → 'No se pudo guardar.'; card preferences 500 → 'No se pudo guardar.' (verify the component text first).

## categories.test.tsx
- REDESIGN 134 also assert the DELETE request after Confirmar.
- ADD create from the Ingresos tab sends type 'income'; result 'deleted' → 'Gas se eliminó.'; 409 on edit shows the message in the edit form; 500 → 'No se pudo guardar.'

## multicurrency.test.tsx
- REDESIGN 195 assert the exact currency label and currency 'USD' in the POST body.
- ADD stale rate → '(desactualizada)'; user iibbRate '3.00' → the IIBB row equals 3 % of the converted base; '10,555' → 'Ingresá un monto mayor a cero, con hasta 2 decimales.' with no POST; no category → 'Elegí una categoría.'

## report.test.tsx
- REDESIGN 142 stop using li.querySelector('span') → textContent startsWith; 96 rename to "muestra el balance negativo con signo −".
- ADD report 500 → 'No se pudo cargar el resumen.'; 'Mes anterior' refetches with the previous month.

## transactions.test.tsx
- REDESIGN 117 stop using the CSS selector p.font-medium → query by role or within the row; 195 after the edit, the list shows the new amount and the form closes.
- ADD cancelling a delete keeps the row with no DELETE; save 500 → 'No se pudo guardar.' and the form stays open; '10,555' → the amount message.

## habits.test.tsx
- REDESIGN 198 rename to "eliminar (archiva)…" and assert the DELETE after Confirmar.
- ADD an empty name → 'El nombre es obligatorio.' with no POST; toggle 500 → aria-pressed reverts (verify the error UI in HabitsPage first).

## hub.test.tsx
- REDESIGN 94 build the week ending at meta.date; 110 (vacuous absence).
- ADD report 500 → 'No se pudo cargar el resumen.' in 'Gastos del mes'; /habits 500 → an error in 'Hábitos de hoy' (verify the text).

## http.test.ts
- REDESIGN 52 rename to "agrega el Bearer token".
- ADD a body that doesn't match the schema → INVALID_RESPONSE 'Respuesta inesperada del servidor.'; a non-JSON error body → UNKNOWN_ERROR 'Ocurrió un error inesperado.'; refresh 200 with an invalid body → session expired; refresh throws on a network error → treated as expired.

## e2e
- auth.spec: ADD a real 409 on register → 'Ya existe una cuenta con ese email.'
- categories.spec: REDESIGN 22 the unnamed list → name it in the component and query by that name. ADD the CU-07 archive path (delete a category that has movements → the archived message, gone after reload); an income category created in the Ingresos tab persists.
- habits.spec: REDESIGN 27 stop using nth(5) → use the accessible name for yesterday. ADD mark only yesterday → 'Racha: 1 día', then today → 2 (verify the texts); after reload the 5 '(no toca)' buttons are still there.
- hub.spec: REDESIGN 21 assert the amount, not just the label.
- multicurrency.spec: document the seeded rate of 1500 at the top.
- profile.spec: ADD disable then re-enable Hábitos keeps the habit (CU-04); card mode and IIBB persist after reload.
- report.spec: REDESIGN 29 stop using .first() on an amount regex. ADD the CU-09 base-currency switch → the notice plus the 'Otras monedas base' list, persisting after reload; 'Mes anterior' on an empty month.
- shell.spec: the backdrop click uses a hard-coded point → compute it from the bounding box.
- smoke.spec: REDESIGN wait for the /login URL before measuring, rename, tag @mobile.
- transactions.spec: REDESIGN 45/49 stop asserting amounts by regex; 52 also assert the current month shows 'No hay movimientos en este mes.' ADD cancelling a delete keeps the row after reload.

KEEP: color.test.ts and the tests not listed.
