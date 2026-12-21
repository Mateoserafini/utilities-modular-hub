import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const originsSchema = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((origin) => origin.trim().replace(/\/+$/, ''))
      .filter(Boolean),
  )
  .pipe(z.array(z.url()).min(1));

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const envSchema = z.object({
  NODE_ENV: optional(z.enum(['development', 'test', 'production'])).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.url(),
  CORS_ALLOWED_ORIGINS: originsSchema,
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  GOOGLE_CLIENT_ID: optional(z.string().min(1)),
  CLOUDINARY_URL: optional(z.string()),
  RESEND_API_KEY: optional(z.string().min(1)),
  MAIL_FROM: optional(z.string().min(1)),
  APP_URL: optional(z.url()),
  VAPID_PUBLIC_KEY: optional(z.string()),
  VAPID_PRIVATE_KEY: optional(z.string()),
  VAPID_SUBJECT: optional(z.string()),
  QSTASH_CURRENT_SIGNING_KEY: optional(z.string().min(1)),
  QSTASH_NEXT_SIGNING_KEY: optional(z.string().min(1)),
  /** Solo E2E: con `1` (y fuera de producción) se montan las rutas `/__e2e`. */
  E2E_HOOKS: optional(z.string()),
});

export const DEFAULT_MAIL_FROM = 'Modular Hub <no-reply@matuserafini.com>';

export const DEFAULT_VAPID_SUBJECT = 'mailto:no-reply@matuserafini.com';

/** Una clave VAPID es base64url: la pública (punto P-256 sin comprimir) de 65 bytes y la privada de 32. */
function isVapidKey(value: string, bytes: number): boolean {
  return /^[A-Za-z0-9_-]+={0,2}$/.test(value) && Buffer.from(value, 'base64url').length === bytes;
}

const CLOUDINARY_URL_FORMAT = /^cloudinary:\/\/.+:.+@.+$/;

/** Además del formato, tiene que parsear como URL: el uploader la lee con `new URL`. */
function isValidCloudinaryUrl(value: string): boolean {
  if (!CLOUDINARY_URL_FORMAT.test(value)) return false;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

export type Env = Omit<z.infer<typeof envSchema>, 'MAIL_FROM' | 'APP_URL' | 'VAPID_SUBJECT'> & {
  MAIL_FROM: string;
  /** Contacto que Web Push informa al servicio push: `mailto:` o `https:`. */
  VAPID_SUBJECT: string;
  /** Origen del client para armar links en los mails, sin barra final. */
  APP_URL: string;
};

export function parseEnv(source: Record<string, string | undefined>): Env {
  // En Vercel no se asume nada: sin NODE_ENV (p. ej. `development` por defecto) el deploy no arranca.
  if (source.VERCEL && !source.NODE_ENV) {
    throw new Error(
      'Invalid environment variables: NODE_ENV (obligatoria cuando VERCEL está definida)',
    );
  }
  if (source.VERCEL && source.E2E_HOOKS === '1') {
    throw new Error(
      'Invalid environment variables: E2E_HOOKS (no permitido cuando VERCEL está definida)',
    );
  }
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid environment variables: ${fields}`);
  }
  const env: Env = {
    ...result.data,
    MAIL_FROM: result.data.MAIL_FROM ?? DEFAULT_MAIL_FROM,
    APP_URL: (result.data.APP_URL ?? result.data.CORS_ALLOWED_ORIGINS[0]!).replace(/\/+$/, ''),
    VAPID_SUBJECT: DEFAULT_VAPID_SUBJECT,
  };
  const mailAddress = /<([^<>\s]+)>\s*$/.exec(env.MAIL_FROM)?.[1] ?? env.MAIL_FROM.trim();
  if (result.data.MAIL_FROM && /^[^\s<>@]+@[^\s<>@]+$/.test(mailAddress)) {
    env.VAPID_SUBJECT = `mailto:${mailAddress}`;
  }
  const subject = result.data.VAPID_SUBJECT;
  if (subject) {
    if (/^(mailto:\S+|https:\/\/\S+)$/.test(subject)) env.VAPID_SUBJECT = subject;
    else
      console.warn(
        'VAPID_SUBJECT ignorada: debe empezar con mailto: o https://. Se usa el valor por defecto.',
      );
  }
  // Una integración opcional mal cargada no tira abajo la API: queda sin configurar.
  // El valor nunca se loguea porque contiene el api secret.
  if (env.CLOUDINARY_URL && !isValidCloudinaryUrl(env.CLOUDINARY_URL)) {
    console.warn(
      'CLOUDINARY_URL ignorada: el formato debe ser cloudinary://<api_key>:<api_secret>@<cloud_name>. La subida de fotos queda sin configurar.',
    );
    env.CLOUDINARY_URL = undefined;
  }
  // Las claves de Web Push y de QStash van de a pares: con una sola, o con un formato inválido, la función
  // queda sin configurar. Los valores nunca se loguean.
  const { VAPID_PUBLIC_KEY: vapidPublic, VAPID_PRIVATE_KEY: vapidPrivate } = env;
  if (vapidPublic || vapidPrivate) {
    if (!(
      vapidPublic &&
      vapidPrivate &&
      isVapidKey(vapidPublic, 65) &&
      isVapidKey(vapidPrivate, 32)
    )) {
      console.warn(
        'VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY ignoradas: hacen falta las dos y deben ser claves VAPID en base64url. Las notificaciones quedan sin configurar.',
      );
      env.VAPID_PUBLIC_KEY = undefined;
      env.VAPID_PRIVATE_KEY = undefined;
    }
  }
  if (Boolean(env.QSTASH_CURRENT_SIGNING_KEY) !== Boolean(env.QSTASH_NEXT_SIGNING_KEY)) {
    console.warn(
      'QSTASH_CURRENT_SIGNING_KEY / QSTASH_NEXT_SIGNING_KEY ignoradas: hacen falta las dos. El endpoint del despertador queda sin configurar.',
    );
    env.QSTASH_CURRENT_SIGNING_KEY = undefined;
    env.QSTASH_NEXT_SIGNING_KEY = undefined;
  }
  return env;
}

let cached: Env | undefined;

export function getEnv(): Env {
  if (!cached) {
    // En Vercel el entorno viene solo de las variables del proyecto: nunca se lee un .env.
    if (!process.env.VERCEL && process.env.NODE_ENV !== 'production') {
      config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });
    }
    cached = parseEnv(process.env);
  }
  return cached;
}
