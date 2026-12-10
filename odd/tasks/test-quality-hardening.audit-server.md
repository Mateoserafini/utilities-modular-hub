# T2 audit: server and shared tests (gentle-ai-explore, read-only)

Line numbers point at `it(`. Items marked *unverified* are inferences.

Top priorities: (1) no "no token → 401" test on most private endpoints; (2) rejected writes never check that stored data is unchanged; (3) USD overflow of base_amount NUMERIC(14,2), now decided as S3; (4) `toThrow()` without a code in google-verifier.

## server/src/modules/auth/__tests__/google-verifier.test.ts
- REDESIGN :43 :47 :51 :55 `rejects.toThrow()` → assert the jose code: ERR_JWT_CLAIM_VALIDATION_FAILED with claim `aud` (:43) and claim `iss` (:47), ERR_JWT_EXPIRED (:51), and the zod failure on email_verified (:55).
- REDESIGN :59 toMatchObject({name:'ana'}) → toEqual({googleId:'google-sub-123', email:'ana@gmail.com', name:'ana'}).
- ADD token signed with a different generated key pair under the same kid `k1` → ERR_JWT_SIGNATURE_VERIFICATION_FAILED.

## google.test.ts
- KEEP all. ADD to :83: after the 401 for a foreign google_id, users still has 1 row with googleId 'g-ana'.

## register.test.ts
- REDESIGN :18 also verify accessToken (verifyAccessToken → data.user.id).
- REDESIGN :120 the name says "primer problema" but there is one problem → send two invalid fields and assert the first message.
- REDESIGN :127 also assert error.code VALIDATION_ERROR.
- REDESIGN :134 the seed fails because of a color length DB error, not an intentional failure → force a real unique violation (two defaults with the same name and type); assert rejects and users count 0.
- ADD :107 after the 409, the original user name stays and refresh_tokens has 1 row.
- ADD a missing body → 400.

## session.test.ts
- REDESIGN :45 assert error.message 'Email o contraseña incorrectos.'
- REDESIGN :52 compare the whole body for no-user vs wrong-password.
- REDESIGN :79 assert the reuse call is a 401.
- ADD a signed refresh token that was never stored → 401; an access token used as the refresh cookie → 401; two logins, logging out one keeps the other's refresh working.

## tokens.test.ts
- REDESIGN :29 split uniqueness from the 30-day expiry check (derive it from expiresAt - now, with a tolerance).
- ADD verifyRefreshToken rejects an access token; an expired access token rejects; a wrong secret rejects.

## rate-limit.test.ts
- KEEP. ADD /auth/register limit: authRateLimitMax 2 → the third call returns 429 RATE_LIMITED.

## exchange-rates.test.ts
- ADD TTL boundary: at exactly 60 min, getRate refetches.
- REDESIGN :109 toHaveBeenCalledWith('https://dolarapi.com/v1/dolares/oficial', expect.anything()).
- REDESIGN :86 :93 add error.code assertions.

## categories.test.ts
- REDESIGN :197 :224 :241 the raw `insert into transactions` is duplicated three times → use a helper that calls POST /expenses/transactions; DB reads near :211 :250 → read through the API (GET /transactions category.archived).
- REDESIGN :115 the response id is listed for Ana and not for Beto.
- ADD 401 without a token on POST/PATCH/DELETE.
- ADD 409 on create leaves a single "Comida"; 409 on rename keeps "Luz".
- ADD description of 161 chars → 400; name of 61 → 400; PATCH icon 'skull' → 400 with the icon unchanged; PATCH an unknown UUID → 404.

## transactions.test.ts
- REDESIGN :129 assert VALIDATION_ERROR and that the list is empty; :140 the list is empty after the loop; :107 the list is empty after the 400; :120 Beto's list is empty after the 404; :247 after the 400 on type income, GET still shows expense 10.00; :257 remove the dead `keep` code; :295 after the 404 on DELETE, Ana still has the row.
- ADD 401 without a token on GET/POST/PATCH/DELETE; amount '1000000000000' → 400 and nothing stored; PATCH categoryId to another user's category → 404.

