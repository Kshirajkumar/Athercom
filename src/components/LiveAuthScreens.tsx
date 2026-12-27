import { useState, type FormEvent } from 'react';
import { Lock, Moon, ShieldCheck, Sun, Users, WifiOff } from 'lucide-react';
import { MOOD_PRESETS, type MoodId } from '../utils/liquid';
import { validateEmail } from '../utils/logic';
import { isUnauthorizedDomainError } from '../utils/qrInvite';
import { PWAInstallButton } from './PWAInstallButton';
import { Alert, Avatar, Button, SegmentedControl, TextField } from './ui';

interface LiveSignInProps {
  busy: boolean;
  error: string;
  inviteHint?: string | null;
  onEmailSignIn: (email: string, password: string) => void;
  onEmailSignUp: (email: string, password: string, displayName: string) => void;
  onGoogleSignIn: () => void;
  onToggleTheme: () => void;
  isDark: boolean;
  mood: MoodId;
  onChangeMood: (mood: MoodId) => void;
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function LiveSignInScreen({
  busy,
  error,
  inviteHint,
  onEmailSignIn,
  onEmailSignUp,
  onGoogleSignIn,
  onToggleTheme,
  isDark,
  mood,
  onChangeMood,
}: LiveSignInProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    email?: string;
    password?: string;
  }>({});

