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
    .replace(/\/+$/, ''),
  neonDataApiUrl: ((import.meta.env.VITE_NEON_DATA_API_URL as string | undefined) || '')
    .trim()
    .replace(/\/+$/, ''),
};

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === 'object') {
    const candidate = error as { message?: unknown; error?: { message?: unknown } };
    if (typeof candidate.message === 'string') return candidate.message;
    if (typeof candidate.error?.message === 'string') return candidate.error.message;
  }
  return '';
}

function normalizeNeonAuthError(error: unknown, fallback: string): Error {
  const message = getErrorMessage(error);
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(message)) {
    return new Error(
      'Cannot reach Neon Auth from this deployment. Check the deployed site origin, Neon Auth trusted domains, and browser network connectivity, then retry.'
    );
  }
  return new Error(message || fallback);
}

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
  const nextAuth = (next.neonAuthUrl || endpoints.neonAuthUrl || '').trim().replace(/\/+$/, '');
  const nextDataApi = (next.neonDataApiUrl || endpoints.neonDataApiUrl || '')
    .trim()
    .replace(/\/+$/, '');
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
  const client = getNeonDataApi();
  const auth = getNeonAuth();
  if (!client || !auth) throw new Error('Neon Auth is not configured. Check the public Auth and Data API URLs.');

  try {
    await client.auth.signIn.email({ email: email.trim().toLowerCase(), password });
    const token = await auth.getJWTToken();
    if (!token) throw new Error('Sign-in succeeded, but Neon Auth did not return a session token.');
    return token;
  } catch (error) {
    throw normalizeNeonAuthError(error, 'Sign-in failed. Please check your credentials and try again.');
  }
}

export async function neonSignUpEmail(
  email: string,
  password: string,
  name: string
): Promise<void> {
  const client = getNeonDataApi();
  if (!client) throw new Error('Neon Auth or Data API is not configured. Check the public Auth and Data API URLs.');

  const normalizedEmail = email.trim().toLowerCase();
  try {
    // Use the public SDK auth API. The internal adapter is reserved for
    // session/JWT integration and is not the supported sign-up surface.
    await client.auth.signUp.email({
      email: normalizedEmail,
      password,
      name: name.trim(),
    });
  } catch (error) {
    const message = getErrorMessage(error);
    if (!/already|exist|registered|user_exists|email_taken/i.test(message)) {
      throw normalizeNeonAuthError(error, 'Account creation failed. Please try again.');
    }

    // Existing unverified accounts can request another verification OTP.
    try {
      await client.auth.emailOtp.sendVerificationOtp({
        email: normalizedEmail,
        type: 'email-verification',
      });
    } catch (resendError) {
      throw normalizeNeonAuthError(
        resendError,
        'This email may already have an account. Try signing in or request a new verification code.'
      );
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
  const client = getNeonDataApi();
  if (!client) throw new Error('Neon Auth is not configured.');
  const callbackURL =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${window.location.search}`
      : undefined;
  try {
    await client.auth.signIn.social({ provider: 'google', callbackURL });
  } catch (error) {
    throw normalizeNeonAuthError(error, 'Google sign-in could not be started.');
  }
}

export async function neonSignOut(): Promise<void> {
  const client = getNeonDataApi();
  if (!client) return;
  try {
    await client.auth.signOut();
  } catch {
    // Local app state is cleared by the caller even if remote sign-out fails.
  }
}
