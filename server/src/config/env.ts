import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const originsSchema = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((origin) => origin.trim())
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
  /** Solo E2E: con `1` (y fuera de producción) se montan las rutas `/__e2e`. */
  E2E_HOOKS: optional(z.string()),
});

export const DEFAULT_MAIL_FROM = 'Modular Hub <no-reply@matuserafini.com>';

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

export type Env = Omit<z.infer<typeof envSchema>, 'MAIL_FROM' | 'APP_URL'> & {
  MAIL_FROM: string;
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
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid environment variables: ${fields}`);
  }
  const env: Env = {
    ...result.data,
    MAIL_FROM: result.data.MAIL_FROM ?? DEFAULT_MAIL_FROM,
    APP_URL: (result.data.APP_URL ?? result.data.CORS_ALLOWED_ORIGINS[0]!).replace(/\/+$/, ''),
  };
  // Una integración opcional mal cargada no tira abajo la API: queda sin configurar.
  // El valor nunca se loguea porque contiene el api secret.
  if (env.CLOUDINARY_URL && !isValidCloudinaryUrl(env.CLOUDINARY_URL)) {
    console.warn(
      'CLOUDINARY_URL ignorada: el formato debe ser cloudinary://<api_key>:<api_secret>@<cloud_name>. La subida de fotos queda sin configurar.',
    );
    env.CLOUDINARY_URL = undefined;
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
