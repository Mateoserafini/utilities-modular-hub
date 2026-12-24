import type { MonthlyReport } from '@hub/shared';
import { signOf } from '../groups/labels';

/** Si el mes tiene algún movimiento, también de otra moneda base. */
export const hasMovement = (report: MonthlyReport) =>
  report.excludedCount > 0 || signOf(report.income) !== 0 || signOf(report.expense) !== 0;
