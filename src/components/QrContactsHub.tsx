import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import {
  Camera,
  CameraOff,
  Check,
  Copy,
  Download,
  ImageUp,
  MessageCircle,
  QrCode,
  Send,
  Share2,
  Smartphone,
  UserSearch,
} from 'lucide-react';
import type { DbUserPublic } from '../services/api';
import {
  buildProfileInviteUrl,
  buildSharePreviewMeta,
  buildSmsInviteUrl,
  buildTelegramInviteUrl,
  buildWhatsAppInviteUrl,
  COUNTRY_DIAL_CODES,
  normalizePhoneWithCode,
  parseQrInvitePayload,
  validatePhoneNumber,
  type ParsedQrInvite,
} from '../utils/qrInvite';
import { Alert, Avatar, Button, Dialog, SegmentedControl, TextField } from './ui';

export type QrHubTab = 'my-qr' | 'scan' | 'invite';

interface QrContactsHubProps {
  open: boolean;
  initialTab?: QrHubTab;
  me: DbUserPublic;
  myPhone?: string;
  onSaveMyPhone?: (normalizedPhone: string) => Promise<void>;
  onClose: () => void;
  onResolvedInvite: (invite: ParsedQrInvite) => Promise<string | null>;
}

interface PhoneContactPick {
  name?: string[];
  tel?: string[];
}

