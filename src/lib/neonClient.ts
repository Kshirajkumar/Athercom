import { createClient } from '@neondatabase/neon-js';
import { createInternalNeonAuth } from '@neondatabase/neon-js/auth';
import { BetterAuthReactAdapter } from '@neondatabase/neon-js/auth/react/adapters';

interface RuntimeNeonEndpoints {
  neonAuthUrl: string;
  neonDataApiUrl: string;
}

const endpoints: RuntimeNeonEndpoints = {
  neonAuthUrl: (
    (import.meta.env.VITE_NEON_AUTH_URL as string | undefined) ||
    (import.meta.env.VITE_NEON_AUTH_BASE_URL as string | undefined) ||
    ''
  )
    .trim()
    .replace(/\\/+$/, ''),
  neonDataApiUrl: ((import.meta.env.VITE_NEON_DATA_API_URL as string | undefined) || '')
    .trim()
    .replace(/\\/+$/, ''),
};

function buildNeonAuth(url: string) {
  return createInternalNeonAuth(url, {
    adapter: BetterAuthReactAdapter(),
  });
}

function buildNeonDataApi(authUrl: string, dataApiUrl: string) {
  return createClient({
    auth: {
      url: authUrl,
      adapter: BetterAuthReactAdapter(),
    },
    dataApi: {
      url: dataApiUrl,
    },
  });
}

let authCacheKey = '';
let cachedAuth: ReturnType<typeof buildNeonAuth> | null = null;

let dataApiCacheKey = '';
let cachedDataApi: ReturnType<typeof buildNeonDataApi> | null = null;

export function configureNeonClient(next: {
  neonAuthUrl?: string | null;
  neonDataApiUrl?: string | null;
}): void {
  const nextAuth = (next.neonAuthUrl || endpoints.neonAuthUrl || '').trim().replace(/\\/+$/, '');
  const nextDataApi = (next.neonDataApiUrl || endpoints.neonDataApiUrl || '')
    .trim()
    .replace(/\\/+$/, '');
  endpoints.neonAuthUrl = nextAuth;
  endpoints.neonDataApiUrl = nextDataApi;
}

export function getNeonAuthEndpoint(): string {
  return endpoints.neonAuthUrl;
}

export function getNeonDataApiEndpoint(): string {
  return endpoints.neonDataApiUrl;
}

export function isNeonAuthConfigured(): boolean {
  return Boolean(endpoints.neonAuthUrl);
}

export function isNeonDataApiConfigured(): boolean {
  return Boolean(endpoints.neonAuthUrl && endpoints.neonDataApiUrl);
}

export function getNeonAuth() {
  if (!endpoints.neonAuthUrl) return null;
  if (!cachedAuth || authCacheKey !== endpoints.neonAuthUrl) {
    authCacheKey = endpoints.neonAuthUrl;
    cachedAuth = buildNeonAuth(endpoints.neonAuthUrl);
  }
  return cachedAuth;
}

export function getNeonDataApi() {
  if (!endpoints.neonAuthUrl || !endpoints.neonDataApiUrl) return null;
  const key = `${endpoints.neonAuthUrl}|${endpoints.neonDataApiUrl}`;
  if (!cachedDataApi || dataApiCacheKey !== key) {
    dataApiCacheKey = key;
    cachedDataApi = buildNeonDataApi(endpoints.neonAuthUrl, endpoints.neonDataApiUrl);
  }
  return cachedDataApi;
}

export async function neonGetJwtToken(): Promise<string | null> {
  const auth = getNeonAuth();
  if (!auth) return null;
  try {
    const token = await auth.getJWTToken();
    return token || null;
  } catch {
    return null;
  }
}

export async function neonSignInEmail(email: string, password: string): Promise<string> {
  const auth = getNeonAuth();
  if (!auth) throw new Error('Neon Auth is not configured.');
  const res = await auth.adapter.signIn.email({ email, password });
  if (res?.error) {
    throw new Error(res.error.message || 'Incorrect email or password.');
  }
  const token = await auth.getJWTToken();
  if (!token) {
    throw new Error('Signed in, but could not obtain Neon Auth JWT.');
  }
  return token;
}

export async function neonSignUpEmail(
  email: string,
  password: string,
  name: string
): Promise<void> {
  const auth = getNeonAuth();
  if (!auth) throw new Error('Neon Auth is not configured.');
  const result = await auth.adapter.signUp.email({ email, password, name });
  if (result?.error) {
    const message = result.error.message || '';
    if (!/already|exist|registered/i.test(message)) {
      throw new Error(message || 'Could not create your account.');
    }
    // Existing unverified account: resend using the public Neon SDK auth client.
    const client = getNeonDataApi();
    if (!client) throw new Error('Neon Auth or Data API is not configured.');
    const resend = await client.auth.emailOtp.sendVerificationOtp({
      email,
      type: 'email-verification',
    });
    if (resend?.error) {
      throw new Error(resend.error.message || 'Could not send a verification code.');
    }
  }
}

export async function neonVerifyEmailOtp(
  email: string,
  otp: string,
  password: string
): Promise<string> {
  const client = getNeonDataApi();
  if (!client) throw new Error('Neon Auth or Data API is not configured.');

  // Email OTP methods are exposed on the public Neon SDK client's auth namespace,
  // not on createInternalNeonAuth(). Calling auth.emailOtp on the internal
  // Better Auth adapter causes "Cannot read properties of undefined".
  const result = await client.auth.emailOtp.verifyEmail({ email, otp });
  if (result?.error) {
    throw new Error(result.error.message || 'The verification code is invalid or expired.');
  }

  // Verification completes first; password sign-in then establishes the app session.
  return neonSignInEmail(email, password);
}

export async function neonResendEmailVerification(email: string): Promise<void> {
  const client = getNeonDataApi();
  if (!client) throw new Error('Neon Auth or Data API is not configured.');
  const result = await client.auth.emailOtp.sendVerificationOtp({
    email,
    type: 'email-verification',
  });
  if (result?.error) {
    throw new Error(result.error.message || 'Could not resend the verification code.');
  }
}

export async function neonSignInWithGoogle(): Promise<void> {
  const auth = getNeonAuth();
  if (!auth) throw new Error('Neon Auth is not configured.');
  const callbackURL =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${window.location.search}`
      : undefined;
  const res = await auth.adapter.signIn.social({
    provider: 'google',
    callbackURL,
  });
  if (res && typeof res === 'object' && 'error' in res && res.error) {
    const msg =
      typeof (res.error as { message?: string }).message === 'string'
        ? (res.error as { message: string }).message
        : 'Google sign-in could not be started.';
    throw new Error(msg);
  }
  const maybeData =
    res && typeof res === 'object' && 'data' in res
      ? (res.data as { url?: string; redirect?: boolean } | null)
      : null;
  if (maybeData?.url && typeof window !== 'undefined') {
    window.location.assign(maybeData.url);
  }
}

export async function neonSignOut(): Promise<void> {
  const auth = getNeonAuth();
  if (!auth) return;
  try {
    await auth.adapter.signOut();
  } catch {
    // Clear local session regardless
  }
}
