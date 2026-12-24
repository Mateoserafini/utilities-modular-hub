// Log de errores inesperados sin valores privados. Un error de la base los trae en el mensaje (y por
// lo tanto en el stack): Drizzle pone ahí los `params` y Postgres puede citar el valor rechazado.
// Los demás muestran su mensaje, sin los emails, claves, tokens ni firmas que puedan repetir.

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null;
const text = (value: unknown) => (typeof value === 'string' ? value : undefined);

/** Se reemplaza solo el valor, para no perder el diagnóstico. El orden importa. */
const REDACTIONS: [RegExp, string][] = [
  // URL con usuario o clave: postgres://usuario:clave@host
  [/(:\/\/)[^\s/?#'"]+@/g, '$1[oculto]@'],
  // Cloudinary repite la firma y, hasta el final, todo lo que firmó.
  [/(signature\s+)[0-9a-f]+\.?\s*string to sign[\s\S]*/gi, '$1[oculto]'],
  [/(string to sign)[\s\S]*/gi, '$1 [oculto]'],
  [/\b(bearer\s+)[\w.~+/=-]+/gi, '$1[oculto]'],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[oculto]'],
  [/[^\s@'"<>()[\]=:,;/]+@[^\s@'"<>()[\],;:/?]+\.\p{L}{2,}/gu, '[oculto]'],
  // `clave=valor` y `clave: valor`
  [
    /((?:token|authorization|password|client[_-]?secret|api[ _-]?(?:key|secret)|signature)["']?\s*[:=]\s*)(?:(?:bearer|basic)\s+)?(?:"[^"]*"|'[^']*'|[^\s"',;&]+)/gi,
    '$1[oculto]',
  ],
  // `clave valor`: solo entre comillas o con algún dígito, para no tapar "token expired".
  [
    /((?:token|authorization|password|client[_-]?secret|api[ _-]?(?:key|secret)|signature)\s+)(?:"[^"]{4,}"|'[^']{4,}'|(?=[^\s"',;&]*\d)[^\s"',;&]{4,})/gi,
    '$1[oculto]',
  ],
];

const redact = (message: string) =>
  REDACTIONS.reduce((result, [pattern, value]) => result.replace(pattern, value), message);

/** Consulta fallida de Drizzle: trae el SQL con placeholders y, aparte, los `params`. */
const isQueryError = (error: Fields) => typeof error.query === 'string' && 'params' in error;
const isPostgresError = (error: Fields) =>
  typeof error.severity === 'string' && typeof error.code === 'string';
const isDatabaseError = (error: unknown) =>
  isObject(error) && (isQueryError(error) || isPostgresError(error));

/**
 * Solo las líneas `at …`: el encabezado del stack repite el mensaje. Si el mensaje cambió después
 * de armarse el stack, no se sabe dónde termina y se exige la forma completa de un frame.
 */
function framesOf(stack: string, message: string): string | undefined {
  const start = message ? stack.indexOf(message) : -1;
  const frame = start < 0 ? /^\s+at .*(?::\d+:\d+|<anonymous>|native|index \d+)\)?$/ : /^\s+at /;
  const frames = stack
    .slice(start < 0 ? 0 : start + message.length)
    .split('\n')
    .filter((line) => frame.test(line));
  return frames.join('\n') || undefined;
}

const MAX_AGGREGATED = 5;

/**
 * El error y sus causas, de afuera hacia adentro. `seen` corta los ciclos; `database` indica que
 * hay un error de la base en la cadena.
 */
function describeError(err: unknown, seen = new Set<unknown>()) {
  const chain: unknown[] = [];
  let current = err;
  while (current != null && !seen.has(current)) {
    seen.add(current);
    chain.push(current);
    current = isObject(current) ? current.cause : undefined;
  }
  // Ni los errores de la base ni quienes los envuelven muestran su mensaje; las causas de más
  // adentro que no son de la base (conexión, timeout) sí.
  let database = isDatabaseError(current);
  const entries: object[] = [];
  for (const error of chain.reverse()) {
    // `AggregateError`: por ejemplo, una conexión que falló por IPv4 y por IPv6.
    const aggregated = (error instanceof AggregateError ? error.errors : [])
      .slice(0, MAX_AGGREGATED)
      .map((inner) => describeError(inner, seen));
    database ||= isDatabaseError(error) || aggregated.some((inner) => inner.database);
    if (!isObject(error)) {
      entries.unshift({ message: database ? undefined : redact(String(error)) });
      continue;
    }
    const message = text(error.message);
    const stack = text(error.stack);
    const inner = aggregated.map((item) => item.entries).filter((item) => item.length > 0);
    entries.unshift({
      name: text(error.name),
      message: database || message === undefined ? undefined : redact(message),
      code: text(error.code),
      constraint: text(error.constraint),
      table: text(error.table),
      query: isQueryError(error) ? text(error.query) : undefined,
      // Cloudinary informa el estado HTTP en `http_code`.
      status: typeof error.http_code === 'number' ? error.http_code : undefined,
      stack: stack && framesOf(stack, message ?? ''),
      aggregated: inner.length > 0 ? inner : undefined,
    });
  }
  return { entries, database };
}

/** Una línea JSON en los logs de la función; `errors[0]` es el error y el resto sus causas. */
export function logError(event: string, err: unknown): void {
  console.error(JSON.stringify({ event, errors: describeError(err).entries }));
}
