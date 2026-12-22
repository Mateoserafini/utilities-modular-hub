import { Router } from 'express';
import { z } from 'zod';
import {
  createCategoryInputSchema,
  createTransactionInputSchema,
  updateCategoryInputSchema,
  updateTransactionInputSchema,
} from '@hub/shared';
import { requireAuth } from '../../core/middleware/auth-jwt';
import { requireVerified } from '../../core/middleware/require-verified';
import { validateBody, validateParams } from '../../core/middleware/validate';
import * as categories from './categories.controller';
import { createReportsController } from './reports.controller';
import { createTransactionsController } from './transactions.controller';
import type { RateFetcher } from '../exchange-rates/dolar-api';
import type { Clock } from './transactions.service';

const idParams = validateParams(z.object({ id: z.uuid({ message: 'Id inválido.' }) }));

export function createExpensesRouter(options: { now: Clock; rateFetcher: RateFetcher }): Router {
  const router = Router();
  const transactions = createTransactionsController(options.now, options.rateFetcher);
  const reports = createReportsController(options.now);
  router.use(requireAuth, requireVerified);

  router.get('/categories', categories.list);
  router.post('/categories', validateBody(createCategoryInputSchema), categories.create);
  router.patch(
    '/categories/:id',
    idParams,
    validateBody(updateCategoryInputSchema),
    categories.update,
  );
  router.delete('/categories/:id', idParams, categories.remove);

  router.get('/transactions', transactions.list);
  router.post('/transactions', validateBody(createTransactionInputSchema), transactions.create);
  router.patch(
    '/transactions/:id',
    idParams,
    validateBody(updateTransactionInputSchema),
    transactions.update,
  );
  router.delete('/transactions/:id', idParams, transactions.remove);
  router.get('/reports/monthly', reports.monthly);
  return router;
}
