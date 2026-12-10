import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, Router } from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env';
import { pingDb as realPingDb } from './config/db';
import { createHealthRouter } from './modules/health/health.routes';
import { createAuthRouter } from './modules/auth/auth.routes';
import { createGoogleVerifier, type GoogleVerifier } from './modules/auth/google-verifier';
import { createCloudinaryUploader, type AvatarUploader } from './modules/users/avatar-uploader';
import { createUsersRouter } from './modules/users/users.routes';
import { createExpensesRouter } from './modules/expenses/expenses.routes';
import { createHabitsRouter } from './modules/habits/habits.routes';
import { createDolarApiFetcher, type RateFetcher } from './modules/exchange-rates/dolar-api';
import { createExchangeRatesRouter } from './modules/exchange-rates/exchange-rates.routes';
import { errorHandler } from './shared/middleware/error-handler';
import { rejectForeignOrigins } from './shared/middleware/origin-guard';
import { notFound } from './shared/middleware/not-found';

export interface AppDeps {
  pingDb?: () => Promise<boolean>;
  authRateLimitMax?: number;
  googleVerifier?: GoogleVerifier;
  avatarUploader?: AvatarUploader;
  /** Reloj inyectable para calcular "hoy" en tests. */
  now?: () => Date;
  rateFetcher?: RateFetcher;
}

export function createApp(deps: AppDeps = {}): Express {
  const env = getEnv();
  const app = express();

  app.disable('x-powered-by');
  // Vercel antepone un proxy: la IP real del cliente llega en X-Forwarded-For.
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(rejectForeignOrigins(env.CORS_ALLOWED_ORIGINS));
  app.use(cors({ origin: env.CORS_ALLOWED_ORIGINS, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const api = Router();
  api.use(createHealthRouter(deps.pingDb ?? (() => realPingDb())));
  api.use(
    '/auth',
    createAuthRouter({
      rateLimitMax: deps.authRateLimitMax ?? env.AUTH_RATE_LIMIT_MAX,
      googleVerifier:
        deps.googleVerifier ??
        (env.GOOGLE_CLIENT_ID
          ? createGoogleVerifier({ clientId: env.GOOGLE_CLIENT_ID })
          : undefined),
    }),
  );
  api.use(
    '/users',
    createUsersRouter({
      avatarUploader:
        deps.avatarUploader ??
        (env.CLOUDINARY_URL ? createCloudinaryUploader(env.CLOUDINARY_URL) : undefined),
    }),
  );
  const now = deps.now ?? (() => new Date());
  const rateFetcher = deps.rateFetcher ?? createDolarApiFetcher();
  api.use('/expenses', createExpensesRouter({ now, rateFetcher }));
  api.use('/exchange-rates', createExchangeRatesRouter({ now, fetcher: rateFetcher }));
  api.use('/habits', createHabitsRouter({ now }));
  if (env.NODE_ENV === 'test') {
    api.post('/__echo', (req, res) => {
      res.json({ data: req.body });
    });
  }
  app.use('/api/v1', api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
