import type { Request, Response } from 'express';
import { monthlyReportQuerySchema } from '@hub/shared';
import { getUserId } from '../../core/middleware/auth-jwt';
import { monthlyReport } from './reports.service';
import type { Clock } from './transactions.service';

export function createReportsController(now: Clock) {
  return {
    async monthly(req: Request, res: Response): Promise<void> {
      const query = monthlyReportQuerySchema.parse(req.query);
      res.json({ data: await monthlyReport(getUserId(req), query, now) });
    },
  };
}
