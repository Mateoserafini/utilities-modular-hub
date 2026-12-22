import { sql, type AnyColumn } from 'drizzle-orm';
import { check } from 'drizzle-orm/pg-core';

/** CHECK de valores admitidos. Van como literales: una migración no admite parámetros. */
export const oneOfCheck = (name: string, column: AnyColumn, values: readonly string[]) =>
  check(name, sql`${column} IN (${sql.raw(values.map((value) => `'${value}'`).join(', '))})`);