export function PersonalQrPreview({
  uid,
  username,
  size = 128,
}: {
  uid: string;
  username?: string;
  size?: number;
}) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://athercom.vercel.app';
  const inviteUrl = useMemo(() => buildProfileInviteUrl(origin, uid, username), [origin, uid, username]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(inviteUrl, {
      width: size * 2,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [inviteUrl, size]);

  if (!dataUrl) {
    return (
      <div
        className="grid place-items-center rounded-[16px] bg-white text-slate-400"
        style={{ width: size, height: size }}
        aria-label="Generating QR code"
      >
        <QrCode className="h-8 w-8 animate-pulse" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      width={size}
      height={size}
      alt={`Personal QR code for @${username || 'user'}`}
      className="block rounded-[14px] bg-white p-1.5 shadow-sm ring-1 ring-black/10"
    />
  );
}

export function QrContactsHub({
  open,
  initialTab = 'my-qr',
  me,
  myPhone = '',
  onSaveMyPhone,
  onClose,
  onResolvedInvite,
}: QrContactsHubProps) {
  const [tab, setTab] = useState<QrHubTab>(initialTab);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  // Scanner state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [scanError, setScanError] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [resolving, setResolving] = useState(false);

  // Invite & user phone setup state
  const [myDialCode, setMyDialCode] = useState('+91');
  const [myPhoneInput, setMyPhoneInput] = useState(myPhone);
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneError, setPhoneError] = useState('');
  const [phoneSaved, setPhoneSaved] = useState(false);
  const [includeMyPhone, setIncludeMyPhone] = useState(true);
  const [friendDialCode, setFriendDialCode] = useState('+91');
  const [phoneInput, setPhoneInput] = useState('');
  const [pickedContacts, setPickedContacts] = useState<Array<{ name: string; phone: string }>>([]);
  const [inviteNote, setInviteNote] = useState('');

  useEffect(() => {
    setMyPhoneInput(myPhone);
  }, [myPhone]);

  const activeSenderPhone = includeMyPhone ? (myPhoneInput.trim() || myPhone) : '';
  const targetFriendPhone = normalizePhoneWithCode(friendDialCode, phoneInput);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://athercom.vercel.app';
  const inviteUrl = useMemo(
    () => buildProfileInviteUrl(origin, me.uid, me.username),
    [origin, me.uid, me.username]
  );
  const sharePreview = useMemo(
    () =>
      buildSharePreviewMeta({
        origin,
        addUid: me.uid,
        refHandle: me.username,
        senderName: me.name,
      }),
    [origin, me.uid, me.username, me.name]
  );

  const canPickDeviceContacts =
    typeof navigator !== 'undefined' &&
    'contacts' in navigator &&
    typeof (navigator as unknown as { contacts?: { select?: unknown } }).contacts?.select === 'function';

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setScanError('');
      setCameraError('');
      setInviteNote('');
    }
  }, [open, initialTab]);

  // Generate high-res scannable QR PNG when opened
  useEffect(() => {
    if (!open) return;
    let active = true;
    QRCode.toDataURL(inviteUrl, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#0b1120', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, inviteUrl]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const handleDecodedPayload = useCallback(
    async (rawText: string) => {
      const parsed = parseQrInvitePayload(rawText);
      if (!parsed) {
        setScanError('That code does not look like a valid Campus Chat profile link or @username.');
        return;
      }
      setScanError('');
      setResolving(true);
      stopCamera();
      try {
        const errMsg = await onResolvedInvite(parsed);
        if (errMsg) {
          setScanError(errMsg);
        }
      } finally {
        setResolving(false);
      }
    },
    [onResolvedInvite, stopCamera]
  );

  const startCamera = useCallback(async () => {
    setCameraError('');
    setScanError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera access is not available on this browser. Upload a QR photo or paste a link below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {});
      }
      const tick = () => {
        const v = videoRef.current;
        const c = canvasRef.current;
        if (!v || !c || !streamRef.current) return;
        if (v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(v, 0, 0, c.width, c.height);
            const imgData = ctx.getImageData(0, 0, c.width, c.height);
            const code = jsQR(imgData.data, imgData.width, imgData.height, {
              inversionAttempts: 'dontInvert',
            });
            if (code && code.data) {
              void handleDecodedPayload(code.data);
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setCameraError('Camera permission was denied or unavailable. Upload a QR photo or paste a link below.');
      stopCamera();
    }
  }, [handleDecodedPayload, stopCamera]);

  useEffect(() => {
    if (!open || tab !== 'scan') {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [open, tab, stopCamera]);

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError('');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        if (!ctx) {
          setScanError('Could not read the selected image.');
          return;
        }
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, c.width, c.height);
        const decoded = jsQR(data.data, data.width, data.height);
        if (decoded?.data) {
          void handleDecodedPayload(decoded.data);
        } else {
          setScanError('No QR code found in that image. Try a clearer screenshot or paste the invite link.');
        }
      };
      img.onerror = () => setScanError('Unsupported image file.');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await handleDecodedPayload(manualInput);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
    } catch {
      // Fallback ignored inside restricted iframes
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `campus-chat-${me.username || 'qr'}.png`;
    link.click();
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Add me on Campus Chat',
          text: `Hey! Join me on Campus Chat (@${me.username}) so we can message privately.`,
          url: inviteUrl,
        });
        return;
      } catch {
        // User cancelled or blocked
      }
    }
    await handleCopyLink();
  };

  const handlePickAndroidContacts = async () => {
    setInviteNote('');
    try {
      const api = (
        navigator as unknown as {
          contacts: {
            select: (props: string[], opts: { multiple: boolean }) => Promise<PhoneContactPick[]>;
          };
        }
      ).contacts;
      const picked = await api.select(['name', 'tel'], { multiple: true });
      const cleaned = picked
        .map((entry) => ({
          name: entry.name?.[0] || 'Friend',
          phone: entry.tel?.[0] || '',
        }))
        .filter((item) => item.phone.trim().length > 0);
      if (cleaned.length > 0) {
        setPickedContacts(cleaned);
        setInviteNote(`Ready to invite ${cleaned.length} selected ${cleaned.length === 1 ? 'contact' : 'contacts'} via WhatsApp or SMS.`);
      }
    } catch {
      setInviteNote('Contact selection was cancelled.');
    }
  };

  return (
    <Dialog
      open={open}
      title="QR Code & Invites"
      description="Share your unique QR code, scan a friend's code, or invite contacts from WhatsApp and Telegram."
      onClose={() => {
        stopCamera();
        onClose();
      }}
    >
      <SegmentedControl<QrHubTab>
        compact
        ariaLabel="QR and Invite options"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'my-qr', label: 'My QR' },
          { value: 'scan', label: 'Scan QR' },
          { value: 'invite', label: 'Invite' },
        ]}
      />

      {tab === 'my-qr' && (
        <div className="flex flex-col items-center gap-4 pt-1">
          <div className="flex w-full flex-col items-center gap-3 rounded-[20px] border border-[var(--glass-border)] bg-[var(--glass-bg)] p-5 shadow-[var(--glass-highlight)]">
            <div className="flex items-center gap-2.5">
              <Avatar glyph={me.avatarGlyph} size="sm" variant="solid" shape="rounded" />
              <div className="min-w-0 text-start">
                <div className="truncate text-[15px] font-bold text-[var(--label)]">{me.name}</div>
                <div className="truncate font-mono-tabular text-[12px] text-[var(--label-secondary)]">
                  @{me.username}
                </div>
              </div>
            </div>

            <div className="rounded-[18px] bg-white p-2.5 shadow-md ring-1 ring-black/10">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${me.name}`}
                  className="h-[min(220px,56vw)] w-[min(220px,56vw)] rounded-[10px] object-contain"
                />
              ) : (
                <div className="grid h-[180px] w-[180px] place-items-center text-slate-400">
                  <QrCode className="h-10 w-10 animate-pulse" aria-hidden="true" />
                </div>
              )}
            </div>

            <p className="m-0 max-w-[30ch] text-center text-[12.5px] leading-snug text-[var(--label-secondary)]">
              Anyone who scans this opens your profile to save your contact, message you, or add you to groups.
            </p>
          </div>

          <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3">
            <Button
              variant="primary"
              size="sm"
              onClick={handleCopyLink}
              leadingIcon={
                copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              }
            >
              {copied ? 'Copied' : 'Copy link'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleDownloadQr}
              disabled={!qrDataUrl}
              leadingIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Save PNG
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleNativeShare}
              className="col-span-2 sm:col-span-1"
              leadingIcon={<Share2 className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Share
            </Button>
          </div>
        </div>
      )}

      {tab === 'scan' && (
        <div className="flex flex-col gap-3.5 pt-1">
          <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-[18px] border border-[var(--glass-border)] bg-slate-950/90">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {cameraActive ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
              >
                <div className="h-[58%] aspect-square rounded-[20px] border-2 border-white/90 shadow-[0_0_0_999px_rgba(0,0,0,0.42)]" />
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2.5 px-6 text-center text-white/85">
                <Camera className="h-8 w-8 opacity-80" aria-hidden="true" />
                <p className="m-0 text-[13px] leading-snug text-white/75">
                  Point your camera at another user&apos;s Campus Chat QR code to open their profile.
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            {!cameraActive ? (
              <Button
                variant="primary"
                size="sm"
                onClick={startCamera}
                leadingIcon={<Camera className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Open camera
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={stopCamera}
                leadingIcon={<CameraOff className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Stop camera
              </Button>
            )}

            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              leadingIcon={<ImageUp className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Scan image
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleImageUpload}
            />
          </div>

          {cameraError && <Alert tone="warning">{cameraError}</Alert>}
          {scanError && <Alert tone="danger">{scanError}</Alert>}

          <form onSubmit={handleManualSubmit} className="flex items-end gap-2 border-t border-[var(--separator)] pt-3">
            <div className="min-w-0 flex-1">
              <TextField
                id="qr-manual-input"
                label="Or paste invite link / @username"
                placeholder="https://.../?add=... or @alex"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              size="lg"
              loading={resolving}
              leadingIcon={<UserSearch className="h-4 w-4" aria-hidden="true" />}
            >
              Open
            </Button>
          </form>
        </div>
      )}

      {tab === 'invite' && (
        <div className="flex flex-col gap-3.5 pt-1">
          {/* WhatsApp / Telegram-style live Share Link Preview */}
          <div
            aria-label="Share link preview"
            className="overflow-hidden rounded-[16px] border border-[var(--glass-border)] bg-[var(--glass-bg)] shadow-[var(--glass-highlight)]"
          >
            <div className="flex items-stretch gap-3 p-2.5 sm:p-3">
              <img
                src="/og-preview.jpg"
                alt="Campus Chat link preview thumbnail"
                className="h-[74px] w-[108px] shrink-0 rounded-[10px] border border-[var(--separator)] object-cover sm:h-[82px] sm:w-[122px]"
              />
              <div className="flex min-w-0 flex-1 flex-col justify-center">
                <div className="truncate text-[13.5px] font-bold leading-snug text-[var(--label)]">
                  {sharePreview.title}
                </div>
                <p className="m-0 mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-[var(--label-secondary)]">
                  {sharePreview.description}
                </p>
                <div className="mt-1 truncate text-[11px] font-medium text-[var(--label-tertiary)]">
                  {sharePreview.domain}
                </div>
              </div>
            </div>
            <div className="border-t border-[var(--separator)] bg-black/[0.025] px-3 py-1.5 dark:bg-white/[0.03]">
              <div className="truncate font-mono-tabular text-[11.5px] text-[var(--accent-text)]">
                {inviteUrl}
              </div>
            </div>
          </div>

          <p className="m-0 text-[12.5px] leading-relaxed text-[var(--label-secondary)]">
            Send your link on WhatsApp or Telegram. Friends see this preview card and can join your contacts in one tap.
          </p>

          {/* User's own phone setup for invites */}
          {onSaveMyPhone && (
            <div className="flex flex-col gap-2 rounded-[14px] border border-[var(--separator)] bg-[var(--glass-bg)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-semibold text-[var(--label)]">
                  Your phone number (optional)
                </span>
                {myPhone && (
                  <span className="font-mono-tabular text-[11.5px] text-[var(--accent-text)]">
                    Saved: {myPhone}
                  </span>
                )}
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setPhoneError('');
                  setPhoneSaved(false);
                  const normalized = myPhoneInput.trim()
                    ? normalizePhoneWithCode(myDialCode, myPhoneInput)
                    : '';
                  const check = validatePhoneNumber(normalized);
                  if (!check.valid) {
                    setPhoneError(check.error ?? 'Invalid phone number.');
                    return;
                  }
                  setSavingPhone(true);
                  try {
                    await onSaveMyPhone(check.normalized);
                    setMyPhoneInput(check.normalized);
                    setPhoneSaved(true);
                    window.setTimeout(() => setPhoneSaved(false), 2200);
                  } catch (err) {
                    setPhoneError(err instanceof Error ? err.message : 'Could not save phone number.');
                  } finally {
                    setSavingPhone(false);
                  }
                }}
                className="flex flex-wrap items-center gap-1.5"
              >
                <select
                  aria-label="Your country code"
                  value={myDialCode}
                  onChange={(e) => setMyDialCode(e.target.value)}
                  className="field-input !h-10 !w-auto shrink-0 !px-2 text-[12.5px]"
                >
                  {COUNTRY_DIAL_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  id="my-invite-phone"
                  type="tel"
                  aria-label="Your phone number"
                  placeholder="98765 43210"
                  value={myPhoneInput}
                  onChange={(e) => {
                    setMyPhoneInput(e.target.value);
                    if (phoneError) setPhoneError('');
                  }}
                  className="field-input !h-10 min-w-0 flex-1 font-mono-tabular text-[13px]"
                />
                <Button type="submit" variant="secondary" size="sm" loading={savingPhone} className="!h-10">
                  {phoneSaved ? 'Saved' : 'Save'}
                </Button>
              </form>
              {phoneError && <Alert tone="danger">{phoneError}</Alert>}
              <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[var(--label-secondary)]">
                <input
                  type="checkbox"
                  checked={includeMyPhone}
                  onChange={(e) => setIncludeMyPhone(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--accent)]"
                />
                <span>Include my phone number in invite message</span>
              </label>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="invite-phone"
              className="text-[12.5px] font-medium text-[var(--label-secondary)]"
            >
              Friend&apos;s phone number (optional, for direct WhatsApp/SMS)
            </label>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Friend country code"
                value={friendDialCode}
                onChange={(e) => setFriendDialCode(e.target.value)}
                className="field-input !h-10 !w-auto shrink-0 !px-2 text-[12.5px]"
              >
                {COUNTRY_DIAL_CODES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                id="invite-phone"
                type="tel"
                placeholder="555 234 5678"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                className="field-input !h-10 min-w-0 flex-1 font-mono-tabular text-[13px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
            <a
              href={buildWhatsAppInviteUrl(inviteUrl, me.name, targetFriendPhone, undefined, activeSenderPhone)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-prominent flex h-11 items-center justify-center gap-2 rounded-[12px] px-4 text-[13.5px] font-semibold no-underline"
              style={{ background: '#16a34a', color: '#ffffff' }}
            >
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Send on WhatsApp</span>
            </a>

            <a
              href={buildTelegramInviteUrl(inviteUrl, me.name, undefined, activeSenderPhone)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-prominent flex h-11 items-center justify-center gap-2 rounded-[12px] px-4 text-[13.5px] font-semibold no-underline"
              style={{ background: '#0284c7', color: '#ffffff' }}
            >
              <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Send on Telegram</span>
            </a>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <a
              href={buildSmsInviteUrl(inviteUrl, me.name, targetFriendPhone, activeSenderPhone)}
              className="btn-secondary flex h-10 items-center justify-center gap-2 rounded-[12px] px-3 text-[13px] font-semibold no-underline"
            >
              <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Send SMS</span>
            </a>
            <Button
              variant="secondary"
              size="sm"
              className="!h-10"
              onClick={handleCopyLink}
              leadingIcon={
                copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              }
            >
              {copied ? 'Link copied' : 'Copy invite link'}
            </Button>
          </div>

          {canPickDeviceContacts && (
            <div className="flex flex-col gap-2 border-t border-[var(--separator)] pt-3">
              <Button
                variant="secondary"
                size="sm"
                fullWidth
                onClick={handlePickAndroidContacts}
                leadingIcon={<Smartphone className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Import from phone contacts
              </Button>
              {pickedContacts.length > 0 && (
                <div className="soft-scroll flex max-h-[150px] flex-col gap-1.5 overflow-y-auto pt-1">
                  {pickedContacts.map((pc, idx) => (
                    <div
                      key={`${pc.phone}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-[12px] border border-[var(--separator)] bg-[var(--glass-bg)] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold text-[var(--label)]">
                          {pc.name}
                        </div>
                        <div className="truncate font-mono-tabular text-[11.5px] text-[var(--label-secondary)]">
                          {pc.phone}
                        </div>
                      </div>
                      <a
                        href={buildWhatsAppInviteUrl(inviteUrl, me.name, pc.phone, undefined, activeSenderPhone)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 rounded-[9px] px-2.5 py-1.5 text-[12px] font-semibold text-white no-underline"
                        style={{ background: '#16a34a' }}
                      >
                        WhatsApp
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {inviteNote && <Alert tone="info">{inviteNote}</Alert>}
        </div>
      )}
    </Dialog>
  );
}
