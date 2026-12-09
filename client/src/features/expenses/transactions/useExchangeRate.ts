import { useQuery } from '@tanstack/react-query';
import { exchangeRateResponseSchema, type RatePair } from '@hub/shared';
import { apiRequest } from '../../../shared/api/http';

export function useExchangeRate(pair: RatePair | null) {
  return useQuery({
    queryKey: ['exchange-rate', pair?.from, pair?.to, pair?.type],
    enabled: pair !== null,
    retry: false,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const params = new URLSearchParams({ from: pair!.from, to: pair!.to, type: pair!.type });
      return (
        await apiRequest(`/api/v1/exchange-rates?${params}`, { schema: exchangeRateResponseSchema })
      ).data;
    },
  });
}
