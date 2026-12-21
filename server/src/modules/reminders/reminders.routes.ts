import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  completeReminderInputSchema,
  createReminderInputSchema,
  reminderDateQuerySchema,
  reminderRangeQuerySchema,
  updateReminderInputSchema,
} from '@hub/shared';
import { getUserId, requireAuth } from '../../core/middleware/auth-jwt';
import { requireVerified } from '../../core/middleware/require-verified';
import { validateBody, validateParams } from '../../core/middleware/validate';
import * as service from './reminders.service';

const idParams = validateParams(z.object({ id: z.uuid({ message: 'Id inválido.' }) }));
const idOf = (req: Request) => String(req.params.id);

export function createRemindersRouter(options: { now: service.Clock }): Router {
  const { now } = options;
  const router = Router();
  router.use(requireAuth, requireVerified);

  router.get('/', async (req, res) => {
    const range = reminderRangeQuerySchema.parse(req.query);
    res.json(await service.listReminders(getUserId(req), now, range));
  });
  router.post('/', validateBody(createReminderInputSchema), async (req, res) => {
    res.status(201).json({ data: await service.createReminder(getUserId(req), req.body, now) });
  });
  router.patch('/:id', idParams, validateBody(updateReminderInputSchema), async (req, res) => {
    res.json({ data: await service.updateReminder(getUserId(req), idOf(req), req.body, now) });
  });
  router.delete('/:id', idParams, async (req, res) => {
    await service.deleteReminder(getUserId(req), idOf(req));
    res.status(204).end();
  });
  router.post(
    '/:id/complete',
    idParams,
    validateBody(completeReminderInputSchema),
    async (req, res) => {
      res.json({
        data: await service.completeReminder(getUserId(req), idOf(req), req.body.date, now),
      });
    },
  );
  router.delete('/:id/complete', idParams, async (req, res) => {
    const { date } = reminderDateQuerySchema.parse(req.query);
    res.json({ data: await service.undoReminder(getUserId(req), idOf(req), date, now) });
  });
  return router;
}
