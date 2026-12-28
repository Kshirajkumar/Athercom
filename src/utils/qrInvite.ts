export interface ParsedQrInvite {
  kind: 'uid' | 'username';
  value: string;
  ref?: string;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{3,128}$/;
const VALID_USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;
export const PENDING_INVITE_KEY = 'cc_pending_invite_uid';

export function buildProfileInviteUrl(origin: string, uid: string, username?: string): string {
  const base = origin.replace(/\/+$/, '');
  const params = new URLSearchParams();
  params.set('add', uid.trim());
  const cleanUser = (username ?? '').trim().replace(/^@+/, '');
  if (VALID_USERNAME_RE.test(cleanUser)) {
    params.set('ref', cleanUser);
  }
  return `${base}/?${params.toString()}`;
}

export function buildGroupInviteUrl(origin: string, chatId: string, groupName?: string): string {
  const base = origin.replace(/\/+$/, '');
  const params = new URLSearchParams();
  params.set('join', chatId.trim());
  if (groupName && groupName.trim().length > 0) {
    params.set('group', groupName.trim().slice(0, 48));
  }
  return `${base}/?${params.toString()}`;
}

export function parseQrInvitePayload(raw: string): ParsedQrInvite | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Handle full URLs or custom campuschat:// deep links
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('campuschat://') ||
    trimmed.startsWith('/?') ||
    trimmed.startsWith('?')
  ) {
    try {
      const normalized = trimmed.startsWith('?')
        ? `https://campus.local/${trimmed}`
        : trimmed.startsWith('/?')
        ? `https://campus.local${trimmed}`
        : trimmed.replace(/^campuschat:\/\//i, 'https://campus.local/');
      const parsed = new URL(normalized);
      const addUid = parsed.searchParams.get('add') || parsed.searchParams.get('uid');
      const ref = parsed.searchParams.get('ref') ?? undefined;
      if (addUid && VALID_ID_RE.test(addUid.trim())) {
        return { kind: 'uid', value: addUid.trim(), ref };
      }
      const handleParam =
        parsed.searchParams.get('username') || parsed.searchParams.get('u');
      if (handleParam) {
        const cleanHandle = handleParam.trim().replace(/^@+/, '');
        if (VALID_USERNAME_RE.test(cleanHandle)) {
          return { kind: 'username', value: cleanHandle.toLowerCase(), ref };
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  // Handle explicit @username mentions
  if (trimmed.startsWith('@')) {
    const clean = trimmed.replace(/^@+/, '');
    if (VALID_USERNAME_RE.test(clean)) {
      return { kind: 'username', value: clean.toLowerCase() };
    }
    return null;
  }

  // Handle legacy prefix `user:<uid>` or `campus:<uid>`
  const prefixMatch = trimmed.match(/^(?:user|campus|add):([a-zA-Z0-9_-]{3,128})$/i);
  if (prefixMatch) {
    return { kind: 'uid', value: prefixMatch[1] };
  }

  // If it looks like a Firebase UID (long alphanumeric string without spaces)
  if (VALID_ID_RE.test(trimmed) && trimmed.length >= 20) {
    return { kind: 'uid', value: trimmed };
  }

  // Otherwise try as a username handle if valid
  if (VALID_USERNAME_RE.test(trimmed)) {
    return { kind: 'username', value: trimmed.toLowerCase() };
  }

  return null;
}

export interface CountryDialCode {
  code: string;
  label: string;
}

export const COUNTRY_DIAL_CODES: CountryDialCode[] = [
  { code: '+91', label: 'IN +91' },
  { code: '+1', label: 'US +1' },
  { code: '+44', label: 'UK +44' },
  { code: '+61', label: 'AU +61' },
  { code: '+971', label: 'AE +971' },
  { code: '+65', label: 'SG +65' },
  { code: '+49', label: 'DE +49' },
];

export function sanitizePhoneDigits(raw: string): string {
  return raw.replace(/[^\d]/g, '').slice(0, 15);
}

export function normalizePhoneWithCode(dialCode: string, localInput: string): string {
  const trimmed = localInput.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('+')) {
    const digits = sanitizePhoneDigits(trimmed);
    return digits ? `+${digits}` : '';
  }
  const cleanDigits = sanitizePhoneDigits(trimmed);
  if (!cleanDigits) return '';
  const codeDigits = sanitizePhoneDigits(dialCode);
  return codeDigits ? `+${codeDigits}${cleanDigits}` : `+${cleanDigits}`;
}

export function validatePhoneNumber(raw: string): { valid: boolean; normalized: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, normalized: '' };
  const digits = sanitizePhoneDigits(trimmed);
  if (digits.length < 7 || digits.length > 15) {
    return { valid: false, normalized: '', error: 'Enter a valid 7 to 15 digit phone number.' };
  }
  return { valid: true, normalized: `+${digits}` };
}

export function buildInviteMessage(
  senderName: string,
  inviteUrl: string,
  groupName?: string,
  senderPhone?: string
): string {
  const who = senderName.trim() || 'A friend';
  const cleanPhone = senderPhone?.trim();
  const phoneLine = cleanPhone ? ` (Phone: ${cleanPhone})` : '';
  if (groupName && groupName.trim().length > 0) {
    return `Join "${groupName.trim()}" on Campus Chat! Open this link to create your account and chat with ${who}${phoneLine}: ${inviteUrl}`;
  }
  return `Hey! Join me on Campus Chat so we can message privately, share files, and play games. Open my invite link to create your account and add me automatically${phoneLine}: ${inviteUrl}`;
}

export function buildWhatsAppInviteUrl(
  inviteUrl: string,
  senderName: string,
  phone?: string,
  groupName?: string,
  senderPhone?: string
): string {
  const text = buildInviteMessage(senderName, inviteUrl, groupName, senderPhone);
  const digits = phone ? sanitizePhoneDigits(phone) : '';
  const target = digits.length >= 7 ? `https://wa.me/${digits}` : 'https://wa.me/';
  return `${target}?text=${encodeURIComponent(text)}`;
}

export function buildTelegramInviteUrl(
  inviteUrl: string,
  senderName: string,
  groupName?: string,
  senderPhone?: string
): string {
  const who = senderName.trim() || 'A friend';
  const cleanPhone = senderPhone?.trim();
  const phoneSuffix = cleanPhone ? ` (${cleanPhone})` : '';
  const msg = groupName
    ? `Join "${groupName.trim()}" with ${who}${phoneSuffix} on Campus Chat`
    : `Add ${who}${phoneSuffix} on Campus Chat to message privately and play games`;
  return `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(msg)}`;
}

export function buildSmsInviteUrl(
  inviteUrl: string,
  senderName: string,
  phone?: string,
  senderPhone?: string
): string {
  const digits = phone ? sanitizePhoneDigits(phone) : '';
  const text = buildInviteMessage(senderName, inviteUrl, undefined, senderPhone);
  return `sms:${digits}?body=${encodeURIComponent(text)}`;
}

export function readPendingInviteFromUrl(search: string): ParsedQrInvite | null {
  if (!search) return null;
  return parseQrInvitePayload(search);
}

export function formatAuthError(error: unknown, hostname?: string): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const host = hostname?.trim() || 'this domain';

  if (raw.includes('unauthorized-domain') || raw.includes('origin_mismatch')) {
    return `Sign-in was rejected for "${host}". Add "${host}" under Authorized JavaScript origins in Google Cloud Console OAuth credentials, then refresh.`;
  }
  if (raw.includes('DATABASE_URL') || raw.includes('not configured')) {
    return 'Database is not configured yet. Add DATABASE_URL from your Neon project to server environment variables.';
  }
  if (raw.includes('invalid-credential') || raw.includes('Incorrect email or password')) {
    return 'Incorrect email or password. Please try again.';
  }
  if (raw.includes('email-already-in-use') || raw.includes('already exists')) {
    return 'An account already exists with this email address. Switch to Log in instead.';
  }
  if (raw.includes('Failed to fetch') || raw.includes('NetworkError')) {
    return 'Network error while reaching the server. Check your internet connection and try again.';
  }
  return raw || 'Sign-in failed. Please try again.';
}

export function isUnauthorizedDomainError(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('unauthorized-domain') || lower.includes('authorized javascript origins');
}

export interface SharePreviewMeta {
  title: string;
  description: string;
  url: string;
  domain: string;
  imageUrl: string;
  siteName: string;
}

export function buildSharePreviewMeta(params: {
  origin?: string;
  addUid?: string;
  refHandle?: string;
  senderName?: string;
  joinId?: string;
  groupName?: string;
}): SharePreviewMeta {
  const rawOrigin = (params.origin || 'https://athercom.vercel.app').trim().replace(/\/+$/, '');
  let domain = 'athercom.vercel.app';
  try {
    domain = new URL(rawOrigin).host || domain;
  } catch {
    // Keep default domain
  }

  const imageUrl = `${rawOrigin}/og-preview.jpg`;
  const joinId = params.joinId?.trim();
  const groupName = params.groupName?.trim().slice(0, 48);
  const addUid = params.addUid?.trim();
  const refHandle = params.refHandle?.trim().replace(/^@+/, '').slice(0, 20);
  const senderName = params.senderName?.trim().slice(0, 48);

  if (joinId) {
    const label = groupName || 'a study group';
    return {
      title: `Join "${label}" on Campus Chat`,
      description: `Open this invite link to join ${label} for private messaging, voice notes, shared files, and multiplayer games on Campus Chat.`,
      url: buildGroupInviteUrl(rawOrigin, joinId, groupName),
      domain,
      imageUrl,
      siteName: 'Campus Chat',
    };
  }

  if (addUid) {
    const who = senderName || (refHandle ? `@${refHandle}` : 'a friend');
    return {
      title: `Connect with ${who} on Campus Chat`,
      description: `Open this invite link to create your Campus Chat account, save ${who} to contacts, and start end-to-end encrypted messaging.`,
      url: buildProfileInviteUrl(rawOrigin, addUid, refHandle),
      domain,
      imageUrl,
      siteName: 'Campus Chat',
    };
  }

  return {
    title: 'Meet Campus Chat. Encrypted chats, rooms & games in one place.',
    description:
      'Campus Chat brings private end-to-end encrypted 1:1 chats, voice notes, study groups, live rooms, and multiplayer games together.',
    url: `${rawOrigin}/`,
    domain,
    imageUrl,
    siteName: 'Campus Chat',
  };
}
