import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { BrowserRouter } from 'react-router';
import { ErrorBoundary } from '../core/components/ErrorBoundary';
import { AuthProvider } from './auth/AuthProvider';
import { AppRoutes } from './AppRoutes';
import { UpdatePrompt } from './pwa/UpdatePrompt';
import { ThemeSync } from './shell/ThemeSync';

export function App({ retry = 1 }: { retry?: number | false } = {}) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry } } }),
  );
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ThemeSync />
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
          <UpdatePrompt />
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
