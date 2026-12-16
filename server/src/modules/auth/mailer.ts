import { resetTokenTtlText } from '@hub/shared';
import { z } from 'zod';

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Envía un mail. Se inyecta por `AppDeps.mailer`; en los tests es un fake. */
export type Mailer = (message: MailMessage) => Promise<void>;

/** Error de envío con un mensaje apto para logs: nunca incluye la API key ni el contenido. */
export class MailerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MailerError';
  }
}

const RESEND_URL = 'https://api.resend.com/emails';
const DEFAULT_TIMEOUT_MS = 5_000;

const resendResponseSchema = z.object({ id: z.string().min(1) });

/** Cliente de la API HTTP de Resend con `fetch` (sin SDK). Valida la respuesta con Zod. */
export function createResendMailer(options: {
  apiKey: string;
  from: string;
  fetch?: typeof fetch;
  /** Tope de espera a Resend; el registro lo aguarda dentro de la request. */
  timeoutMs?: number;
}): Mailer {
  const fetchImpl = options.fetch ?? fetch;
  return async ({ to, subject, html, text }) => {
    let res: Response;
    try {
      res = await fetchImpl(RESEND_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
        headers: {
          Authorization: `Bearer ${options.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from: options.from, to: [to], subject, html, text }),
      });
    } catch (err) {
      throw new MailerError(`No se pudo conectar con Resend (${(err as Error).name})`);
    }
    if (!res.ok) throw new MailerError(`Resend respondió ${res.status}`);
    const body: unknown = await res.json().catch(() => undefined);
    if (!resendResponseSchema.safeParse(body).success) {
      throw new MailerError('Resend devolvió una respuesta inesperada');
    }
  };
}

/** Solo desarrollo sin RESEND_API_KEY: muestra el mail en la consola para poder seguir el link. */
export function createConsoleMailer(): Mailer {
  return async ({ to, subject, text }) => {
    console.info(`[mail de desarrollo] Para: ${to} | ${subject}\n${text}`);
  };
}

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

export function passwordResetEmail(
  user: { email: string; name: string },
  link: string,
): MailMessage {
  const name = user.name.trim();
  return {
    to: user.email,
    subject: 'Restablecé tu contraseña en Modular Hub',
    text: [
      `Hola ${name}:`,
      '',
      'Para elegir una contraseña nueva en Modular Hub, abrí este link:',
      link,
      '',
      `El link vence en ${resetTokenTtlText()} y sirve una sola vez.`,
      'Si no lo pediste, ignorá este mail: tu contraseña no cambia.',
    ].join('\n'),
    html: [
      `<p>Hola ${escapeHtml(name)}:</p>`,
      '<p>Para elegir una contraseña nueva en Modular Hub, abrí este link:</p>',
      `<p><a href="${escapeHtml(link)}">Restablecer mi contraseña</a></p>`,
      `<p>Si el botón no funciona, copiá esta dirección en el navegador:<br>${escapeHtml(link)}</p>`,
      `<p>El link vence en ${resetTokenTtlText()} y sirve una sola vez.</p>`,
      '<p>Si no lo pediste, ignorá este mail: tu contraseña no cambia.</p>',
    ].join('\n'),
  };
}

export function verificationEmail(
  user: { email: string; name: string },
  link: string,
): MailMessage {
  const name = user.name.trim();
  return {
    to: user.email,
    subject: 'Verificá tu email en Modular Hub',
    text: [
      `Hola ${name}:`,
      '',
      'Para empezar a usar Modular Hub, verificá tu email abriendo este link:',
      link,
      '',
      'El link vence en 1 hora. Si venció, pedí uno nuevo desde la app.',
      'Si no creaste una cuenta, ignorá este mail.',
    ].join('\n'),
    html: [
      `<p>Hola ${escapeHtml(name)}:</p>`,
      '<p>Para empezar a usar Modular Hub, verificá tu email abriendo este link:</p>',
      `<p><a href="${escapeHtml(link)}">Verificar mi email</a></p>`,
      `<p>Si el botón no funciona, copiá esta dirección en el navegador:<br>${escapeHtml(link)}</p>`,
      '<p>El link vence en 1 hora. Si venció, pedí uno nuevo desde la app.</p>',
      '<p>Si no creaste una cuenta, ignorá este mail.</p>',
    ].join('\n'),
  };
}
