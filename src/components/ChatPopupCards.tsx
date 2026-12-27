import {
  Check,
  Copy,
  Info,
  Lock,
  Pin,
  Reply,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { Button, Dialog } from './ui';

export const QUICK_REACTIONS = ['👍', '❤️', '🔥', '😂', '👏', '✨'];

interface MessageContextPopupProps {
  open: boolean;
  senderName: string;
  previewText: string;
  isMe: boolean;
  isPinned: boolean;
  canModerate: boolean;
  canDelete: boolean;
  isReadByPeer: boolean;
  isEncrypted: boolean;
  copied: boolean;
  myReactions: string[];
  onReact: (emoji: string) => void;
  onReply: () => void;
  onCopy: () => void;
  onTogglePin: () => void;
  onDelete: () => void;
  onClose: () => void;
}

/**
 * Native iOS-style floating Liquid Glass context popup UX card for in-chat messages.
 */
export function MessageContextPopup({
  open,
  senderName,
  previewText,
  isMe,
  isPinned,
  canModerate,
  canDelete,
  isReadByPeer,
  isEncrypted,
  copied,
  myReactions,
  onReact,
  onReply,
  onCopy,
  onTogglePin,
  onDelete,
  onClose,
}: MessageContextPopupProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Message actions"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="animate-popup flex w-full max-w-[330px] flex-col gap-2.5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Floating reaction capsule */}
        <div className="glass-popover flex items-center justify-between rounded-full px-2 py-1.5">
          {QUICK_REACTIONS.map((emoji) => {
            const active = myReactions.includes(emoji);
            return (
              <button
                key={emoji}
                type="button"
                aria-label={`React with ${emoji}`}
                aria-pressed={active}
                onClick={() => {
                  onReact(emoji);
                  onClose();
                }}
                className={`grid h-10 w-10 place-items-center rounded-full text-[20px] transition-transform duration-150 hover:scale-125 active:scale-95 cursor-pointer ${
                  active ? 'bg-[var(--accent-soft)] ring-1 ring-[var(--accent-text)]/40' : ''
                }`}
              >
                {emoji}
              </button>
            );
          })}
        </div>

        {/* Focused message preview card */}
        <div
          className={`rounded-[20px] px-4 py-3 text-[14px] leading-snug ${
            isMe ? 'msg-bubble-outgoing self-end' : 'msg-bubble-incoming self-start'
          } max-w-full`}
        >
          <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold opacity-80">
            <span>{isMe ? 'You' : senderName}</span>
            {isEncrypted && <Lock className="h-3 w-3" aria-hidden="true" />}
          </div>
          <div className="line-clamp-3 break-words">{previewText}</div>
        </div>

        {/* Native glass action menu */}
        <div className="glass-popover flex flex-col divide-y divide-[var(--separator)] overflow-hidden rounded-[20px]">
          <button
            type="button"
            onClick={() => {
              onReply();
              onClose();
            }}
            className="flex h-12 items-center justify-between px-4 text-[14.5px] font-medium text-[var(--label)] transition-colors hover:bg-[var(--fill-hover)] cursor-pointer"
          >
            <span>Reply</span>
            <Reply className="h-4 w-4 text-[var(--label-secondary)]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              onCopy();
              onClose();
            }}
            className="flex h-12 items-center justify-between px-4 text-[14.5px] font-medium text-[var(--label)] transition-colors hover:bg-[var(--fill-hover)] cursor-pointer"
          >
            <span>{copied ? 'Copied' : 'Copy text'}</span>
            {copied ? (
              <Check className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4 text-[var(--label-secondary)]" aria-hidden="true" />
            )}
          </button>

          {canModerate && (
            <button
              type="button"
              onClick={() => {
                onTogglePin();
                onClose();
              }}
              className="flex h-12 items-center justify-between px-4 text-[14.5px] font-medium text-[var(--label)] transition-colors hover:bg-[var(--fill-hover)] cursor-pointer"
            >
              <span>{isPinned ? 'Unpin message' : 'Pin message'}</span>
              <Pin className="h-4 w-4 text-[var(--label-secondary)]" aria-hidden="true" />
            </button>
          )}

          <div className="flex h-11 items-center justify-between px-4 text-[12.5px] text-[var(--label-secondary)]">
            <span className="flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isMe ? (isReadByPeer ? 'Read by recipient' : 'Sent') : `From ${senderName}`}</span>
            </span>
            {isEncrypted && (
              <span className="font-semibold text-[var(--accent-text)]">E2EE</span>
            )}
          </div>

          {canDelete && (
            <button
              type="button"
              onClick={() => {
                onDelete();
                onClose();
              }}
              className="flex h-12 items-center justify-between px-4 text-[14.5px] font-semibold text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)] cursor-pointer"
            >
              <span>Delete message</span>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <Button
          variant="secondary"
          fullWidth
          onClick={onClose}
          className="!rounded-full"
          leadingIcon={<X className="h-4 w-4" aria-hidden="true" />}
        >
          Close
        </Button>
      </div>
    </div>
  );
}

interface SecurityVerificationPopupProps {
  open: boolean;
  chatName: string;
  isEncrypted: boolean;
  peerPublicKeyJwk: string | null;
  onClose: () => void;
}

function deriveFingerprintSnippet(jwk: string | null): string {
  if (!jwk) return 'Pending key exchange';
  let h1 = 2166136261;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < jwk.length; i++) {
    const ch = jwk.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619);
    h2 = Math.imul(h2 ^ (ch + i), 2246822519);
  }
  const a = (h1 >>> 0).toString(16).padStart(8, '0').toUpperCase();
  const b = (h2 >>> 0).toString(16).padStart(8, '0').toUpperCase();
  return `${a.slice(0, 4)} · ${a.slice(4)} · ${b.slice(0, 4)} · ${b.slice(4)}`;
}

/**
 * In-chat E2EE Security Verification popup UX card.
 */
export function SecurityVerificationPopup({
  open,
  chatName,
  isEncrypted,
  peerPublicKeyJwk,
  onClose,
}: SecurityVerificationPopupProps) {
  return (
    <Dialog
      open={open}
      title="Encryption details"
      description={`Privacy verification for ${chatName}.`}
      onClose={onClose}
    >
      <div className="content-inset-group flex flex-col gap-3 p-4">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-[14.5px] font-semibold text-[var(--label)]">
              {isEncrypted ? 'End-to-end encrypted' : 'Standard group transport'}
            </div>
            <div className="text-[12.5px] text-[var(--label-secondary)]">
              {isEncrypted
                ? 'Messages are sealed with ECDH P-256 + AES-GCM-256 on your device before syncing.'
                : 'Group messages sync securely with role-based Firestore rules.'}
            </div>
          </div>
        </div>
        {isEncrypted && (
          <div className="rounded-[12px] border border-[var(--separator)] bg-[var(--fill-tertiary)] px-3 py-2.5">
            <div className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[var(--label-tertiary)]">
              Safety code
            </div>
            <div className="mt-1 font-mono-tabular text-[13.5px] font-semibold text-[var(--label)]">
              {deriveFingerprintSnippet(peerPublicKeyJwk)}
            </div>
          </div>
        )}
      </div>
      <Button variant="primary" fullWidth onClick={onClose}>
        Done
      </Button>
    </Dialog>
  );
}
