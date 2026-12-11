import {
  authResponseSchema,
  type AuthResponse,
  type LoginInput,
  type RegisterInput,
  type VerifyEmailInput,
  verifyEmailResponseSchema,
} from '@hub/shared';
import { apiRequest } from '../../core/api/http';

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

export async function verifyEmail(token: string): Promise<void> {
  const body: VerifyEmailInput = { token };
  await apiRequest('/api/v1/auth/verify-email', {
    method: 'POST',
    body,
    schema: verifyEmailResponseSchema,
  });
}

export async function resendVerification(): Promise<void> {
  await apiRequest('/api/v1/auth/resend-verification', { method: 'POST' });
}
