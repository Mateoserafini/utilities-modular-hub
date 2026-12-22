import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  createGroupInputSchema,
  groupEntriesQuerySchema,
  groupExpenseInputSchema,
  groupInvitationTokenInputSchema,
  groupPaymentInputSchema,
  updateGroupInputSchema,
} from '@hub/shared';
import { getUserId, requireAuth } from '../../core/middleware/auth-jwt';
import { userRateLimit } from '../../core/middleware/rate-limit';
import { rejectDemo } from '../../core/middleware/reject-demo';
import { requireVerified } from '../../core/middleware/require-verified';
import { validateBody, validateParams } from '../../core/middleware/validate';
import * as entries from './entries.service';
import * as service from './groups.service';

const INVITATION_WINDOW_MS = 15 * 60 * 1000;
const INVITATION_MAX = 30;

const uuid = z.uuid({ message: 'Id inválido.' });
const idParams = validateParams(z.object({ id: uuid }));
const expenseParams = validateParams(z.object({ id: uuid, expenseId: uuid }));
const paymentParams = validateParams(z.object({ id: uuid, paymentId: uuid }));
const memberParams = validateParams(z.object({ id: uuid, memberId: uuid }));
const param = (req: Request, name: string) => String(req.params[name]);

/** Un token mal formado responde igual que uno vencido o cancelado. */
function tokenOf(req: Request): string {
  const body = groupInvitationTokenInputSchema.safeParse(req.body ?? {});
  if (!body.success) throw new service.InvalidInvitationError();
  return body.data.token;
}

export function createGroupsRouter(options: { now: service.Clock }): Router {
  const { now } = options;
  const router = Router();
  router.use(requireAuth, requireVerified, rejectDemo);

  // Un solo cupo por usuario para ver y aceptar invitaciones.
  const invitationLimit = userRateLimit({
    name: 'group-invitation',
    windowMs: INVITATION_WINDOW_MS,
    max: INVITATION_MAX,
    message: 'Demasiados intentos con invitaciones. Probá de nuevo en unos minutos.',
  });

  router.get('/', async (req, res) => {
    res.json({ data: await service.listGroups(getUserId(req)) });
  });
  router.post('/', validateBody(createGroupInputSchema), async (req, res) => {
    res.status(201).json({ data: await service.createGroup(getUserId(req), req.body, now) });
  });

  // Antes de `/:id`: `invitations` no debe tomarse como un id.
  router.post('/invitations/preview', invitationLimit, async (req, res) => {
    res.json({ data: await service.previewInvitation(getUserId(req), tokenOf(req), now) });
  });
  router.post('/invitations/accept', invitationLimit, async (req, res) => {
    res.json({ data: await service.acceptInvitation(getUserId(req), tokenOf(req), now) });
  });

  router.get('/:id', idParams, async (req, res) => {
    res.json({ data: await service.getGroup(getUserId(req), param(req, 'id'), now) });
  });
  router.patch('/:id', idParams, validateBody(updateGroupInputSchema), async (req, res) => {
    res.json({
      data: await service.renameGroup(getUserId(req), param(req, 'id'), req.body, now),
    });
  });
  router.delete('/:id', idParams, async (req, res) => {
    await service.deleteGroup(getUserId(req), param(req, 'id'));
    res.status(204).end();
  });

  router.post('/:id/invitation', idParams, async (req, res) => {
    res
      .status(201)
      .json({ data: await service.createInvitation(getUserId(req), param(req, 'id'), now) });
  });
  router.delete('/:id/invitation', idParams, async (req, res) => {
    await service.cancelInvitation(getUserId(req), param(req, 'id'));
    res.status(204).end();
  });

  router.post('/:id/leave', idParams, async (req, res) => {
    await service.leaveGroup(getUserId(req), param(req, 'id'), now);
    res.status(204).end();
  });
  router.delete('/:id/members/:memberId', memberParams, async (req, res) => {
    await service.removeMember(getUserId(req), param(req, 'id'), param(req, 'memberId'), now);
    res.status(204).end();
  });

  router.get('/:id/entries', idParams, async (req, res) => {
    const query = groupEntriesQuerySchema.parse(req.query);
    res.json(await entries.listEntries(getUserId(req), param(req, 'id'), query));
  });

  router.post(
    '/:id/expenses',
    idParams,
    validateBody(groupExpenseInputSchema),
    async (req, res) => {
      res.status(201).json({
        data: await entries.createExpense(getUserId(req), param(req, 'id'), req.body),
      });
    },
  );
  router.patch(
    '/:id/expenses/:expenseId',
    expenseParams,
    validateBody(groupExpenseInputSchema),
    async (req, res) => {
      res.json({
        data: await entries.updateExpense(
          getUserId(req),
          param(req, 'id'),
          param(req, 'expenseId'),
          req.body,
        ),
      });
    },
  );
  router.delete('/:id/expenses/:expenseId', expenseParams, async (req, res) => {
    await entries.deleteExpense(getUserId(req), param(req, 'id'), param(req, 'expenseId'));
    res.status(204).end();
  });

  router.post(
    '/:id/payments',
    idParams,
    validateBody(groupPaymentInputSchema),
    async (req, res) => {
      res.status(201).json({
        data: await entries.createPayment(getUserId(req), param(req, 'id'), req.body),
      });
    },
  );
  router.patch(
    '/:id/payments/:paymentId',
    paymentParams,
    validateBody(groupPaymentInputSchema),
    async (req, res) => {
      res.json({
        data: await entries.updatePayment(
          getUserId(req),
          param(req, 'id'),
          param(req, 'paymentId'),
          req.body,
        ),
      });
    },
  );
  router.delete('/:id/payments/:paymentId', paymentParams, async (req, res) => {
    await entries.deletePayment(getUserId(req), param(req, 'id'), param(req, 'paymentId'));
    res.status(204).end();
  });

  return router;
}
