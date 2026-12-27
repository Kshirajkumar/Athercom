import { useEffect, useState } from 'react';
import { Download, Share } from 'lucide-react';
import { Button, Dialog } from './ui';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

/**
 * Tracks PWA installability (`beforeinstallprompt`), standalone installed state, and iOS fallback.
 */
export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

interface PWAInstallButtonProps {
  compact?: boolean;
  fullWidth?: boolean;
}

/**
 * Native-feeling Liquid Glass install button for Android/Desktop PWAs with iOS Safari guidance.
 * Automatically hides itself when already running in standalone mode.
 */
export function PWAInstallButton({ compact = false, fullWidth = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <Button
        variant="tinted"
        size={compact ? 'sm' : 'md'}
        fullWidth={fullWidth}
        onClick={() => {
          install().catch(() => {});
        }}
        leadingIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
        aria-label="Install Campus Chat app"
      >
        <span>{compact ? 'Install' : 'Install app'}</span>
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button
          variant="tinted"
          size={compact ? 'sm' : 'md'}
          fullWidth={fullWidth}
          onClick={() => setShowIOSGuide(true)}
          leadingIcon={<Share className="h-3.5 w-3.5" aria-hidden="true" />}
          aria-label="Install on iPhone or iPad"
        >
          <span>{compact ? 'Install' : 'Add to home screen'}</span>
        </Button>

        <Dialog
          open={showIOSGuide}
          title="Install Campus Chat"
          description="Add Campus Chat to your home screen for a full-screen app experience."
          onClose={() => setShowIOSGuide(false)}
        >
          <ol className="m-0 flex list-decimal flex-col gap-2 ps-5 text-[14px] leading-relaxed text-[var(--label-secondary)]">
            <li>
              Tap the <strong className="text-[var(--label)]">Share</strong> button in your browser toolbar.
            </li>
            <li>
              Scroll down and select <strong className="text-[var(--label)]">Add to Home Screen</strong>.
            </li>
            <li>
              Tap <strong className="text-[var(--label)]">Add</strong> to launch edge-to-edge.
            </li>
          </ol>
          <Button variant="primary" fullWidth onClick={() => setShowIOSGuide(false)}>
            Got it
          </Button>
        </Dialog>
      </>
    );
  }

  return null;
}
