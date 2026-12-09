import type { Request, Response } from 'express';
import { transactionListQuerySchema } from '@hub/shared';
import { getUserId } from '../../shared/middleware/auth-jwt';
import type { RateFetcher } from '../exchange-rates/dolar-api';
import * as service from './transactions.service';

const idOf = (req: Request) => String(req.params.id);

export function createTransactionsController(now: service.Clock, fetcher: RateFetcher) {
  return {
    async list(req: Request, res: Response): Promise<void> {
      const query = transactionListQuerySchema.parse(req.query);
      res.json(await service.listTransactions(getUserId(req), query, now));
    },
    async create(req: Request, res: Response): Promise<void> {
      const data = await service.createTransaction(getUserId(req), req.body, now, fetcher);
      res.status(201).json({ data });
    },
    async update(req: Request, res: Response): Promise<void> {
      const data = await service.updateTransaction(
        getUserId(req),
        idOf(req),
        req.body,
        now,
        fetcher,
      );
      res.json({ data });
    },
    async remove(req: Request, res: Response): Promise<void> {
      await service.deleteTransaction(getUserId(req), idOf(req));
      res.status(204).end();
    },
  };
}