## transactions-fx.test.ts
- REDESIGN :76 a second USD movement without paymentMode still uses the user's preference (exchangeRate '2534.7510').
- REDESIGN :45 :66 toEqual on exchangeRateDetails (all 5 keys).
- ADD fetcher rejects with no cache + exchangeRate '1600' → 201, source manual, baseAmount '16000.00', details null.
- ADD rounding: amount '0.05' at 2037.7410 → '101.89'; '0.07' → '142.64'.
- ADD after switching the base to USD, editing an old ARS-base USD movement keeps baseCurrency 'ARS'.
- ADD :131 :140 a rejected currency leaves no row.
- ADD S3 overflow (see the Specs in the main doc).

## habits.test.ts
- ADD 401 without a token on every endpoint.
- REDESIGN :70 the list is empty after the 400; :109 doneToday stays false and the error code is asserted; :119 Ana's habit has no log after Beto's 404.
- ADD PATCH /users/me timezone 'UTC' → GET /habits meta.date follows the new zone.
- ADD PATCH frequencyType 'weekdays' without targetDays → 400 and unchanged; toggle date '2026-02-30' → 400; PATCH {} → 400; weekly window boundary at 7 vs 8 days back.

## users.test.ts
- ADD 401 on PATCH /users/me and on PATCH modules; iibbRate '10' → '10.00' and '10.01' → 400 unchanged; baseCurrency 'XYZ' → 400 unchanged; after a rejected PATCH, GET /users/me shows the previous value.
- REDESIGN :64 :166 toEqual on the full user (no passwordHash or googleId leak).

## avatar.test.ts
- REDESIGN :98 error.code SERVICE_UNAVAILABLE; :74 the avatar is still null after the 413; :38 assert the uploader buffer equals the sent bytes.
- ADD a field name other than `avatar` → 400.

## auth-jwt.test.ts
- KEEP. ADD an expired access token → 401; 'Bearer ' with an empty token → 401.

## app.test.ts
- REDESIGN :43 merge its "no ACAO" assertion into the 403 test (:48) and remove :43.
- ADD Origin 'http://localhost:5174' → 403; 'http://localhost:5173.evil.example' → 403; the X-Powered-By header is absent.

## db.test.ts
- REDESIGN :7 close the pool in finally; keep the wall-clock bound loose.
- REDESIGN :26 tests the internal pool config → prefer a behavioral check if it is not slow or flaky; otherwise keep it and explain why.

## reports.test.ts
- REMOVE :134 ("si el usuario cambió de moneda base…"); it is covered by "totaliza aparte…".
- ADD percentage rounding with three equal categories → '33.3' each; 401 without a token; the explicit month=2026-12 boundary (Dec 31 vs Jan 1).

## shared/src/__tests__
- transactions.test.ts: REDESIGN :31 split into accepting 999999999999.99 and rejecting 1e12; :64 send both userId and user_id. ADD normalizeAmount('0,01') → '0.01'; '0.001' → null; '2028-02-29' accepted.
- card-rate.test.ts: REDESIGN :27 add a real half-up tie (verify the expected value by calculation before asserting). ADD normalizePercent('10') → '10.00'.
- auth.test.ts: ADD password 7 rejected and 8 accepted; name 0 and 121 rejected; an invalid email rejected.
- categories.test.ts: ADD name 60 accepted and 61 rejected; description 160 and 161; a PATCH body with only `type` → fails.
- habits.test.ts: merge :73 into :44; ADD [7] and [1..7] accepted; color '#abc' rejected (if the schema says so).
- users.test.ts: ADD iibbRate '12', cardPaymentMode 'bitcoin', theme 'blue' and a name of 121 rejected.
- exchange-rates.test.ts: ADD the normalizeRate integer-digit boundary.
- dates.ts: ADD shiftMonth tests ('2026-12',1) → '2027-01'; ('2026-01',-1) → '2025-12'; ('2026-03',-2) → '2026-01'.

KEEP: health, env, streaks, shared api.
