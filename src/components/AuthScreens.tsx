import { useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, AtSign, CheckCircle2 } from 'lucide-react';
import { buildUsernameSuggestions } from '../utils/liquid';
import { validateUsername } from '../utils/logic';
import { Button, TextField } from './ui';

interface UsernameProps {
  initialUsername: string;
  onContinue: (cleanUsername: string) => void;
  onBack: () => void;
}

export function UsernameScreen({ initialUsername, onContinue, onBack }: UsernameProps) {
  const [value, setValue] = useState(initialUsername);
  const [error, setError] = useState('');

  const liveCheck = useMemo(() => validateUsername(value), [value]);
  const suggestions = useMemo(
    () => buildUsernameSuggestions(initialUsername || 'campus'),
    [initialUsername]
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const check = validateUsername(value);
    if (!check.valid) {
      setError(check.error ?? 'Invalid username.');
      return;
    }
    setError('');
    onContinue(check.clean);
  };

  return (
    <div className="ambient-canvas flex min-h-full w-full items-center justify-center px-5 py-12">
      <div className="content-grouped-card animate-sheet w-full max-w-[420px] p-6 sm:p-8">
        <Button
          variant="ghost"
          size="sm"
          onClick={onBack}
          className="-ms-2 mb-4"
          leadingIcon={<ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />}
        >
          Back
        </Button>

        <div className="mb-6">
          <h1 className="m-0 text-[24px] font-bold tracking-[-0.025em] text-[var(--label)]">
            Claim your username
          </h1>
          <p className="m-0 mt-1.5 text-[13.5px] leading-snug text-[var(--label-secondary)]">
            People use your handle to find you and start encrypted chats.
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

          {value.trim().length > 0 && liveCheck.valid && !error && (
            <div className="flex items-center gap-2 rounded-[12px] border border-[var(--success)]/25 bg-[var(--success-soft)] px-3 py-2 text-[12.5px] font-medium text-[var(--success)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="font-mono-tabular">@{liveCheck.clean}</span>
              <span>looks good</span>
            </div>
          )}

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

          <Button type="submit" variant="primary" size="lg" fullWidth className="mt-1">
            Save username
          </Button>
        </form>
      </div>
    </div>
  );
}
