import { Router } from 'express';
import type { HealthResponse } from '@hub/shared';

export function createHealthRouter(pingDb: () => Promise<boolean>): Router {
  const router = Router();
  router.get('/health', async (_req, res) => {
    const up = await pingDb();
    const body: HealthResponse = up
      ? { data: { status: 'ok', db: 'up' } }
      : { data: { status: 'degraded', db: 'down' } };
    res.status(up ? 200 : 503).json(body);
  });
  return router;
}