  const clearFieldError = (field: 'name' | 'email' | 'password') => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: { name?: string; email?: string; password?: string } = {};
    if (mode === 'signup' && name.trim().length < 2) {
      nextErrors.name = 'Enter your display name (at least 2 characters).';
    }
    if (!validateEmail(email)) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (password.length < 6) {
      nextErrors.password = 'Password must be at least 6 characters.';
    }
    if (nextErrors.name || nextErrors.email || nextErrors.password) {
      setFieldErrors(nextErrors);
      const firstId = nextErrors.name
        ? 'auth-name'
        : nextErrors.email
        ? 'auth-email'
        : 'auth-password';
      document.getElementById(firstId)?.focus();
      return;
    }
    setFieldErrors({});
    if (mode === 'signup') {
      onEmailSignUp(email.trim(), password, name.trim());
    } else {
      onEmailSignIn(email.trim(), password);
    }
  };

  return (
    <div className="ambient-canvas flex min-h-full w-full flex-col">
      {/* Liquid Glass floating top toolbar */}
      <header className="glass-bar sticky top-0 z-20 flex min-h-14 w-full shrink-0 items-center justify-between gap-2 border-b px-3.5 pt-[env(safe-area-inset-top)] sm:min-h-16 sm:gap-4 sm:px-8">
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <Avatar glyph="C" size="sm" variant="solid" shape="rounded" />
          <span className="truncate text-[clamp(14.5px,3.6vw,16px)] font-bold tracking-[-0.02em] text-[var(--label)]">
            Campus Chat
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <PWAInstallButton compact />

          {/* Interactive ambient mood switcher */}
          <div
            role="group"
            aria-label="Ambient lighting mood"
            className="hidden items-center gap-2 rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg)] px-2.5 py-1.5 shadow-[var(--glass-highlight)] sm:flex"
          >
            {MOOD_PRESETS.map((preset) => {
              const active = mood === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.label}
                  aria-label={`${preset.label} lighting mood`}
                  aria-pressed={active}
                  onClick={() => onChangeMood(preset.id)}
                  className={`h-4 w-4 rounded-full transition-transform duration-200 cursor-pointer hover:scale-110 ${
                    active
                      ? 'ring-2 ring-[var(--label)]/70 ring-offset-2 ring-offset-[var(--mood-bg)]'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ background: preset.swatch }}
                />
              );
            })}
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            leadingIcon={
              isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />
            }
          >
            <span>{isDark ? 'Light' : 'Dark'}</span>
          </Button>
        </div>
      </header>

      {/* Main split workspace */}
      <div className="safe-px mx-auto flex w-full max-w-[1060px] flex-1 items-center justify-center px-3.5 py-6 sm:px-8 sm:py-10 lg:py-16">
        <div className="grid w-full items-center gap-10 lg:grid-cols-[1.15fr_412px] lg:gap-16">
          {/* Editorial left column (desktop) */}
          <div className="hidden flex-col gap-8 lg:flex">
            <div className="flex flex-col gap-4">
              <p className="m-0 text-[13px] font-semibold tracking-[0.02em] text-[var(--accent-text)]">
                Real-time campus messaging
              </p>
              <h1 className="m-0 max-w-[18ch] text-[clamp(30px,3.2vw,44px)] leading-[1.08] font-bold tracking-[-0.03em] text-[var(--label)] [text-wrap:balance]">
                One luminous place for study groups, rooms, and direct chats.
              </h1>
              <p className="m-0 max-w-[468px] text-[15px] leading-[1.6] text-[var(--label-secondary)] [text-wrap:pretty]">
                Frosted Liquid Glass optics with device-level encryption for 1:1 threads, modulated voice notes, synced rooms, and live games.
              </p>
            </div>

            <div className="content-inset-group flex max-w-[468px] flex-col divide-y divide-[var(--separator)] overflow-hidden">
              <div className="flex items-start gap-3.5 p-4">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent-text)] ring-1 ring-white/25">
                  <Lock className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                </div>
                <div>
                  <div className="text-[14.5px] font-semibold text-[var(--label)]">
                    End-to-end encrypted direct chats
                  </div>
                  <div className="mt-0.5 text-[13px] leading-snug text-[var(--label-secondary)]">
                    ECDH P-256 key exchange with AES-GCM-256 encryption before messages sync.
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3.5 p-4">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent-text)] ring-1 ring-white/25">
                  <Users className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                </div>
                <div>
                  <div className="text-[14.5px] font-semibold text-[var(--label)]">
                    Moderated groups, rooms, and events
                  </div>
                  <div className="mt-0.5 text-[13px] leading-snug text-[var(--label-secondary)]">
                    Role controls, pinned announcements, watch parties, and RSVPs in one workspace.
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3.5 p-4">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent-text)] ring-1 ring-white/25">
                  <WifiOff className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                </div>
                <div>
                  <div className="text-[14.5px] font-semibold text-[var(--label)]">
                    Offline-first reading cache
                  </div>
                  <div className="mt-0.5 text-[13px] leading-snug text-[var(--label-secondary)]">
                    Review previous threads, notes, and contacts even when campus Wi-Fi drops.
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Luminous Liquid Glass auth card */}
          <div className="content-grouped-card animate-sheet mx-auto w-full max-w-[412px] p-4 min-[360px]:p-6 sm:p-8">
            <div className="mb-5 sm:mb-6">
              {inviteHint && (
                <div className="mb-3.5 rounded-[12px] border border-[var(--accent-text)]/30 bg-[var(--accent-soft)] px-3.5 py-2.5 text-[12.5px] font-medium leading-snug text-[var(--accent-text)]">
                  {inviteHint}
                </div>
              )}
              <h2 className="m-0 text-[clamp(20px,5.2vw,24px)] leading-tight font-bold tracking-[-0.025em] text-[var(--label)]">
                {mode === 'login' ? 'Sign in to Campus Chat' : 'Create your account'}
              </h2>
              <p className="m-0 mt-1.5 text-[13.5px] leading-snug text-[var(--label-secondary)]">
                {mode === 'login'
                  ? 'Use your Google account or campus email to continue.'
                  : 'Set up your profile to message peers and join rooms.'}
              </p>
            </div>

            <Button
              variant="secondary"
              size="lg"
              fullWidth
              disabled={busy}
              onClick={onGoogleSignIn}
              leadingIcon={<GoogleMark />}
            >
              Continue with Google
            </Button>

            <div className="my-5 flex items-center gap-3 text-[12px] text-[var(--label-tertiary)]">
              <span className="h-px flex-1 bg-[var(--separator)]" />
              <span>or continue with email</span>
              <span className="h-px flex-1 bg-[var(--separator)]" />
            </div>

            <div className="mb-4">
              <SegmentedControl
                ariaLabel="Authentication mode"
                value={mode}
                onChange={(next) => {
                  setMode(next);
                  setFieldErrors({});
                }}
                options={[
                  { value: 'login', label: 'Log in' },
                  { value: 'signup', label: 'Create account' },
                ]}
              />
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-3.5" noValidate>
              {mode === 'signup' && (
                <TextField
                  id="auth-name"
                  label="Display name"
                  type="text"
                  required
                  autoComplete="name"
                  placeholder="Alex Rivera"
                  error={fieldErrors.name}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearFieldError('name');
                  }}
                />
              )}

              <TextField
                id="auth-email"
                label="Email address"
                type="email"
                required
                autoComplete="email"
                placeholder="you@campus.edu"
                error={fieldErrors.email}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearFieldError('email');
                }}
              />

              <TextField
                id="auth-password"
                label="Password"
                type="password"
                required
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder="At least 6 characters"
                error={fieldErrors.password}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearFieldError('password');
                }}
              />

              {error && (
                <div className="flex flex-col gap-2">
                  <Alert tone="danger">{error}</Alert>
                  {isUnauthorizedDomainError(error) && typeof window !== 'undefined' && (
                    <p className="m-0 px-1 text-[12px] leading-snug text-[var(--label-secondary)]">
                      Domain to add:{' '}
                      <span className="font-mono-tabular font-semibold text-[var(--label)]">
                        {window.location.hostname}
                      </span>
                    </p>
                  )}
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                loading={busy}
                className="mt-1"
              >
                {mode === 'login' ? 'Sign in with email' : 'Create account'}
              </Button>
            </form>

            {/* Mobile mood dots inside card footer */}
            <div className="mt-5 flex items-center justify-between border-t border-[var(--separator)] pt-4 sm:hidden">
              <span className="text-[12px] text-[var(--label-secondary)]">Mood lighting</span>
              <div role="group" aria-label="Ambient lighting mood" className="flex items-center gap-2">
                {MOOD_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-label={`${preset.label} lighting mood`}
                    aria-pressed={mood === preset.id}
                    onClick={() => onChangeMood(preset.id)}
                    className={`h-5 w-5 rounded-full cursor-pointer ${
                      mood === preset.id ? 'ring-2 ring-[var(--label)]/60' : 'opacity-75'
                    }`}
                    style={{ background: preset.swatch }}
                  />
                ))}
              </div>
            </div>

            <div className="mt-4 hidden items-center justify-center gap-1.5 border-t border-[var(--separator)] pt-4 text-[12px] text-[var(--label-secondary)] sm:flex">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Private 1:1 messages are encrypted on your device.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
