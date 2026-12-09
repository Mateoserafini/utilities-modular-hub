import {
  authResponseSchema,
  type AuthResponse,
  type LoginInput,
  type RegisterInput,
} from '@hub/shared';
import { apiRequest } from '../../shared/api/http';

export type SessionData = AuthResponse['data'];

export async function login(input: LoginInput): Promise<SessionData> {
  const res = await apiRequest('/api/v1/auth/login', {
    method: 'POST',
    body: input,
    schema: authResponseSchema,
  });
  return res.data;
}

export async function register(input: RegisterInput): Promise<SessionData> {
  const res = await apiRequest('/api/v1/auth/register', {
    method: 'POST',
    body: input,
    schema: authResponseSchema,
  });
  return res.data;
}

export async function logout(): Promise<void> {
  await apiRequest('/api/v1/auth/logout', { method: 'POST' });
}

export async function loginWithGoogle(input: {
  idToken: string;
  timezone?: string;
}): Promise<SessionData> {
  const res = await apiRequest('/api/v1/auth/google', {
    method: 'POST',
    body: input,
    schema: authResponseSchema,
  });
  return res.data;
}
