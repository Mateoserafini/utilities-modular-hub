// Log de errores inesperados sin valores privados. Un error de la base los trae en el mensaje (y por
// lo tanto en el stack): Drizzle pone ahí los `params` y Postgres puede citar el valor rechazado.

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null;
const text = (value: unknown) => (typeof value === 'string' ? value : undefined);

/** Consulta fallida de Drizzle: trae el SQL con placeholders y, aparte, los `params`. */
const isQueryError = (error: Fields) => typeof error.query === 'string' && 'params' in error;
const isPostgresError = (error: Fields) =>
  typeof error.severity === 'string' && typeof error.code === 'string';

/** Solo las líneas `at …` que siguen al mensaje: el encabezado del stack lo repite. */
function framesOf(stack: string, message: string): string | undefined {
  const start = stack.indexOf(message);
  if (start < 0) return undefined;
  return stack
    .slice(start + message.length)
    .split('\n')
    .filter((line) => /^\s+at /.test(line))
    .join('\n');
}

/** El error y sus causas, de afuera hacia adentro. */
function describeError(err: unknown) {
  const chain: unknown[] = [];
  for (let current = err; current != null && !chain.includes(current);) {
    chain.push(current);
    current = isObject(current) ? current.cause : undefined;
  }
  // Ni los errores de la base ni quienes los envuelven muestran su mensaje; las causas de más
  // adentro que no son de la base (conexión, timeout) sí.
  const lastDatabase = chain.findLastIndex(
    (error) => isObject(error) && (isQueryError(error) || isPostgresError(error)),
  );
  return chain.map((error, index) => {
    const hidden = index <= lastDatabase;
    if (!isObject(error)) return { message: hidden ? undefined : String(error) };
    const message = text(error.message);
    const stack = text(error.stack);
    return {
      name: text(error.name),
      message: hidden ? undefined : message,
      code: text(error.code),
      constraint: text(error.constraint),
      table: text(error.table),
      query: isQueryError(error) ? text(error.query) : undefined,
      stack: hidden && stack ? framesOf(stack, message ?? '') : stack,
    };
  });
}

/** Una línea JSON en los logs de la función; `errors[0]` es el error y el resto sus causas. */
export function logError(event: string, err: unknown): void {
  console.error(JSON.stringify({ event, errors: describeError(err) }));
}
