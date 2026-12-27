import { useState, type FormEvent } from 'react';
import { ChevronRight, LogOut, QrCode, ScanLine, Share2, Trash2 } from 'lucide-react';
import { STATUS_OPTIONS, THEME_PRESETS } from '../data/seed';
import type {
  AppSettings,
  Contact,
  ThemeColorId,
  ThemeMode,
  UserProfile,
} from '../types';
import { MOOD_PRESETS, type MoodId } from '../utils/liquid';
import { validateUsername } from '../utils/logic';
import { DetailPageLayout } from './layout/PageShell';
import { PWAInstallButton } from './PWAInstallButton';
import { PersonalQrPreview, type QrHubTab } from './QrContactsHub';
import {
  Alert,
  Avatar,
  Button,
  Dialog,
  ListSection,
  PageHeader,
  SegmentedControl,
  TextField,
  ToggleSwitch,
} from './ui';

interface ProfileScreenProps {
  user: UserProfile;
  uid?: string;
  onUpdateUser: (patch: Partial<UserProfile>) => void;
  onOpenQrHub?: (tab: QrHubTab) => void;
}

const AVATAR_GLYPHS = ['N', 'A', 'K', 'M', 'S', '✦'];

export function ProfileScreen({ user, uid, onUpdateUser, onOpenQrHub }: ProfileScreenProps) {
  const [editOpen, setEditOpen] = useState(false);
  const [nameInput, setNameInput] = useState(user.name);
  const [handleInput, setHandleInput] = useState(user.username);
  const [modeInput, setModeInput] = useState(user.mode);
  const [phoneInput, setPhoneInput] = useState(user.phone || '');
  const [error, setError] = useState('');

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (nameInput.trim().length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }
    const handleCheck = validateUsername(handleInput);
    if (!handleCheck.valid) {
      setError(handleCheck.error ?? 'Invalid username.');
      return;
    }
    try {
      await onUpdateUser({
        name: nameInput.trim(),
        username: handleCheck.clean,
        mode: modeInput.trim() || 'Active',
        phone: phoneInput.trim(),
      });
      setError('');
      setEditOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile.');
    }
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Profile"
        actions={
          <Button
            variant="secondary"
            size="sm"
              onClick={() => {
                setNameInput(user.name);
                setHandleInput(user.username);
                setModeInput(user.mode);
                setPhoneInput(user.phone || '');
                setError('');
                setEditOpen(true);
              }}
            >
              Edit
            </Button>
          }
        />

      <div className="soft-scroll flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4 sm:p-5">
        {/* Identity header */}
        <div className="flex items-center gap-3.5">
          <Avatar glyph={user.avatarGlyph} size="lg" variant="solid" shape="rounded" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[18px] font-bold tracking-[-0.02em] text-[var(--label)]">
              {user.name}
            </div>
            <div className="truncate font-mono-tabular text-[12.5px] text-[var(--label-secondary)]">
              @{user.username} · {user.mode}
            </div>
            {user.phone && (
              <div className="mt-0.5 truncate font-mono-tabular text-[11.5px] text-[var(--accent-text)]">
                {user.phone} (private)
              </div>
            )}
          </div>
        </div>

        {/* Personal Unique QR Code Card */}
        {uid && onOpenQrHub && (
          <section className="content-inset-group flex flex-col items-center gap-3 p-4 text-center">
            <PersonalQrPreview uid={uid} username={user.username} size={136} />
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-[var(--label)]">
                Your personal QR code
              </div>
              <p className="m-0 mt-0.5 text-[12.5px] text-[var(--label-secondary)]">
                Let friends scan to save your contact or message you directly.
              </p>
            </div>
            <div className="grid w-full grid-cols-3 gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onOpenQrHub('my-qr')}
                leadingIcon={<QrCode className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                QR
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => onOpenQrHub('scan')}
                leadingIcon={<ScanLine className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Scan
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onOpenQrHub('invite')}
                leadingIcon={<Share2 className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Invite
              </Button>
            </div>
          </section>
        )}

        {/* Status selector */}
        <section className="flex flex-col gap-2">
          <h3 className="m-0 px-1 text-[13px] font-medium text-[var(--label-secondary)]">
            Availability
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {STATUS_OPTIONS.map((opt) => {
              const active = user.status === opt;
              return (
                <Button
                  key={opt}
                  size="sm"
                  variant={active ? 'primary' : 'secondary'}
                  onClick={() => onUpdateUser({ status: opt })}
                >
                  {opt}
                </Button>
              );
            })}
          </div>
        </section>

        {/* Avatar glyph picker */}
        <section className="flex flex-col gap-2">
          <h3 className="m-0 px-1 text-[13px] font-medium text-[var(--label-secondary)]">
            Avatar monogram
          </h3>
          <div className="grid grid-cols-6 gap-2">
            {AVATAR_GLYPHS.map((glyph) => {
              const active = user.avatarGlyph === glyph;
              return (
                <button
                  key={glyph}
                  type="button"
                  aria-label={`Select monogram ${glyph}`}
                  aria-pressed={active}
                  onClick={() => onUpdateUser({ avatarGlyph: glyph })}
                  className={`grid aspect-square place-items-center rounded-[10px] text-[15px] font-bold cursor-pointer ${
                    active ? 'btn-prominent' : 'btn-secondary'
                  }`}
                >
                  {glyph}
                </button>
              );
            })}
          </div>
        </section>

        {/* Accent color swatches */}
        <ListSection
          title="Accent color"
          footer="All presets are calibrated for WCAG AA contrast across light and dark appearances."
        >
          {THEME_PRESETS.map((preset) => {
            const active = user.themeColor === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => onUpdateUser({ themeColor: preset.id as ThemeColorId })}
                className="flex h-12 w-full items-center justify-between px-4 text-start text-[14px] font-medium text-[var(--label)] transition-colors hover:bg-[var(--fill-hover)] cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <span
                    className="h-4 w-4 rounded-full border border-black/15 dark:border-white/25"
                    style={{ backgroundColor: preset.fill }}
                    aria-hidden="true"
                  />
                  <span>{preset.label}</span>
                </span>
                {active && (
                  <span className="text-[12.5px] font-semibold text-[var(--accent-text)]">
                    Selected
                  </span>
                )}
              </button>
            );
          })}
        </ListSection>
      </div>

      <Dialog
        open={editOpen}
        title="Edit profile"
        description="Update how you appear in direct chats, groups, and rooms."
        onClose={() => setEditOpen(false)}
      >
        <form onSubmit={handleSaveProfile} className="flex flex-col gap-3.5" noValidate>
          <TextField
            id="prof-name"
            label="Display name"
            required
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
          />
          <TextField
            id="prof-handle"
            label="Username"
            mono
            required
            value={handleInput}
            onChange={(e) => setHandleInput(e.target.value)}
          />
          <TextField
            id="prof-mode"
            label="Status note"
            placeholder="e.g. Exam week"
            value={modeInput}
            onChange={(e) => setModeInput(e.target.value)}
          />
          <TextField
            id="prof-phone"
            label="Your phone number (optional, private)"
            type="tel"
            mono
            placeholder="+91 98765 43210"
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
          />
          {error && <Alert tone="danger">{error}</Alert>}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save changes
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

