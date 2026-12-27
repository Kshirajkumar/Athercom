import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Megaphone } from 'lucide-react';
import {
  leaveGroupChatDb,
  subscribeToChatMembers,
  updateGroupAnnouncementDb,
  updateMemberRoleDb,
  type DbChat,
  type DbChatMember,
  type DbUserPublic,
} from '../firebase/service';
import { DetailPageLayout } from './layout/PageShell';
import { Avatar, Button, ListSection, PageHeader, TextareaField, TextField } from './ui';

interface LiveGroupInfoProps {
  chat: DbChat;
  me: DbUserPublic;
  onBack: () => void;
  onLeftGroup: () => void;
}

export function LiveGroupInfo({ chat, me, onBack, onLeftGroup }: LiveGroupInfoProps) {
  const [members, setMembers] = useState<DbChatMember[]>([]);
  const [showAnnouncement, setShowAnnouncement] = useState(true);
  const [editing, setEditing] = useState(false);
  const [summary, setSummary] = useState(chat.announcementSummary || '');
  const [details, setDetails] = useState(chat.announcementDetails || '');
  const [copied, setCopied] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  useEffect(() => {
    return subscribeToChatMembers(chat.id, setMembers);
  }, [chat.id]);

  const myMember = members.find((m) => m.uid === me.uid);
  const isAdmin = myMember?.role === 'owner' || myMember?.role === 'admin' || chat.ownerId === me.uid;

  const handleSaveAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    await updateGroupAnnouncementDb(chat.id, summary, details);
    setEditing(false);
    setShowAnnouncement(true);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/?join=${chat.id}`);
    } catch {
      // Ignore sandbox clipboard restriction
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const cycleRole = async (m: DbChatMember) => {
    if (!isAdmin || m.uid === me.uid || m.role === 'owner') return;
    const nextRole: DbChatMember['role'] =
      m.role === 'member' ? 'moderator' : m.role === 'moderator' ? 'admin' : 'member';
    await updateMemberRoleDb(chat.id, m.uid, nextRole, m.muted);
  };

  return (
    <DetailPageLayout
      maxWidthClass="max-w-[600px]"
      header={<PageHeader title="Group details" onBack={onBack} backLabel="Back to chat" />}
    >
      {/* Group identity header */}
      <div className="flex items-center gap-4">
        <Avatar glyph={chat.initial} size="xl" variant="solid" shape="rounded" />
        <div className="min-w-0 flex-1">
          <h1 className="m-0 truncate text-[22px] font-bold tracking-[-0.02em] text-[var(--label)]">
            {chat.name}
          </h1>
          <p className="m-0 mt-0.5 text-[13.5px] text-[var(--label-secondary)]">
            {members.length} {members.length === 1 ? 'member' : 'members'}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={handleCopy}
          leadingIcon={
            copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )
          }
        >
          {copied ? 'Copied' : 'Copy invite'}
        </Button>
      </div>

      {/* Announcement section */}
      <section className="content-inset-group flex flex-col gap-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[14.5px] font-semibold text-[var(--label)]">
            <Megaphone className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            <span>{chat.announcementTitle || 'Announcement'}</span>
          </div>
          {isAdmin && (
            <Button variant="ghost" size="sm" onClick={() => setEditing((v) => !v)}>
              {editing ? 'Cancel' : 'Edit'}
            </Button>
          )}
        </div>

        {editing ? (
          <form onSubmit={handleSaveAnnouncement} className="flex flex-col gap-3">
            <TextField
              label="Headline"
              placeholder="Summary headline"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
            <TextareaField
              label="Details"
              placeholder="Full announcement details"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
            />
            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="sm">
                Save announcement
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="m-0 text-[14px] text-[var(--label)]">
              {chat.announcementSummary || 'No announcement pinned for this group yet.'}
            </p>
            {showAnnouncement && chat.announcementDetails && (
              <p className="m-0 border-t border-[var(--separator)] pt-2 text-[13.5px] leading-relaxed text-[var(--label-secondary)]">
                {chat.announcementDetails}
              </p>
            )}
            {chat.announcementDetails && (
              <Button
                variant="link"
                onClick={() => setShowAnnouncement((v) => !v)}
                className="self-start"
              >
                {showAnnouncement ? 'Hide details' : 'Show details'}
              </Button>
            )}
          </div>
        )}
      </section>

      {/* Members list */}
      <ListSection title="Members">
        {members.map((m) => (
          <div key={m.uid} className="flex items-center gap-3 px-4 py-3">
            <Avatar glyph={m.initial} />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[14.5px] font-semibold text-[var(--label)]">
                {m.name} {m.uid === me.uid ? '(You)' : ''}
              </span>
              <span className="text-[12.5px] capitalize text-[var(--label-secondary)]">
                {m.role}
                {m.muted ? ' · Muted' : ''}
              </span>
            </div>
            {isAdmin && m.uid !== me.uid && m.role !== 'owner' && (
              <div className="flex shrink-0 items-center gap-1.5">
                <Button variant="secondary" size="sm" onClick={() => cycleRole(m)}>
                  Role
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => updateMemberRoleDb(chat.id, m.uid, m.role, !m.muted)}
                >
                  {m.muted ? 'Unmute' : 'Mute'}
                </Button>
              </div>
            )}
          </div>
        ))}
      </ListSection>

      {/* Leave group */}
      <section className="border-t border-[var(--separator)] pt-5">
        {!confirmLeave ? (
          <Button variant="destructive-tinted" onClick={() => setConfirmLeave(true)}>
            Leave group
          </Button>
        ) : (
          <div className="content-inset-group flex flex-col gap-3 border-[var(--danger)]/35 p-4">
            <p className="m-0 text-[14px] font-medium text-[var(--label)]">
              Leave <strong>{chat.name}</strong>? You will need an invite link to rejoin.
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="destructive"
                size="sm"
                onClick={async () => {
                  await leaveGroupChatDb(chat.id, me.uid);
                  onLeftGroup();
                }}
              >
                Confirm leave
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setConfirmLeave(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </section>
    </DetailPageLayout>
  );
}
