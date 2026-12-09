import { Router } from 'express';
import { z } from 'zod';
import { moduleKeySchema, moduleToggleSchema, updateMeInputSchema } from '@hub/shared';
import { requireAuth } from '../../shared/middleware/auth-jwt';
import { validateBody, validateParams } from '../../shared/middleware/validate';
import * as controller from './users.controller';

export function createUsersRouter(): Router {
  const router = Router();
  router.use(requireAuth);
  router.get('/me', controller.getMe);
  router.patch('/me', validateBody(updateMeInputSchema), controller.updateMe);
  router.patch(
    '/me/modules/:moduleKey',
    validateParams(z.object({ moduleKey: moduleKeySchema })),
    validateBody(moduleToggleSchema),
    controller.toggleModule,
  );
  return router;
}
