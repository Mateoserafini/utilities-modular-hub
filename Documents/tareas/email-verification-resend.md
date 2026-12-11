# Email verification with Resend

Password accounts must verify their email through a link sent with Resend before using the app (`intent.md` §5.1, `../sesiones/sesion-3.md` "Próximo: mailer con Resend").
Constraints (CLAUDE.md): Zod at every edge, stateless backend (send inside the request, no queues or cron), tests never relaxed, gate before closing. Password recovery is out of scope (separate job).

## Specs

- S1 (goal, sesion-3.md): "Objetivo: **no aceptar cualquier email** en el registro con contraseña."
- S2 (access, user decision): "Nada: inicia sesión pero solo ve la pantalla \"Revisá tu correo\" (con reenviar y cerrar sesión)."
- S3 (existing accounts, user decision): "Marcarlas como verificadas en la migración."
- S4 (sender, user decision): "Modular Hub <no-reply@matuserafini.com>"
- S5 (link expiry, user decision): "1 hora"
- S6 (design, sesion-3.md): "Usar la columna `users.email_verified`, que ya existe. Token de verificación de un solo uso, con vencimiento, guardado hasheado (tabla nueva). Endpoints para verificar y reenviar el mail (con rate limit). [...] Los usuarios de Google ya llegan verificados (`email_verified` de Google). Backend stateless: el envío se hace dentro de la request, sin colas ni cron."
- S7 (config, sesion-3.md): "Cargar `RESEND_API_KEY` en Vercel y validarla con Zod en `env.ts`."
- S8 (process, sesion-3.md): "Antes de implementar: actualizar `spec.md`, con el caso de uso nuevo y la regla de acceso para cuentas sin verificar. Seguir con TDD, gate y review, porque toca auth."
- S9 (out of scope, user decision): password recovery "Después, en un trabajo aparte".
- S10 (tests, user decision): "Es un cambio de requerimiento por la implementación de verificación de email con Resend. Actualizá los helpers para que los tests existentes (que prueban otras features) trabajen con usuarios ya verificados, y modificá o agregá los tests de registro/auth que hagan falta para validar el nuevo flujo (que el usuario quede bloqueado hasta verificar)."
- S11 (technical contract, assistant decisions in L5; binding for T2-T4):
  - Unverified password user: register/login/refresh still issue a session (`user.emailVerified: false`). Every private router (`/users`, `/expenses`, `/habits`, `/exchange-rates`) answers **403** `{ error: { code: "EMAIL_NOT_VERIFIED", message: "Verificá tu email para continuar." } }` through a new `requireVerified` middleware mounted after `requireAuth` (one DB lookup per request; no JWT claim, so it never goes stale). `/auth/*` is not affected.
  - Table `email_verification_tokens` (`id`, `user_id` FK → users ON DELETE CASCADE, `token_hash` unique, `expires_at`, `created_at`, index on `user_id`). Token = 32 random bytes base64url; only its SHA-256 is stored. TTL 1 h (S5). Issuing a new token deletes the user's previous ones; using one deletes it (single use).
  - Migration `0005`: creates the table and runs `UPDATE users SET email_verified = true` (S3: every existing account, password or Google).
  - `POST /api/v1/auth/verify-email` body `{ token }` (Zod), public (no access token), rate-limited `limit('verify')`. Valid → marks `email_verified = true`, deletes the token, `200 { data: { emailVerified: true } }`. Unknown, used or expired → **400** `{ code: "INVALID_TOKEN", message: "El link de verificación no es válido o venció. Pedí uno nuevo." }` with nothing changed.
  - `POST /api/v1/auth/resend-verification`: requires the access token (`requireAuth`), rate-limited `limit('resend')`. Unverified → issues a new token, sends the mail, `204`. Already verified → `204` without sending. Mailer not configured → `503 SERVICE_UNAVAILABLE` "El envío de emails no está configurado.".
  - Register (password) sends the verification mail inside the request, after the user transaction commits. If sending fails, registration still succeeds (201) and the error is logged without the token; the user can resend. Google accounts are created verified and get no mail.
  - Mailer: `Mailer = (message: { to, subject, html, text }) => Promise<void>` injected through `AppDeps.mailer` (like `avatarUploader`). Real implementation calls `POST https://api.resend.com/emails` with `fetch` (no new dependency), `Authorization: Bearer RESEND_API_KEY`, validates the response with Zod. Without `RESEND_API_KEY`: no mailer; in `NODE_ENV=development` the register/resend flow logs the link with `console.info` so local testing works; in production it logs a warning without the link.
  - Env (Zod, optional like `CLOUDINARY_URL`): `RESEND_API_KEY`, `MAIL_FROM` (default `Modular Hub <no-reply@matuserafini.com>`, S4), `APP_URL` (default: first `CORS_ALLOWED_ORIGINS` entry). Link: `${APP_URL}/verify-email?token=<token>`. Email in Spanish, plain HTML + text, says the link expires in 1 hour.
  - E2E hook: when env `E2E_HOOKS=1` and `NODE_ENV !== 'production'`, mount `POST /api/v1/__e2e/verify-email` `{ email }` that marks that user verified (204). Playwright's webServer sets `E2E_HOOKS=1`. Never mounted in production.
  - Client: a verify page at `/verify-email` reachable signed in or not (reads `?token=`, calls the endpoint, shows success or the INVALID_TOKEN message, updates the session user when signed in). An authenticated user with `emailVerified: false` sees only the "Revisá tu correo" screen (their email, "Reenviar email" with success/rate-limit feedback, "Cerrar sesión") instead of the shell.

