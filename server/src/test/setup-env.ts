import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://hub:hub@localhost:5433/hub_test';
process.env.CORS_ALLOWED_ORIGINS ??= 'http://localhost:5173';
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-at-least-32-characters-long';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-at-least-32-characters-long';
process.env.AUTH_RATE_LIMIT_MAX = '1000';
// Los servicios externos se inyectan como fakes en los tests que los usan.
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.CLOUDINARY_URL;
delete process.env.RESEND_API_KEY;
delete process.env.MAIL_FROM;
delete process.env.APP_URL;
delete process.env.E2E_HOOKS;
delete process.env.VAPID_PUBLIC_KEY;
delete process.env.VAPID_PRIVATE_KEY;
delete process.env.VAPID_SUBJECT;
delete process.env.QSTASH_CURRENT_SIGNING_KEY;
delete process.env.QSTASH_NEXT_SIGNING_KEY;
