# Auth and avatar robustness

Resolve point 1 (an invalid `CLOUDINARY_URL` takes the whole API down) and group B (open auth findings R3-001, R4-001, R1-002, R3-002) from the pending list in `../sesiones/sesion-3.md` and `../plans/2026-12-10-pendientes-post-sesion-2.md` §2.
Constraint (CLAUDE.md): tests are never relaxed or skipped; production code gets fixed.

## Specs

- S1 (point 1): "Que una `CLOUDINARY_URL` inválida no tire abajo toda la API: validarla antes de importar el SDK, o cargar el SDK solo al subir un avatar."
- S2 (R3-001): "Si un logout y un refresh del mismo token corren a la vez, el refresh no encuentra la fila y termina borrando **todas** las sesiones del usuario [...] Distinguir 'fila borrada por logout' de 'reuso': si el token no existe dentro de la transacción, responder 401 sin borrar la familia."
- S3 (R4-001): "No hay log ni métrica cuando se usa la ventana de gracia o se borra la familia por robo [...] Además, cada reuso dentro de la ventana emite una sesión nueva sin límite." Proposal: "Loguear ambos eventos (sin tokens ni datos personales) y evaluar un tope de reusos por token."
- S4 (R1-002): "Un token vencido que ya estaba revocado responde 401 sin borrar la familia [...] Decidir si el reuso de un token vencido cuenta como robo."
- S5 (R3-002): "Falta un test de un token vencido reusado dentro de la ventana de gracia."

## Tasks

- T1 (S1) Invalid `CLOUDINARY_URL` counts as not configured (warning, no value printed) and the SDK loads only on the first upload. Route: inline, TDD. Commit: pending.
- T2 (S2) Refresh whose row vanished inside the transaction → 401 without deleting the family. Route: inline, TDD. Commit: pending.
- T3 (S3) Structured warn logs for grace reuse and family revocation; cap decision. Route: inline, TDD. Commit: pending.
- T4 (S4, S5) Decide R1-002 and pin it with the S5 test. Route: inline. Commit: pending.
- T5 (S1-S5) spec.md, gate, gentle-ai-verify (Risk: item 2), RDD review. Route: inline + verify. Commit: n/a.

## Log

- L1: "dale encargate del punto 1 y la parte b yo voy corrigiendo los puntos 2 y 3." (points 2 and 3 = secret rotation, Google origins and Cloudinary cleanup, done by the user).
- L2: Decision (assistant) S3 cap: no per-token cap. It would need a new column (migration). Grace reuses are already bounded by the refresh rate limit (`AUTH_RATE_LIMIT_MAX` × 10 per 15 min per IP) and the 30 s window; the new logs give the data to revisit.
- L3: Decision (assistant) S4: keep the current behavior (expired → 401 without deleting the family). The refresh JWT `exp` equals the stored `expires_at`, so `verifyRefreshToken` rejects an expired token before the DB lookup; the DB branch only guards against clock or data drift, and a signal from a 30-day-old token is not worth a forced logout of every device.
- L4: T1-T4 done inline with TDD. RED observed: the SDK import crash reproduced (`Invalid CLOUDINARY_URL protocol`), parseEnv throwing, R3-001 (the other session got 401 after a concurrent logout) and both missing log events. S5 test pins the existing behavior (passes at baseline). spec.md updated (refresh and avatar rows). Gate green: typecheck, lint, server/shared/client tests, e2e 54/54.
- L5: gentle-ai-verify: S1-S5 pass. Applied its follow-ups: `parseEnv` also requires `new URL` to parse (a value that passes the regex could still crash `createApp`), regression test that a rotated token reused after the window still wipes the family, and the JWT `exp` comment wording. Server suite 269/269.
