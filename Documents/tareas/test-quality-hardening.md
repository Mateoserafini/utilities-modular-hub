# Test quality hardening

Fix the five advisory findings from native review `review-e8a2a9224d743cae`, then audit every test suite (shared, server, client, e2e) and redesign, add or remove tests so they verify the app's behavior unambiguously.
Constraint (CLAUDE.md): tests are never relaxed or skipped to make them pass; production code gets fixed instead. A removed test must be redundant or non-functional, and its rule must stay covered elsewhere.

## Specs

- S1: "Corrige las 5 obsebaciones" — the five advisory findings, quoted:
  - R1-001 (risk, server/src/shared/middleware/origin-guard.ts:13): "The same-origin fallback builds the expected origin from req.protocol and the Host header. With trust proxy set to 1, the protocol comes from X-Forwarded-Proto, and both inputs are client-influenced. [...] The guard is therefore defense-in-depth only, and no reachable exploit was found."
  - R2-001 (readability, shared/src/transactions.ts:143): "The doc comment on excludedCount still says mismatched-base movements 'quedan fuera de los totales'. This is now incomplete because the same movements are totaled separately in otherCurrencies."
  - R2-002 (readability, origin-guard.ts:1-19): "[...] The guard also builds the self-origin from req.protocol and the Host header, so it depends on 'trust proxy' being set and on a forwarded protocol header. That dependency is not documented in the middleware."
  - R3-001 (reliability, origin-guard.ts:14): "[...] If the proxy does not forward the header, or the Host header is rewritten, legitimate same-origin browser POSTs from a non-allowlisted origin would get 403. [...] The tests cover the forwarded-proto case only through supertest headers, not through a real proxy chain."
  - R3-002 (reliability, reports.service.ts:84): "A month with two or more other base currencies, which would check the per-currency grouping and the ordering, is not covered. The client test also renders only one item."
- S2: "revises los tests. si concideras que son ambiguos que no cumplen un abuena funcion de testiar correctamente la apliacion rediceñalos o agrega mas en su defecto y quita los que no son funcionales."

- S3: Possible bug found by the T2 audit: a USD movement whose converted `base_amount` exceeds `NUMERIC(14,2)` (for example amount `999999999999.99` × ~2037) probably returns 500. User decision: "Rechazar con 400 (recomendado)" — validate base_amount before saving and return 400 `VALIDATION_ERROR` with a clear message, with no migration. Applies to create and edit (manual or automatic rate).

- S4: Logout bug (T5 finding). User decision: "Sí, aplicala" — ignore the server's logout error and clear the local session anyway, with no unhandled rejection.
- S5: Aborted-refresh bug (T5 finding). User decision: "C. Ventana de gracia + keepalive" — (a) server: reusing a refresh token that was rotated less than 30 s ago issues a new session without closing the others, and outside the window reuse still revokes the whole family; logout and the family revocation delete the tokens so they never enter the window; (b) client: the refresh request uses `keepalive: true`. Spec: update the reuse rule.

## Tasks

- T1 (S1) Fix the five findings: comments, documented proxy dependency, multi-currency tests. Route: inline. Commit: pending.
- T2 (S2) Audit the server and shared tests and produce a findings list. Route: gentle-ai-explore. Commit: n/a.
- T3 (S2) Audit the client and e2e tests and produce a findings list. Route: gentle-ai-explore. Commit: n/a.
- T4 (S2, S3) Apply odd/tasks/test-quality-hardening.audit-server.md and fix S3. Route: gentle-ai-worker. Commit: pending.
- T5 (S2) Apply odd/tasks/test-quality-hardening.audit-client.md. Route: gentle-ai-worker (e2e against database hub_e2e). Commit: pending.
- T7 (S4) Logout fix + test. Route: inline. Commit: pending.
- T8 (S5) Refresh grace window + keepalive + spec + tests. Route: inline + gentle-ai-verify (Risk: item 2). Commit: pending.
- T6 (S1-S2) Full gate (typecheck, lint, unit, e2e Desktop+Mobile) in the /tmp/umh-test hoisted copy. Route: inline. Commit: n/a.

## Log

- L1: "Corrige las 5 obsebaciones, ademas tambien quiero que revises los tests. si concideras que son ambiguos que no cumplen un abuena funcionde testiar correctamente la apliacion rediceñalos o agrega mas en su defecto y quita los que no son funcionales."
- L3: T1 done: excludedCount comment, origin-guard comment documenting the trust-proxy dependency (R1-001, R2-002, R3-001), test for the origin without X-Forwarded-Proto, and server and client tests with two other base currencies (R3-002). The app and reports suites (26) and the client report suite (8) are green.
- L4: T2 and T3 audits saved in test-quality-hardening.audit-server.md and .audit-client.md.
- L5: User decision on S3: "Rechazar con 400 (recomendado)".
- L6: T4 done (worker): S3 assertBaseAmountFits in transactions.service.ts. RED 4/19 (500 instead of 400), then GREEN. Server 254, shared 75. One test removed (reports "si el usuario cambió de moneda base…", covered by "totaliza aparte…"); the standalone "no ACAO" test was merged into the 403 test.
- L7: T5 done (worker): strict api-mock (an unmocked request fails the test), client 114, e2e 54, aria-label on the categories list. Suspected production bugs, not fixed: (a) AuthProvider.logout rethrows from finally when the server returns 500, giving an unhandled rejection (SidebarContent.tsx:56, AuthProvider.tsx:67-75); (b) a full navigation while /auth/refresh is in flight aborts the rotated token and logs the user out.
- L8: T6 gate on the combined copy: tsc shared/server/client/e2e clean, eslint clean, shared 75/75, server 254/254, client 114/114, e2e 54/54 (Desktop + Mobile). RDD assess: risk medium, native unassessable (the untracked .hallmark/ is undeclared), no verifier required. Nothing committed; commits are pending the user's decision.
- L9: Commits: d8f9b03, 684dd26, 15a1d32, 4b87f55, 2a69e9c (tests, T1-T5), f05b5dc. User: "dale commitea todo esto, luego propon las correxiones de los bugs." Then approved S4 and S5 option C.
- L10: T7 commit 696b4e0, T8 commit 83424f1. Gate: shared 75, server 258 (+1 boundary test), client 116, e2e 54. gentle-ai-verify passed S4 and S5. Native review review-c4dcc295be300134 approved with 5 advisory findings (R1-001 accepted tradeoff; R1-002/R3-002/R4-001 expiry checked before reuse, no observability; R3-001 a concurrent logout can delete every session).
- L2: Context — the report and origin-guard changes from the audit (otherCurrencies, origin guard, EUR comment, spec CU-09) are still uncommitted on develop. The gate was green before this feature: shared 58, server 209, client 81, e2e 39.
