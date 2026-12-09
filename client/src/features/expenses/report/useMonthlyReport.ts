import { useQuery } from '@tanstack/react-query';
import { monthlyReportResponseSchema } from '@hub/shared';
import { apiRequest } from '../../../shared/api/http';

export function useMonthlyReport(month: string) {
  return useQuery({
    // Bajo ['expenses']: se invalida con cualquier alta, edición o borrado de movimientos.
    queryKey: ['expenses', 'report', month],
    queryFn: async () => {
      const params = new URLSearchParams({ month });
      return (
        await apiRequest(`/api/v1/expenses/reports/monthly?${params}`, {
          schema: monthlyReportResponseSchema,
        })
      ).data;
    },
  });
}
