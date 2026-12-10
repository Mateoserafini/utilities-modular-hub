import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { unmatchedRequests } from './api-mock';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  const unmatched = unmatchedRequests.splice(0);
  if (unmatched.length > 0) throw new Error(unmatched.join('\n'));
});
