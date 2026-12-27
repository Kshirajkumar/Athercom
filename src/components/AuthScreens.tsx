import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, AtSign, CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { checkUsernameAvailabilityDb } from '../firebase/service';
import { buildUsernameSuggestions } from '../utils/liquid';
import { validateUsername } from '../utils/logic';
import { Alert, Button, TextField } from './ui';

interface UsernameProps {
  initialUsername: string;
  uid: string;
  isOnboarding?: boolean;
  onContinue: (cleanUsername: string) => Promise<void> | void;
  onBack: () => void;
}

type AvailState = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

export function UsernameScreen({
  initialUsername,
  uid,
  isOnboarding = false,
  onContinue,
  onBack,
}: UsernameProps) {
  const [value, setValue] = useState(initialUsername);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [availState, setAvailState] = useState<AvailState>('idle');

  const liveCheck = useMemo(() => validateUsername(value), [value]);
  const suggestions = useMemo(
    () => buildUsernameSuggestions(initialUsername || 'campus'),
    [initialUsername]
  );

  // Live debounced Firestore DB check against /usernames/{handle}
  useEffect(() => {
    const trimmed = value.trim();
    if (!trimmed) {
      setAvailState('idle');
      return;
    }
    if (!liveCheck.valid) {
      setAvailState('invalid');
      return;
    }
    let cancelled = false;
    setAvailState('checking');
    const timer = window.setTimeout(() => {
      checkUsernameAvailabilityDb(liveCheck.clean, uid)
        .then((res) => {
          if (cancelled) return;
          setAvailState(res.available ? 'available' : 'taken');
        })
        .catch(() => {
          if (!cancelled) setAvailState('idle');
        });
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value, liveCheck.valid, liveCheck.clean, uid]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const check = validateUsername(value);
    if (!check.valid) {
      setError(check.error ?? 'Invalid username.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const res = await checkUsernameAvailabilityDb(check.clean, uid);
      if (!res.available) {
        setAvailState('taken');
        setError(`@${check.clean} is already taken. Try another handle or pick a suggestion below.`);
        return;
      }
      await onContinue(check.clean);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save username.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ambient-canvas flex min-h-full w-full items-center justify-center px-5 py-12">
      <div className="content-grouped-card animate-sheet w-full max-w-[420px] p-5 min-[360px]:p-6 sm:p-8">
        {!isOnboarding && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="-ms-2 mb-4"
            leadingIcon={<ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />}
          >
            Back
          </Button>
        )}

        <div className="mb-6">
          <h1 className="m-0 text-[24px] font-bold tracking-[-0.025em] text-[var(--label)]">
            {isOnboarding ? 'Choose your username' : 'Claim your username'}
          </h1>
          <p className="m-0 mt-1.5 text-[13.5px] leading-snug text-[var(--label-secondary)]">
            {isOnboarding
              ? 'Welcome! Pick a unique @username so friends can find and message you.'
              : 'People use your handle to find you and start encrypted chats.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <TextField
            id="username-field"
            label="Username"
            type="text"
            mono
            required
            autoComplete="username"
            placeholder="your_handle"
            leadingIcon={<AtSign className="h-4 w-4" aria-hidden="true" />}
            hint="3 to 20 letters, numbers, or underscores."
            error={error || undefined}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError('');
            }}
          />

          {availState === 'checking' && (
            <div className="flex items-center gap-2 rounded-[12px] border border-[var(--separator)] bg-[var(--glass-bg)] px-3 py-2 text-[12.5px] font-medium text-[var(--label-secondary)]">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
              <span>Checking availability in database...</span>
            </div>
          )}

          {availState === 'available' && liveCheck.valid && !error && (
            <div className="flex items-center gap-2 rounded-[12px] border border-[var(--success)]/25 bg-[var(--success-soft)] px-3 py-2 text-[12.5px] font-medium text-[var(--success)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="font-mono-tabular">@{liveCheck.clean}</span>
              <span>is available</span>
            </div>
          )}

          {availState === 'taken' && !error && (
            <div className="flex items-center gap-2 rounded-[12px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-3 py-2 text-[12.5px] font-medium text-[var(--danger)]">
              <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="font-mono-tabular">@{liveCheck.clean}</span>
              <span>is already taken</span>
            </div>
          )}

          {error && <Alert tone="danger">{error}</Alert>}

          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-[var(--label-secondary)]">
              Suggestions
            </span>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => {
                    setValue(sug);
                    setError('');
                  }}
                  className="btn-secondary rounded-full px-3 py-1 font-mono-tabular text-[12px] font-medium cursor-pointer"
                >
                  @{sug}
                </button>
              ))}
            </div>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={saving}
            disabled={availState === 'taken' || !liveCheck.valid}
            className="mt-1"
          >
            {isOnboarding ? 'Save & continue' : 'Save username'}
          </Button>

          {isOnboarding && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              fullWidth
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await onContinue(initialUsername);
                } finally {
                  setSaving(false);
                }
              }}
            >
              Keep @{initialUsername} for now
            </Button>
          )}
        </form>
      </div>
    </div>
  );
}
