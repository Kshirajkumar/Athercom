import { useState } from 'react';
import { Check, MessageSquare, Trash2, UserPlus, Users } from 'lucide-react';
import type { DbChat, DbUserPublic } from '../firebase/service';
import { Alert, Avatar, Button, Dialog } from './ui';

interface ScannedProfileDialogProps {
  open: boolean;
  target: DbUserPublic | null;
  meUid: string;
  isSaved: boolean;
  groups: DbChat[];
  onClose: () => void;
  onSaveContact: (user: DbUserPublic) => Promise<void>;
  onRemoveContact: (contactUid: string) => Promise<void>;
  onMessageUser: (user: DbUserPublic) => Promise<void>;
  onAddToGroup: (chat: DbChat, user: DbUserPublic) => Promise<void>;
}

export function ScannedProfileDialog({
  open,
  target,
  meUid,
  isSaved,
  groups,
  onClose,
  onSaveContact,
  onRemoveContact,
  onMessageUser,
  onAddToGroup,
}: ScannedProfileDialogProps) {
  const [busy, setBusy] = useState(false);
  const [showGroups, setShowGroups] = useState(false);
  const [addedGroupIds, setAddedGroupIds] = useState<Set<string>>(new Set());
  const [feedback, setFeedback] = useState('');

  if (!target) return null;

  const isMe = target.uid === meUid;
  const manageableGroups = groups.filter((g) => g.type === 'group' && g.ownerId === meUid);

  const handleSave = async () => {
    setBusy(true);
    setFeedback('');
    try {
      await onSaveContact(target);
      setFeedback(`${target.name} saved to your contacts.`);
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    setBusy(true);
    setFeedback('');
    try {
      await onRemoveContact(target.uid);
      setFeedback(`${target.name} removed from contacts.`);
    } finally {
      setBusy(false);
    }
  };

  const handleAddGroup = async (chat: DbChat) => {
    setBusy(true);
    setFeedback('');
    try {
      await onAddToGroup(chat, target);
      setAddedGroupIds((prev) => {
        const next = new Set(prev);
        next.add(chat.id);
        return next;
      });
      setFeedback(`Added ${target.name} to ${chat.name}.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      title={isMe ? 'Your profile' : 'Connect on Campus Chat'}
      description={isMe ? 'This is your own profile QR code.' : 'Save this contact, start an encrypted chat, or add them to a group.'}
      onClose={() => {
        setShowGroups(false);
        setFeedback('');
        setAddedGroupIds(new Set());
        onClose();
      }}
    >
      <div className="flex flex-col items-center gap-3 rounded-[18px] border border-[var(--glass-border)] bg-[var(--glass-bg)] p-5 text-center">
        <Avatar glyph={target.avatarGlyph} size="xl" variant="solid" shape="rounded" />
        <div className="min-w-0 max-w-full">
          <div className="truncate text-[19px] font-bold tracking-[-0.02em] text-[var(--label)]">
            {target.name}
          </div>
          <div className="mt-0.5 truncate font-mono-tabular text-[13px] text-[var(--label-secondary)]">
            @{target.username} · {target.status || 'Online'}
          </div>
          {target.mode && (
            <div className="mt-1 text-[12.5px] text-[var(--label-tertiary)]">{target.mode}</div>
          )}
        </div>
      </div>

      {feedback && <Alert tone="info">{feedback}</Alert>}

      {!isMe && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
            {!isSaved ? (
              <Button
                variant="primary"
                loading={busy}
                onClick={handleSave}
                leadingIcon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
              >
                Save contact
              </Button>
            ) : (
              <Button
                variant="tinted"
                loading={busy}
                onClick={handleRemove}
                leadingIcon={<Check className="h-4 w-4" aria-hidden="true" />}
              >
                Saved
              </Button>
            )}

            <Button
              variant={isSaved ? 'primary' : 'secondary'}
              disabled={busy}
              onClick={async () => {
                await onMessageUser(target);
                onClose();
              }}
              leadingIcon={<MessageSquare className="h-4 w-4" aria-hidden="true" />}
            >
              Message
            </Button>
          </div>

          <Button
            variant="secondary"
            fullWidth
            onClick={() => setShowGroups((v) => !v)}
            leadingIcon={<Users className="h-4 w-4" aria-hidden="true" />}
          >
            {showGroups ? 'Hide groups' : 'Add to group'}
          </Button>

          {showGroups && (
            <div className="flex flex-col gap-1.5 rounded-[14px] border border-[var(--separator)] bg-[var(--glass-bg)] p-2.5">
              {manageableGroups.length === 0 ? (
                <div className="px-2 py-2 text-center text-[12.5px] text-[var(--label-secondary)]">
                  Create a group first to add {target.name}.
                </div>
              ) : (
                manageableGroups.map((g) => {
                  const alreadyIn = g.memberIds.includes(target.uid) || addedGroupIds.has(g.id);
                  return (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-2 rounded-[10px] px-2.5 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar glyph={g.initial} size="sm" shape="rounded" />
                        <span className="truncate text-[13.5px] font-semibold text-[var(--label)]">
                          {g.name}
                        </span>
                      </div>
                      <Button
                        size="sm"
                        variant={alreadyIn ? 'ghost' : 'secondary'}
                        disabled={alreadyIn || busy}
                        onClick={() => handleAddGroup(g)}
                      >
                        {alreadyIn ? 'Added' : 'Add'}
                      </Button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {isSaved && (
            <Button
              variant="ghost"
              size="sm"
              className="self-center text-[var(--danger)]"
              onClick={handleRemove}
              leadingIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Remove from saved contacts
            </Button>
          )}
        </div>
      )}
    </Dialog>
  );
}
