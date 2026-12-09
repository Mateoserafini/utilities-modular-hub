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
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.url(),
  CORS_ALLOWED_ORIGINS: originsSchema,
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  GOOGLE_CLIENT_ID: optional(z.string().min(1)),
  CLOUDINARY_URL: optional(z.string().regex(/^cloudinary:\/\/.+:.+@.+$/)),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid environment variables: ${fields}`);
  }
  return result.data;
}

let cached: Env | undefined;

export function getEnv(): Env {
  if (!cached) {
    if (process.env.NODE_ENV !== 'production') {
      config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });
    }
    cached = parseEnv(process.env);
  }
  return cached;
}