## Tasks

- T1 (S1-S7) Map the current auth, users, env, rate-limit, migrations and client session flow. Route: gentle-ai-explore. Commit: n/a.
- T2 (S1-S8) Update spec.md: new use case, endpoints, access rule, env vars. Route: inline. Commit: pending.
- T3 (S2-S7) Server: migration (token table + mark existing users verified), mailer (Resend, fake in tests), send on register, verify and resend endpoints, verified-only guard. Route: TDD. Risk: items 1, 2. Commit: pending.
- T4 (S2) Client: "Revisá tu correo" screen, verify-link route, resend and logout; E2E. Route: TDD. Commit: pending.
- T6 (S6) Google link to an unverified password account voids that password and its sessions. Route: inline TDD. Risk: item 2. Commit: pending.
- T5 (S1-S9) Docs (README env vars, production steps), gate, gentle-ai-verify, review. Route: inline + verify. Commit: pending.

## Log

- L1: "dale comitea esos cambios y luego comensamos con la funcionalidad restsend."
- L2: Form answers: access = gate ("Revisá tu correo" only), existing = mark verified in migration, sender = "Modular Hub <no-reply@matuserafini.com>", ttl = 1 hora, recovery = later, Resend account with verified domain and API key = "Sí, ya está".
- L4: User on the test-helper question: S10 (verbatim above).
- L5: Assistant technical decisions recorded as S11 after the T1 explore map (403 guard per request, token table, migration, endpoints, fetch-based Resend mailer, env vars, E2E hook, client screens).
- L6: T3 requirement-driven test change (S10, approved by the parent): in `server/src/modules/users/__tests__/users.test.ts`, "devuelve perfil, preferencias y módulos activos" (line 49) and "por defecto: resumen en pesos e IIBB 2 %" (line 196) now expect `emailVerified: true` instead of `false` (same `toEqual`, every other field unchanged). Under S11 an unverified user gets 403 on `/users/me`, so a user that can read it is necessarily verified. `emailVerified: false` stays asserted on the register response (`register.test.ts`) and on login/refresh of an unverified user (`email-verification.test.ts`).
- L7: T2+T3 done by worker (uncommitted): server suite 302/302, typecheck, lint green; parent spot check 302/302. Parent decisions on the worker's open questions: keep 502 UPSTREAM_ERROR when Resend fails on resend (same pattern as avatar upload); T4 moves the verify-email request/response schemas into @hub/shared; the E2E webServer sets RESEND_API_KEY to '' so tests never send real mail.
- L9: gentle-ai-verify: S1-S11 pass. Advisory 1 fixed by the parent (T6): linking Google to an unverified password account clears that password and deletes its refresh tokens (pre-hijacking: someone registers the victim's email first). RED "expected 200 to be 401", then GREEN. Added the suggested concurrent-verify test (passes: atomic consume). Not changed: NODE_ENV default `development` (README requires NODE_ENV=production in Vercel) and two parallel resends may leave two valid tokens (rate-limited, same user). `db:generate` drift check: "No schema changes".
- L10: Final gate green: shared 77, client 132, server 304, e2e 56 (Desktop + Mobile), typecheck and lint. Commits: server/shared/spec b8145c6; client, e2e, README and this document in the next commit.
- L3: Previous job (auth-and-avatar-robustness) committed as d36100c and a9c0f27; native review consent was declined for both the workspace and the committed candidate.
- L8: T4 done by worker (uncommitted): verify-email request/response schemas moved to `@hub/shared` (`verifyEmailInputSchema`, `verifyEmailResponseSchema`), server route imports them. Client: `RequireAuth` renders `CheckEmailPage` ("Revisá tu correo") for `emailVerified: false`; public route `/verify-email` (`VerifyEmailPage`); `http.ts` `onEmailNotVerified` turns any 403 `EMAIL_NOT_VERIFIED` into an unverified session user. S10: client fixtures (`api-mock.ts`, `http.test.ts`) default to `emailVerified: true`, no other existing assertion changed. E2E: `registerViaUi` verifies through the hook and reloads; `auth.spec.ts` covers the gate, resend, hook verification and an invalid link; webServer sets `RESEND_API_KEY: ''`. Suites: server 302/302, client 132/132, shared 77/77, typecheck, lint, prettier --check, E2E 56/56 (desktop 27, mobile 29).
