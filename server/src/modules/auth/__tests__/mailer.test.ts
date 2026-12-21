import { afterEach, describe, expect, it, vi } from 'vitest';
import { createConsoleMailer, createResendMailer } from '../mailer';

const message = {
  to: 'ana@example.com',
  subject: 'Verificá tu email',
  html: '<p>Hola</p>',
  text: 'Hola',
};
const FROM = 'Modular Hub <no-reply@matuserafini.com>';
const API_KEY = 're_test_S3cr3t';

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('createResendMailer', () => {
  it('hace POST a la API de Resend con la API key y el mensaje', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(200, { id: 'email-1' }));
    const send = createResendMailer({ apiKey: API_KEY, from: FROM, fetch: fetchMock });
    await expect(send(message)).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe(`Bearer ${API_KEY}`);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse(String(init?.body))).toEqual({
      from: FROM,
      to: ['ana@example.com'],
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('usa un timeout de 5 s por defecto y permite configurarlo', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(200, { id: 'email-1' }));
    await createResendMailer({ apiKey: API_KEY, from: FROM, fetch: fetchMock })(message);
    expect(timeout).toHaveBeenLastCalledWith(5_000);
    await createResendMailer({
      apiKey: API_KEY,
      from: FROM,
      fetch: fetchMock,
      timeoutMs: 1_500,
    })(message);
    expect(timeout).toHaveBeenLastCalledWith(1_500);
  });

  it('una respuesta que no es 2xx → error sin la API key', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse(422, { name: 'validation_error', message: 'Invalid `from` field.' }),
    );
    const send = createResendMailer({ apiKey: API_KEY, from: FROM, fetch: fetchMock });
    const error = await send(message).then(
      () => undefined,
      (err: unknown) => err,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('422');
    expect((error as Error).message).not.toContain(API_KEY);
  });

  it('una respuesta 2xx con formato inesperado → error', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(200, { nope: true }));
    const send = createResendMailer({ apiKey: API_KEY, from: FROM, fetch: fetchMock });
    await expect(send(message)).rejects.toThrow(/Resend/);
  });

  it('fallo de red, timeout o cuerpo 200 no-JSON rechazan sin filtrar la API key (TST-048)', async () => {
    const cases: (typeof fetch)[] = [
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
      vi.fn(async () => {
        throw new DOMException('timed out', 'TimeoutError');
      }),
      vi.fn(async () => new Response('<html>ok</html>', { status: 200 })),
    ];
    for (const fetchMock of cases) {
      const send = createResendMailer({ apiKey: API_KEY, from: FROM, fetch: fetchMock });
      const err = await send(message).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(err).toBeInstanceOf(Error);
      expect(String(err)).not.toContain(API_KEY);
    }
  });
});

describe('createConsoleMailer', () => {
  it('loguea el mail con console.info para probar en desarrollo', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const send = createConsoleMailer();
    await send({ ...message, text: 'Abrí http://localhost:5173/verify-email?token=abc' });
    expect(info).toHaveBeenCalledTimes(1);
    const logged = info.mock.calls.flat().join(' ');
    expect(logged).toContain('ana@example.com');
    expect(logged).toContain('http://localhost:5173/verify-email?token=abc');
  });
});
