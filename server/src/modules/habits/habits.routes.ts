import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  createHabitInputSchema,
  habitListQuerySchema,
  habitToggleInputSchema,
  updateHabitInputSchema,
} from '@hub/shared';
import { getUserId, requireAuth } from '../../core/middleware/auth-jwt';
import { requireVerified } from '../../core/middleware/require-verified';
import { validateBody, validateParams } from '../../core/middleware/validate';
import * as service from './habits.service';

const idParams = validateParams(z.object({ id: z.uuid({ message: 'Id inválido.' }) }));
const idOf = (req: Request) => String(req.params.id);

export function createHabitsRouter(options: { now: service.Clock }): Router {
  const { now } = options;
  const router = Router();
  router.use(requireAuth, requireVerified);

  router.get('/', async (req, res) => {
    const { date } = habitListQuerySchema.parse(req.query);
    res.json(await service.listHabits(getUserId(req), date, now));
  });
  router.post('/', validateBody(createHabitInputSchema), async (req, res) => {
    res.status(201).json({ data: await service.createHabit(getUserId(req), req.body, now) });
  });
  router.patch('/:id', idParams, validateBody(updateHabitInputSchema), async (req, res) => {
    res.json({ data: await service.updateHabit(getUserId(req), idOf(req), req.body, now) });
  });
  router.delete('/:id', idParams, async (req, res) => {
    res.json({ data: await service.deleteHabit(getUserId(req), idOf(req)) });
  });
  router.post('/:id/toggle', idParams, validateBody(habitToggleInputSchema), async (req, res) => {
    res.json({ data: await service.toggleHabit(getUserId(req), idOf(req), req.body.date, now) });
  });
  return router;
}
