import { Router } from 'express';
import { z } from 'zod';
import { createCategoryInputSchema, updateCategoryInputSchema } from '@hub/shared';
import { requireAuth } from '../../shared/middleware/auth-jwt';
import { validateBody, validateParams } from '../../shared/middleware/validate';
import * as categories from './categories.controller';

const idParams = validateParams(z.object({ id: z.uuid({ message: 'Id inválido.' }) }));

export function createExpensesRouter(): Router {
  const router = Router();
  router.use(requireAuth);
  router.get('/categories', categories.list);
  router.post('/categories', validateBody(createCategoryInputSchema), categories.create);
  router.patch(
    '/categories/:id',
    idParams,
    validateBody(updateCategoryInputSchema),
    categories.update,
  );
  router.delete('/categories/:id', idParams, categories.remove);
  return router;
}
