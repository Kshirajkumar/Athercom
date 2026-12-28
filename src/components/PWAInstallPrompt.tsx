import { useEffect, useState } from 'react';
import { Download, ShieldCheck, X } from 'lucide-react';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISSED_KEY = 'campus_chat_install_prompt_dismissed_at';
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/**
 * A native-feeling install invitation. Chrome controls the actual install UI;
 * this component only stores the browser-provided beforeinstallprompt event
 * and asks Chrome to display its official install sheet after user consent.
 */
export function PWAInstallPrompt() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;

    let timer = 0;
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as InstallPromptEvent;
      setInstallEvent(promptEvent);

      let dismissedAt = 0;
      try {
        dismissedAt = Number(localStorage.getItem(DISMISSED_KEY) || 0);
      } catch {
        // Storage can be unavailable in private browsing.
      }
      if (dismissedAt && Date.now() - dismissedAt < SNOOZE_MS) return;

      timer = window.setTimeout(() => setVisible(true), 2400);
    };

    const onInstalled = () => {
      setVisible(false);
      setInstallEvent(null);
      try {
        localStorage.removeItem(DISMISSED_KEY);
      } catch {
        // Ignore storage restrictions.
      }
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    } catch {
      // The prompt remains dismissed for this mounted session.
    }
  };

  const install = async () => {
    if (!installEvent || busy) return;
    setBusy(true);
    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      setInstallEvent(null);
      setVisible(false);
      if (choice.outcome === 'dismissed') {
        try {
          localStorage.setItem(DISMISSED_KEY, String(Date.now()));
        } catch {
          // Ignore storage restrictions.
        }
      }
    } catch {
      setVisible(false);
    } finally {
      setBusy(false);
    }
  };

  if (!visible || !installEvent || isStandalone()) return null;

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-slate-950/55 p-3 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur-md sm:items-center sm:p-5" role="presentation">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-install-title"
        aria-describedby="pwa-install-description"
        className="glass-sheet animate-sheet relative w-full max-w-[420px] overflow-hidden rounded-[28px] p-5 shadow-2xl sm:p-6"
      >
        <div className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full bg-[var(--accent)]/20 blur-3xl" />
        <button
          type="button"
          aria-label="Not now"
          onClick={dismiss}
          className="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-full border border-[var(--separator)] bg-[var(--glass-bg)] text-[var(--label-secondary)] transition hover:bg-[var(--fill-hover)]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative flex flex-col items-center text-center">
          <div className="mb-4 grid h-16 w-16 place-items-center rounded-[21px] border border-[var(--glass-border)] bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow-[0_12px_32px_rgba(0,102,204,0.35)]">
            <span className="text-[27px] font-black tracking-tight">C</span>
          </div>
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/20 bg-[var(--accent-soft)] px-3 py-1 text-[11px] font-semibold tracking-wide text-[var(--accent-text)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            YOUR CAMPUS, ONE TAP AWAY
          </div>
          <h2 id="pwa-install-title" className="m-0 text-[23px] font-bold tracking-[-0.035em] text-[var(--label)]">
            Install Campus Chat
          </h2>
          <p id="pwa-install-description" className="mb-5 mt-2 max-w-[320px] text-[13.5px] leading-relaxed text-[var(--label-secondary)]">
            Add the app to your home screen for a cleaner, full-screen experience and faster access to your chats.
          </p>

          <div className="mb-5 grid w-full grid-cols-3 gap-2">
            {[
              ['One tap', 'Open instantly'],
              ['Full screen', 'Less browser UI'],
              ['App feel', 'Home screen icon'],
            ].map(([title, detail]) => (
              <div key={title} className="rounded-2xl border border-[var(--separator)] bg-[var(--glass-bg)] px-2 py-3">
                <p className="m-0 text-[11px] font-bold text-[var(--label)]">{title}</p>
                <p className="m-0 mt-1 text-[10px] leading-tight text-[var(--label-secondary)]">{detail}</p>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={install}
            disabled={busy}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent-fill)] px-4 text-[14px] font-semibold text-white shadow-[0_10px_28px_rgba(0,102,204,0.28)] transition duration-200 hover:-translate-y-0.5 hover:bg-[var(--accent-fill-hover)] active:translate-y-0 disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            {busy ? 'Opening install…' : 'Install app'}
          </button>
          <button
            type="button"
            onClick={dismiss}
            className="mt-2 min-h-10 w-full rounded-xl px-4 text-[13px] font-medium text-[var(--label-secondary)] transition hover:bg-[var(--fill-hover)]"
          >
            Maybe later
          </button>
          <p className="mb-0 mt-2 text-[10.5px] text-[var(--label-tertiary)]">
            You can install it anytime from your browser menu.
          </p>
        </div>
      </section>
    </div>
  );
}
