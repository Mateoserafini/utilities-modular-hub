import cors from 'cors';
import express, { type Express, Router } from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env';
import { errorHandler } from './shared/middleware/error-handler';
import { notFound } from './shared/middleware/not-found';

export function createApp(): Express {
  const env = getEnv();
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ALLOWED_ORIGINS, credentials: true }));
  app.use(express.json({ limit: '100kb' }));

  const api = Router();
  if (env.NODE_ENV === 'test') {
    api.post('/__echo', (req, res) => {
      res.json({ data: req.body });
    });
  }
  app.use('/api/v1', api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
