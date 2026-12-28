import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Megaphone, MessageCircle, Send, UserPlus } from 'lucide-react';
import {
  addMembersToGroupDb,
  leaveGroupChatDb,
  subscribeToChatMembers,
  updateGroupAnnouncementDb,
  updateMemberRoleDb,
  type DbChat,
  type DbChatMember,
  type DbContact,
  type DbUserPublic,
} from '../services/api';
import {
  buildGroupInviteUrl,
  buildSharePreviewMeta,
  buildTelegramInviteUrl,
  buildWhatsAppInviteUrl,
} from '../utils/qrInvite';
import { DetailPageLayout } from './layout/PageShell';
import { Alert, Avatar, Button, ListSection, PageHeader, TextareaField, TextField } from './ui';

interface LiveGroupInfoProps {
  chat: DbChat;
  me: DbUserPublic;
  savedContacts?: DbContact[];
  directory?: DbUserPublic[];
  onBack: () => void;
  onLeftGroup: () => void;
}

export function LiveGroupInfo({
  chat,
  me,
  savedContacts = [],
  directory = [],
  onBack,
  onLeftGroup,
}: LiveGroupInfoProps) {
  const [members, setMembers] = useState<DbChatMember[]>([]);
  const [addError, setAddError] = useState('');
  const [addingUid, setAddingUid] = useState<string | null>(null);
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

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://athercom.vercel.app';
  const groupInviteUrl = buildGroupInviteUrl(origin, chat.id, chat.name);
  const groupSharePreview = buildSharePreviewMeta({
    origin,
    joinId: chat.id,
    groupName: chat.name,
  });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(groupInviteUrl);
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
  const memberUidSet = new Set(members.map((m) => m.uid));
  const addableSavedContacts = savedContacts.filter((c) => !c.blocked && !memberUidSet.has(c.contactUid));
  const savedUidSet = new Set(savedContacts.map((c) => c.contactUid));
  const addableDirectory = directory.filter((u) => !memberUidSet.has(u.uid) && !savedUidSet.has(u.uid));

  const handleAddMember = async (candidate: { uid: string; name: string; initial: string }) => {
    setAddError('');
    setAddingUid(candidate.uid);
    try {
      await addMembersToGroupDb(chat.id, [candidate]);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Could not add member to this group.');
    } finally {
      setAddingUid(null);
    }
  };

  return (
    <DetailPageLayout
      maxWidthClass="max-w-[600px]"
      header={<PageHeader title="Group details" onBack={onBack} backLabel="Back to chat" />}
    >
      {/* Group identity header */}
      <div className="flex flex-wrap items-center gap-4">
        <Avatar glyph={chat.initial} size="xl" variant="solid" shape="rounded" />
        <div className="min-w-0 flex-1">
          <h1 className="m-0 truncate text-[22px] font-bold tracking-[-0.02em] text-[var(--label)]">
            {chat.name}
          </h1>
          <p className="m-0 mt-0.5 text-[13.5px] text-[var(--label-secondary)]">
            {members.length} {members.length === 1 ? 'member' : 'members'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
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
          <a
            href={buildWhatsAppInviteUrl(groupInviteUrl, me.name, undefined, chat.name)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-[12.5px] font-semibold text-white no-underline"
            style={{ background: '#16a34a' }}
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>WhatsApp</span>
          </a>
          <a
            href={buildTelegramInviteUrl(groupInviteUrl, me.name, chat.name)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-[12.5px] font-semibold text-white no-underline"
            style={{ background: '#0284c7' }}
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Telegram</span>
          </a>
        </div>
      </div>

      {/* Group invite share preview card */}
      <div
        aria-label="Group invite link preview"
        className="overflow-hidden rounded-[16px] border border-[var(--glass-border)] bg-[var(--glass-bg)] shadow-[var(--glass-highlight)]"
      >
        <div className="flex items-stretch gap-3 p-3">
          <img
            src="/og-preview.jpg"
            alt="Campus Chat link preview thumbnail"
            className="h-[68px] w-[100px] shrink-0 rounded-[10px] border border-[var(--separator)] object-cover sm:h-[74px] sm:w-[114px]"
          />
          <div className="flex min-w-0 flex-1 flex-col justify-center">
            <div className="truncate text-[13.5px] font-bold leading-snug text-[var(--label)]">
              {groupSharePreview.title}
            </div>
            <p className="m-0 mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-[var(--label-secondary)]">
              {groupSharePreview.description}
            </p>
            <div className="mt-1 truncate text-[11px] font-medium text-[var(--label-tertiary)]">
              {groupSharePreview.domain}
            </div>
          </div>
        </div>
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

      {/* Add saved contacts (admins & owners) */}
      {isAdmin && (addableSavedContacts.length > 0 || addableDirectory.length > 0) && (
        <div className="flex flex-col gap-3">
          {addError && <Alert tone="danger">{addError}</Alert>}
          <ListSection
            title={
              addableSavedContacts.length > 0
                ? 'Add from saved contacts'
                : 'Add campus peers'
            }
          >
            {addableSavedContacts.map((c) => (
              <div key={c.contactUid} className="flex items-center gap-3 px-4 py-3">
                <Avatar glyph={c.initial} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[14px] font-semibold text-[var(--label)]">
                    {c.name}
                  </span>
                  <span className="truncate font-mono-tabular text-[12px] text-[var(--label-secondary)]">
                    @{c.username}
                  </span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={addingUid === c.contactUid}
                  onClick={() =>
                    handleAddMember({
                      uid: c.contactUid,
                      name: c.name,
                      initial: c.initial,
                    })
                  }
                  leadingIcon={<UserPlus className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  Add
                </Button>
              </div>
            ))}
            {addableDirectory.map((u) => (
              <div key={u.uid} className="flex items-center gap-3 px-4 py-3">
                <Avatar glyph={u.avatarGlyph} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[14px] font-semibold text-[var(--label)]">
                    {u.name}
                  </span>
                  <span className="truncate font-mono-tabular text-[12px] text-[var(--label-secondary)]">
                    @{u.username}
                  </span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={addingUid === u.uid}
                  onClick={() =>
                    handleAddMember({
                      uid: u.uid,
                      name: u.name,
                      initial: u.avatarGlyph,
                    })
                  }
                  leadingIcon={<UserPlus className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  Add
                </Button>
              </div>
            ))}
          </ListSection>
        </div>
      )}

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
                  await leaveGroupChatDb(chat.id);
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
