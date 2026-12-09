import { Router } from 'express';
import { exchangeRateQuerySchema } from '@hub/shared';
import { requireAuth } from '../../shared/middleware/auth-jwt';
import type { RateFetcher } from './dolar-api';
import { getRate } from './exchange-rates.service';

export function createExchangeRatesRouter(options: {
  now: () => Date;
  fetcher: RateFetcher;
}): Router {
  const router = Router();
  router.use(requireAuth);
  router.get('/', async (req, res) => {
    const pair = exchangeRateQuerySchema.parse(req.query);
    res.json({ data: await getRate(pair, options.now(), options.fetcher) });
  });
  return router;
}
