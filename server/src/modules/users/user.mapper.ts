import type { PublicUser } from '@hub/shared';
import type { users } from '../../db/schema';

type UserRow = typeof users.$inferSelect;

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarUrl: row.avatarUrl,
    baseCurrency: row.baseCurrency,
    timezone: row.timezone,
    theme: row.theme === 'dark' ? 'dark' : 'light',
    emailVerified: row.emailVerified,
    cardPaymentMode: row.cardPaymentMode === 'dollars' ? 'dollars' : 'pesos',
    iibbRate: row.iibbRate,
    ...(row.demoExpiresAt ? { demoExpiresAt: row.demoExpiresAt.toISOString() } : {}),
  };
}
