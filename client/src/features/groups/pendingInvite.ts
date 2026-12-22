import { z } from 'zod';
import { GROUP_INVITE_TTL_DAYS, groupInvitationTokenInputSchema } from '@hub/shared';

/*
 * La invitación abierta se guarda en el navegador para que sobreviva el ingreso, incluida la
 * verificación de email en otra pestaña. Se borra al aceptarla, rechazarla o ser inválida.
 */
const STORAGE_KEY = 'hub:pending-group-invite';

const pendingInviteSchema = z.object({
  token: groupInvitationTokenInputSchema.shape.token,
  expiresAt: z.number(),
  /** Ya la vio una cuenta verificada: no se la vuelve a llevar sola hasta ahí. */
  shown: z.boolean(),
});
export type PendingInvite = z.infer<typeof pendingInviteSchema>;

// El almacenamiento puede no existir o rechazar (modo privado): la app sigue sin recordar.
function write(invite: PendingInvite | null): void {
  try {
    if (invite) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(invite));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Queda el link en la URL y en el estado de navegación.
  }
}

function parse(raw: string): PendingInvite | null {
  try {
    const parsed = pendingInviteSchema.safeParse(JSON.parse(raw));
    return parsed.success && parsed.data.expiresAt > Date.now() ? parsed.data : null;
  } catch {
    return null;
  }
}

export function readPendingInvite(): PendingInvite | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;
  const invite = parse(raw);
  if (!invite) write(null);
  return invite;
}

export function savePendingInvite(token: string): void {
  if (readPendingInvite()?.token === token) return;
  const expiresAt = Date.now() + GROUP_INVITE_TTL_DAYS * 86_400_000;
  write({ token, expiresAt, shown: false });
}

export function markPendingInviteShown(token: string): void {
  const invite = readPendingInvite();
  if (invite?.token === token && !invite.shown) write({ ...invite, shown: true });
}

/** Solo borra esa invitación: otra pestaña puede haber guardado una más nueva. */
export function clearPendingInvite(token: string): void {
  if (readPendingInvite()?.token === token) write(null);
}