interface SettingsScreenProps {
  settings: AppSettings;
  contacts: Contact[];
  mood?: MoodId;
  onChangeMood?: (mood: MoodId) => void;
  onBack: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onToggleBlock: (contactId: string) => void;
  onLogout: () => void;
  onDeleteAccount: () => void;
}

export function SettingsScreen({
  settings,
  contacts,
  mood = 'aurora',
  onChangeMood,
  onBack,
  onUpdateSettings,
  onToggleBlock,
  onLogout,
  onDeleteAccount,
}: SettingsScreenProps) {
  const [showBlocked, setShowBlocked] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const blockedCount = contacts.filter((c) => c.blocked).length;

  return (
    <DetailPageLayout
      maxWidthClass="max-w-[600px]"
      header={
        <PageHeader
          title="Settings"
          onBack={onBack}
          backLabel="Back"
          hideBackOnDesktop
        />
      }
    >
      {/* Appearance */}
      <ListSection title="Appearance">
        <div className="flex flex-col gap-3 p-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-[14.5px] font-semibold text-[var(--label)]">Theme</span>
            <span className="text-[13px] text-[var(--label-secondary)]">
              Choose light, dark, or match your system appearance.
            </span>
          </div>
          <SegmentedControl<ThemeMode>
            ariaLabel="Theme preference"
            value={settings.theme}
            onChange={(theme) => onUpdateSettings({ theme })}
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
        </div>

        {onChangeMood && (
          <div className="flex flex-col gap-3 p-4">
            <div className="flex flex-col gap-0.5">
              <span className="text-[14.5px] font-semibold text-[var(--label)]">
                Mood lighting
              </span>
              <span className="text-[13px] text-[var(--label-secondary)]">
                Ambient optical refraction beneath Liquid Glass surfaces.
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {MOOD_PRESETS.map((preset) => {
                const active = mood === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeMood(preset.id)}
                    className={`flex items-center gap-2.5 rounded-[12px] border px-3 py-2.5 text-start transition-all duration-200 cursor-pointer active:scale-[0.97] ${
                      active
                        ? 'border-[var(--accent-text)]/50 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--separator)] bg-[var(--glass-bg)] text-[var(--label)] hover:bg-[var(--fill-hover)]'
                    }`}
                  >
                    <span
                      className="h-4 w-4 shrink-0 rounded-full ring-1 ring-white/40"
                      style={{ background: preset.swatch }}
                      aria-hidden="true"
                    />
                    <span className="truncate text-[13px] font-semibold">{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="px-4 py-3 empty:hidden">
          <PWAInstallButton fullWidth />
        </div>
      </ListSection>

      {/* Privacy & Messaging */}
      <ListSection title="Privacy & messaging">
        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
          <div>
            <div className="text-[14.5px] font-medium text-[var(--label)]">Show last seen</div>
            <div className="text-[13px] text-[var(--label-secondary)]">
              Let contacts see when you were last active.
            </div>
          </div>
          <ToggleSwitch
            checked={settings.showLastSeen}
            label="Show last seen"
            onChange={() => onUpdateSettings({ showLastSeen: !settings.showLastSeen })}
          />
        </div>

        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
          <div>
            <div className="text-[14.5px] font-medium text-[var(--label)]">Read receipts</div>
            <div className="text-[13px] text-[var(--label-secondary)]">
              Send read indicators when opening a chat.
            </div>
          </div>
          <ToggleSwitch
            checked={settings.readReceipts}
            label="Read receipts"
            onChange={() => onUpdateSettings({ readReceipts: !settings.readReceipts })}
          />
        </div>

        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
          <div>
            <div className="text-[14.5px] font-medium text-[var(--label)]">
              Sound effects & haptics
            </div>
            <div className="text-[13px] text-[var(--label-secondary)]">
              Subtle Web Audio cues for sends and toggles.
            </div>
          </div>
          <ToggleSwitch
            checked={settings.soundsAndMotion}
            label="Sound effects and haptics"
            onChange={() => onUpdateSettings({ soundsAndMotion: !settings.soundsAndMotion })}
          />
        </div>
      </ListSection>

      {/* Notifications */}
      <ListSection title="Notifications">
        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
          <div>
            <div className="text-[14.5px] font-medium text-[var(--label)]">Push alerts</div>
            <div className="text-[13px] text-[var(--label-secondary)]">
              Receive alerts for new messages and invites.
            </div>
          </div>
          <ToggleSwitch
            checked={settings.pushEnabled}
            label="Push alerts"
            onChange={() => onUpdateSettings({ pushEnabled: !settings.pushEnabled })}
          />
        </div>

        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
          <div>
            <div className="text-[14.5px] font-medium text-[var(--label)]">Message previews</div>
            <div className="text-[13px] text-[var(--label-secondary)]">
              Display message text inside alert banners.
            </div>
          </div>
          <ToggleSwitch
            checked={settings.showPreviews}
            label="Message previews"
            onChange={() => onUpdateSettings({ showPreviews: !settings.showPreviews })}
          />
        </div>
      </ListSection>

      {/* Safety */}
      <ListSection title="Safety">
        <button
          type="button"
          onClick={() => setShowBlocked((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3.5 text-start transition-colors hover:bg-[var(--fill-hover)] cursor-pointer"
        >
          <div>
            <div className="text-[14.5px] font-medium text-[var(--label)]">Blocked contacts</div>
            <div className="text-[13px] text-[var(--label-secondary)]">
              {blockedCount > 0 ? `${blockedCount} blocked` : 'No blocked users'}
            </div>
          </div>
          <ChevronRight
            className={`h-4 w-4 text-[var(--label-tertiary)] transition-transform rtl:rotate-180 ${
              showBlocked ? 'rotate-90 rtl:rotate-90' : ''
            }`}
            aria-hidden="true"
          />
        </button>
        {showBlocked &&
          (contacts.length === 0 ? (
            <div className="px-4 py-3 text-[13px] text-[var(--label-secondary)]">
              No contacts saved yet.
            </div>
          ) : (
            contacts.map((c) => (
              <div key={c.id} className="flex items-center justify-between px-4 py-2.5 text-[14px]">
                <span className="truncate font-medium text-[var(--label)]">{c.name}</span>
                <Button variant="secondary" size="sm" onClick={() => onToggleBlock(c.id)}>
                  {c.blocked ? 'Unblock' : 'Block'}
                </Button>
              </div>
            ))
          ))}
      </ListSection>

      {/* Account */}
      <section className="flex flex-col gap-3 border-t border-[var(--separator)] pt-6">
        <h3 className="m-0 px-3 text-[13px] font-medium text-[var(--label-secondary)]">Account</h3>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            onClick={onLogout}
            leadingIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
          >
            Sign out
          </Button>
          {!confirmDelete && (
            <Button
              variant="destructive-tinted"
              onClick={() => setConfirmDelete(true)}
              leadingIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
            >
              Delete account data
            </Button>
          )}
        </div>

        {confirmDelete && (
          <div className="content-inset-group flex flex-col gap-3 border-[var(--danger)]/35 p-4">
            <p className="m-0 text-[14px] font-medium text-[var(--label)]">
              Permanently remove your Campus Chat profile data and sign out?
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  setConfirmDelete(false);
                  onDeleteAccount();
                }}
              >
                Delete account
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </section>
    </DetailPageLayout>
  );
}
