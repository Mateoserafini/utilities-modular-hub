import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, Router } from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env';
import { pingDb as realPingDb } from './config/db';
import { createHealthRouter } from './modules/health/health.routes';
import { createAuthRouter } from './modules/auth/auth.routes';
import { createGoogleVerifier, type GoogleVerifier } from './modules/auth/google-verifier';
import {
  createCapturingPushSender,
  createE2eHooksRouter,
} from './modules/auth/e2e-hooks.routes';
import { createConsoleMailer, createResendMailer, type Mailer } from './modules/auth/mailer';
import { createCloudinaryUploader, type AvatarUploader } from './modules/users/avatar-uploader';
import { createUsersRouter } from './modules/users/users.routes';
import { createExpensesRouter } from './modules/expenses/expenses.routes';
import { createHabitsRouter } from './modules/habits/habits.routes';
import { createRemindersRouter } from './modules/reminders/reminders.routes';
import { createGroupsRouter } from './modules/groups/groups.routes';
import {
  createInternalNotificationsRouter,
  createNotificationsRouter,
} from './modules/notifications/notifications.routes';
import { tickJobs, type TickJob } from './modules/notifications/notifications.service';
import { createWebPushSender, type PushSender } from './modules/notifications/push-sender';
import { createQstashVerifier, type QstashVerifier } from './modules/notifications/qstash-verifier';
import { createDolarApiFetcher, type RateFetcher } from './modules/exchange-rates/dolar-api';
import { createExchangeRatesRouter } from './modules/exchange-rates/exchange-rates.routes';
import { errorHandler } from './core/middleware/error-handler';
import { rejectForeignOrigins } from './core/middleware/origin-guard';
import { notFound } from './core/middleware/not-found';

export interface AppDeps {
  pingDb?: () => Promise<boolean>;
  authRateLimitMax?: number;
  googleVerifier?: GoogleVerifier;
  avatarUploader?: AvatarUploader;
  /** Reloj inyectable para calcular "hoy" en tests. */
  now?: () => Date;
  rateFetcher?: RateFetcher;
  mailer?: Mailer;
  /** Envío Web Push; sin él (y sin claves VAPID) las notificaciones responden 503. */
  pushSender?: PushSender;
  /** Verifica la firma de QStash en el tick; sin él (y sin claves) el tick responde 503. */
  qstashVerifier?: QstashVerifier;
  /** Tope de cuentas demo vigentes (CU-19); por defecto 200. */
  demoMaxActive?: number;
  /** Tareas que corre cada tick; por defecto los avisos de CU-18. */
  tickJobs?: TickJob[];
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
  const now = deps.now ?? (() => new Date());
  // Solo E2E: rutas `/__e2e` y, con ellas, un envío push que captura en vez de salir a internet.
  const e2ePush =
    env.E2E_HOOKS === '1' && env.NODE_ENV !== 'production' && !process.env.VERCEL
      ? createCapturingPushSender()
      : undefined;
  const pushSender =
    deps.pushSender ??
    e2ePush ??
    (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
      ? createWebPushSender({
          publicKey: env.VAPID_PUBLIC_KEY,
          privateKey: env.VAPID_PRIVATE_KEY,
          subject: env.VAPID_SUBJECT,
        })
      : undefined);
  // El tick de QStash firma el cuerpo crudo: su router lo lee con express.raw, así que va antes de express.json.
  app.use(
    '/api/v1/internal/notifications',
    createInternalNotificationsRouter({
      verifier:
        deps.qstashVerifier ??
        (env.QSTASH_CURRENT_SIGNING_KEY && env.QSTASH_NEXT_SIGNING_KEY
          ? createQstashVerifier({
              currentSigningKey: env.QSTASH_CURRENT_SIGNING_KEY,
              nextSigningKey: env.QSTASH_NEXT_SIGNING_KEY,
              url: `${env.APP_URL}/api/v1/internal/notifications/tick`,
            })
          : undefined),
      jobs: deps.tickJobs ?? tickJobs,
      pushSender,
      now,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // Sin RESEND_API_KEY: en desarrollo el mail se muestra en consola; si no, no hay mailer.
  const mailer =
    deps.mailer ??
    (env.RESEND_API_KEY
      ? createResendMailer({ apiKey: env.RESEND_API_KEY, from: env.MAIL_FROM })
      : env.NODE_ENV === 'development'
        ? createConsoleMailer()
        : undefined);

  const api = Router();
  api.use(createHealthRouter(deps.pingDb ?? (() => realPingDb())));
  api.use(
    '/auth',
    createAuthRouter({
      rateLimitMax: deps.authRateLimitMax ?? env.AUTH_RATE_LIMIT_MAX,
      now,
      ...(deps.demoMaxActive !== undefined ? { demoMaxActive: deps.demoMaxActive } : {}),
      googleVerifier:
        deps.googleVerifier ??
        (env.GOOGLE_CLIENT_ID
          ? createGoogleVerifier({ clientId: env.GOOGLE_CLIENT_ID })
          : undefined),
      mail: {
        mailer,
        appUrl: env.APP_URL,
        warnWithoutMailer: env.NODE_ENV === 'production',
      },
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
  const rateFetcher = deps.rateFetcher ?? createDolarApiFetcher();
  api.use('/expenses', createExpensesRouter({ now, rateFetcher }));
  api.use('/exchange-rates', createExchangeRatesRouter({ now, fetcher: rateFetcher }));
  api.use('/habits', createHabitsRouter({ now }));
  api.use('/reminders', createRemindersRouter({ now }));
  api.use('/groups', createGroupsRouter({ now }));
  api.use(
    '/notifications',
    createNotificationsRouter({
      pushSender,
    }),
  );
  if (e2ePush) api.use('/__e2e', createE2eHooksRouter(e2ePush));
  if (env.NODE_ENV === 'test' && !process.env.VERCEL) {
    api.post('/__echo', (req, res) => {
      res.json({ data: req.body });
    });
  }
  app.use('/api/v1', api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
