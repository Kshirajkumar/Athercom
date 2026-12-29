import type { SealedLiveQuery } from '@neon/realtime/client';
import {
  configureNeonClient,
  getNeonDataApi,
  isNeonAuthConfigured,
  isNeonDataApiConfigured,
  neonGetJwtToken,
  neonSignInEmail,
  neonVerifyEmailOtp,
  neonResendEmailVerification,
  neonSignInWithGoogle,
  neonSignOut,
  neonSignUpEmail,
} from '../lib/neonClient';
import {
  addWsTopicListener,
  closeTopicWebSocket,
  configureNeonRealtime,
  isNeonRealtimeAvailable,
  setWsTokenProvider,
  subscribeNeonSealedTopic,
} from '../lib/neonRealtime';
import type { AppSettings, GameId, ThemeColorId, UserProfile } from '../types';
import { deriveSharedAesKey, encryptMessage, getOrCreateLocalKeyPair } from '../utils/crypto';
import type { VoiceEffect } from '../utils/media';

export type Unsubscribe = () => void;
type SealableTopic = 'chats' | 'messages' | 'alerts' | 'games' | 'rooms' | 'room_messages';

export interface DbUserPublic {
  uid: string;
  name: string;
  username: string;
  usernameLower: string;
  mode: string;
  status: string;
  avatarGlyph: string;
  themeColor: ThemeColorId;
  publicKeyJwk?: string;
  online?: boolean;
}

export interface DbChat {
  id: string;
  type: 'direct' | 'group';
  name: string;
  initial: string;
  ownerId: string;
  memberIds: string[];
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageAt?: number | null;
  announcementTitle?: string;
  announcementSummary?: string;
  announcementDetails?: string;
  e2eeEnabled: boolean;
}

export interface DbChatMember {
  uid: string;
  name: string;
  initial: string;
  role: 'owner' | 'admin' | 'moderator' | 'member';
  muted: boolean;
}

export interface DbMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderInitial: string;
  kind: 'text' | 'e2ee' | 'voice' | 'image' | 'file' | 'game' | 'system';
  text: string;
  ciphertext?: string;
  iv?: string;
  attachmentId?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  durationSec?: number;
  voiceEffect?: VoiceEffect;
  inviteGameId?: string;
  inviteGameType?: GameId | 'truth_dare';
  deleted: boolean;
  pinned: boolean;
  readBy: string[];
  createdAt?: number | null;
}

export interface DbContact {
  contactUid: string;
  name: string;
  username: string;
  initial: string;
  status: string;
  phone?: string;
  blocked: boolean;
}

export interface DbAlert {
  id: string;
  fromUid: string;
  fromName: string;
  fromInitial: string;
  text: string;
  read: boolean;
  targetScreen: 'chat' | 'chats' | 'contacts' | 'games' | 'rooms' | 'watch' | 'live' | 'events';
  targetId?: string;
  createdAt?: number | null;
}

export interface DbRoom {
  id: string;
  title: string;
  subtitle: string;
  kind: 'lounge' | 'watch' | 'live';
  hostId: string;
  hostName: string;
  peopleCount: number;
  isPlaying: boolean;
  positionSec: number;
  videoUrl?: string;
}

export interface DbRoomMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt?: number | null;
}

export interface DbEvent {
  id: string;
  title: string;
  schedule: string;
  location: string;
  creatorId: string;
  attendeeCount: number;
}

export interface DbGameSession {
  id: string;
  type: 'tictactoe' | 'connect4' | 'chess' | 'highcard';
  chatId?: string;
  creatorId: string;
  creatorName: string;
  opponentId?: string;
  opponentName?: string;
  status: 'waiting' | 'active' | 'paused' | 'finished' | 'expired' | 'cancelled' | 'abandoned';
  turnUid?: string;
  boardState: string;
  winnerUid?: string;
  hostUid?: string;
  expiresAt?: string | null;
  completedAt?: string | null;
  version?: number;
  moveSequence?: number;
}

export interface SessionStateResponse {
  authenticated: boolean;
  dbConfigured: boolean;
  googleClientId: string | null;
  neonAuthUrl: string | null;
  neonDataApiUrl: string | null;
  neonRealtimeUrl: string | null;
  objectStorageConfigured: boolean;
  realtimeConfigured: boolean;
  user?: DbUserPublic;
  settings?: AppSettings;
  phone?: string;
  needsUsernameSetup?: boolean;
}

export interface AuthSuccessResponse {
  token: string;
  user: DbUserPublic;
  settings: AppSettings;
  phone: string;
  needsUsernameSetup: boolean;
}

// Held in JS memory only (never localStorage/sessionStorage) alongside HttpOnly session cookie
let inMemoryToken: string | null = null;

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'CampusChat');
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const resp = await fetch(path, {
    ...init,
    // Authenticated API payloads are user-specific. Keep them out of the
    // browser HTTP cache; the service worker also uses NetworkOnly for /api.
    cache: 'no-store',
    credentials: 'include',
    headers,
  });
  let payload: unknown = null;
  try {
    payload = await resp.json();
  } catch {
    payload = null;
  }
  if (!resp.ok) {
    const errMsg =
      payload && typeof payload === 'object' && 'error' in payload && typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Request failed (${resp.status})`;
    throw new Error(errMsg);
  }
  return payload as T;
}

// Topic refresh bus for live updates after mutations & adaptive polling
const topicListeners = new Map<string, Set<() => void>>();

function notifyTopic(topic: string) {
  const set = topicListeners.get(topic);
  if (!set) return;
  for (const fn of set) fn();
}

function createTopicPoller<T>(
  topic: string,
  fetcher: () => Promise<T>,
  onData: (data: T) => void,
  intervalMs = 3500,
  sealConfig?: { topic: SealableTopic; targetId?: string }
): Unsubscribe {
  let active = true;
  let inFlight = false;
  let stopNeonSub: (() => void) | null = null;

  const run = () => {
    if (!active || inFlight) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    inFlight = true;
    fetcher()
      .then((res) => {
        if (active) onData(res);
      })
      .catch(() => {
        // Keep cached view during transient network hiccups
      })
      .finally(() => {
        inFlight = false;
      });
  };

  run();

  let set = topicListeners.get(topic);
  if (!set) {
    set = new Set();
    topicListeners.set(topic, set);
  }
  set.add(run);

  const stopWs = addWsTopicListener((incomingTopic) => {
    if (incomingTopic === topic) {
      run();
    }
  });

  if (sealConfig && isNeonRealtimeAvailable()) {
    subscribeNeonSealedTopic({
      topic: sealConfig.topic,
      targetId: sealConfig.targetId,
      sealQuery: () =>
        apiRequest<{ sealed: SealedLiveQuery<unknown> | null }>('/api/realtime/seal', {
          method: 'POST',
          body: JSON.stringify(sealConfig),
        }),
      onUpdate: run,
    })
      .then((unsub) => {
        if (!unsub) return;
        if (active) {
          stopNeonSub = unsub;
        } else {
          unsub();
        }
      })
      .catch(() => {
        // Keep WS + adaptive polling active when Realtime isn't reachable
      });
  }

  const timer = window.setInterval(() => {
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      run();
    }
  }, intervalMs);

  const onVisible = () => {
    if (document.visibilityState === 'visible') run();
  };
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    active = false;
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    stopWs();
    if (stopNeonSub) stopNeonSub();
    topicListeners.get(topic)?.delete(run);
  };
}

async function syncDeviceE2eeKey(user: DbUserPublic): Promise<DbUserPublic> {
  try {
    const keys = await getOrCreateLocalKeyPair(user.uid);
    if (user.publicKeyJwk !== keys.publicKeyJwk) {
      const res = await apiRequest<{ user: DbUserPublic }>('/api/users/me/keys', {
        method: 'POST',
        body: JSON.stringify({ publicKeyJwk: keys.publicKeyJwk }),
      });
      return res.user;
    }
  } catch {
    // Non-fatal if WebCrypto unavailable
  }
  return user;
}

async function exchangeNeonJwtForSession(jwt: string): Promise<AuthSuccessResponse> {
  const res = await apiRequest<AuthSuccessResponse>('/api/auth/neon-session', {
    method: 'POST',
    body: JSON.stringify({ token: jwt }),
  });
  inMemoryToken = res.token;
  res.user = await syncDeviceE2eeKey(res.user);
  return res;
}

// ---------- Auth & Session ----------
export async function fetchSessionState(): Promise<SessionStateResponse> {
  setWsTokenProvider(() => inMemoryToken);
  const res = await apiRequest<SessionStateResponse>('/api/auth/session');
  configureNeonClient({
    neonAuthUrl: res.neonAuthUrl,
    neonDataApiUrl: res.neonDataApiUrl,
  });
  configureNeonRealtime(res.neonRealtimeUrl);

  if (!res.authenticated && res.neonAuthUrl && res.dbConfigured) {
    const jwt = await neonGetJwtToken();
    if (jwt) {
      try {
        const exchanged = await exchangeNeonJwtForSession(jwt);
        return {
          ...res,
          authenticated: true,
          user: exchanged.user,
          settings: exchanged.settings,
          phone: exchanged.phone,
          needsUsernameSetup: exchanged.needsUsernameSetup,
        };
      } catch {
        // Proceed signed out if Neon Auth session expired
      }
    }
  }

  if (res.authenticated && res.user) {
    res.user = await syncDeviceE2eeKey(res.user);
  }
  return res;
}

export async function signInEmailPass(
  email: string,
  password: string
): Promise<AuthSuccessResponse> {
  if (isNeonAuthConfigured()) {
    try {
      const jwt = await neonSignInEmail(email, password);
      return await exchangeNeonJwtForSession(jwt);
    } catch (neonErr) {
      // Only attempt legacy-account migration when Neon explicitly reports that
      // the identity is absent. Never hide network, CORS, origin, or bad-password
      // failures behind a second authentication system.
      const message = neonErr instanceof Error ? neonErr.message : String(neonErr);
      if (!/user[_ ]not found|account[_ ]not found|no account|not registered/i.test(message)) {
        throw neonErr;
      }
      const fallback = await apiRequest<AuthSuccessResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      inMemoryToken = fallback.token;
      fallback.user = await syncDeviceE2eeKey(fallback.user);
      return fallback;
    }
  }

  const res = await apiRequest<AuthSuccessResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  inMemoryToken = res.token;
  res.user = await syncDeviceE2eeKey(res.user);
  return res;
}

export async function signUpEmailPass(
  email: string,
  password: string,
  displayName: string
): Promise<AuthSuccessResponse | null> {
  if (isNeonAuthConfigured()) {
    await neonSignUpEmail(email, password, displayName);
    return null;
  }
  const res = await apiRequest<AuthSuccessResponse>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password, name: displayName }),
  });
  inMemoryToken = res.token;
  res.user = await syncDeviceE2eeKey(res.user);
  return res;
}

export async function verifyEmailOtpPass(email: string, otp: string, password: string): Promise<AuthSuccessResponse> {
  const jwt = await neonVerifyEmailOtp(email, otp, password);
  return exchangeNeonJwtForSession(jwt);
}

export async function resendEmailVerification(email: string): Promise<void> {
  await neonResendEmailVerification(email);
}

export async function startNeonGoogleSignIn(): Promise<void> {
  await neonSignInWithGoogle();
}

export async function signInWithGoogleCredential(credential: string): Promise<AuthSuccessResponse> {
  const res = await apiRequest<AuthSuccessResponse>('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify({ credential }),
  });
  inMemoryToken = res.token;
  res.user = await syncDeviceE2eeKey(res.user);
  return res;
}

export async function signOutSession(): Promise<void> {
  try {
    await neonSignOut();
    await apiRequest('/api/auth/logout', { method: 'POST' });
  } finally {
    inMemoryToken = null;
    closeTopicWebSocket();
  }
}

// ---------- Users & Profiles ----------
export async function checkUsernameAvailabilityDb(
  handle: string
): Promise<{ available: boolean; clean: string; lower: string }> {
  const clean = handle.trim().replace(/^@+/, '');
  const lower = clean.toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(lower)) {
    return { available: false, clean, lower };
  }
  return apiRequest(`/api/users/username-available?handle=${encodeURIComponent(clean)}`);
}

export async function claimAndSetUsername(newUsername: string): Promise<string> {
  const res = await apiRequest<{ username: string }>('/api/users/username', {
    method: 'POST',
    body: JSON.stringify({ username: newUsername }),
  });
  return res.username;
}

export async function updatePublicProfileDb(patch: Partial<UserProfile>): Promise<DbUserPublic> {
  const res = await apiRequest<{ user: DbUserPublic }>('/api/users/me', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return res.user;
}

export async function updatePrivateSettingsDb(
  patch: Partial<AppSettings> & { ambientLighting?: boolean; phone?: string; usernameChosen?: boolean }
): Promise<{ settings: AppSettings; phone: string }> {
  return apiRequest('/api/users/me/settings', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function lookupUserByUsername(handle: string): Promise<DbUserPublic | null> {
  const clean = handle.trim().replace(/^@+/, '');
  if (clean.length < 3) return null;
  const res = await apiRequest<{ user: DbUserPublic | null }>(
    `/api/users/lookup?username=${encodeURIComponent(clean)}`
  );
  return res.user;
}

export async function listPublicDirectory(excludeUid?: string): Promise<DbUserPublic[]> {
  if (isNeonDataApiConfigured()) {
    const client = getNeonDataApi();
    if (client) {
      try {
        const query = client
          .from('users')
          .select('uid,name,username,username_lower,mode,status,avatar_glyph,theme_color,public_key_jwk,online')
          .order('updated_at', { ascending: false })
          .limit(30);
        const { data, error } = excludeUid
          ? await query.neq('uid', excludeUid)
          : await query;
        if (!error && Array.isArray(data)) {
          return data.map((row) => ({
            uid: String(row.uid || ''),
            name: String(row.name || 'Student'),
            username: String(row.username || ''),
            usernameLower: String(row.username_lower || ''),
            mode: String(row.mode || 'Online'),
            status: String(row.status || 'Online'),
            avatarGlyph: String(row.avatar_glyph || 'C'),
            themeColor: (row.theme_color || 'indigo') as ThemeColorId,
            publicKeyJwk: typeof row.public_key_jwk === 'string' ? row.public_key_jwk : undefined,
            online: Boolean(row.online),
          }));
        }
      } catch {
        // Fall through to Express endpoint if Data API rejects or is warming up
      }
    }
  }
  const res = await apiRequest<{ users: DbUserPublic[] }>('/api/users/directory');
  return res.users;
}

export async function getPublicUser(uid: string): Promise<DbUserPublic | null> {
  const res = await apiRequest<{ user: DbUserPublic | null }>(
    `/api/users/${encodeURIComponent(uid)}`
  );
  return res.user;
}

export async function deleteUserAccountData(): Promise<void> {
  await apiRequest('/api/users/me', { method: 'DELETE' });
  await neonSignOut();
  inMemoryToken = null;
  closeTopicWebSocket();
}

// ---------- Contacts ----------
export function subscribeToContacts(onData: (contacts: DbContact[]) => void): Unsubscribe {
  return createTopicPoller(
    'contacts',
    async () => (await apiRequest<{ contacts: DbContact[] }>('/api/contacts')).contacts,
    onData,
    5000
  );
}

export async function saveContact(peer: DbUserPublic, phone?: string): Promise<void> {
  await apiRequest('/api/contacts', {
    method: 'POST',
    body: JSON.stringify({ contactUid: peer.uid, phone }),
  });
  notifyTopic('contacts');
}

export async function toggleBlockContactDb(contactUid: string, nextBlocked: boolean): Promise<void> {
  await apiRequest(`/api/contacts/${encodeURIComponent(contactUid)}`, {
    method: 'PATCH',
    body: JSON.stringify({ blocked: nextBlocked }),
  });
  notifyTopic('contacts');
}

export async function deleteContactDb(contactUid: string): Promise<void> {
  await apiRequest(`/api/contacts/${encodeURIComponent(contactUid)}`, {
    method: 'DELETE',
  });
  notifyTopic('contacts');
}

// ---------- Chats & Members ----------
export function subscribeToChats(onData: (chats: DbChat[]) => void): Unsubscribe {
  return createTopicPoller(
    'chats',
    async () => (await apiRequest<{ chats: DbChat[] }>('/api/chats')).chats,
    onData,
    3500,
    { topic: 'chats' }
  );
}

export async function getOrCreateDirectChat(peer: DbUserPublic): Promise<string> {
  const res = await apiRequest<{ chatId: string }>('/api/chats/direct', {
    method: 'POST',
    body: JSON.stringify({ peerUid: peer.uid }),
  });
  notifyTopic('chats');
  return res.chatId;
}

export async function createGroupChatDb(
  name: string,
  extraMembers: DbUserPublic[]
): Promise<string> {
  const res = await apiRequest<{ chatId: string }>('/api/chats/group', {
    method: 'POST',
    body: JSON.stringify({
      name,
      memberUids: extraMembers.map((m) => m.uid),
    }),
  });
  notifyTopic('chats');
  return res.chatId;
}

export function subscribeToChatMembers(
  chatId: string,
  onData: (members: DbChatMember[]) => void
): Unsubscribe {
  return createTopicPoller(
    `members:${chatId}`,
    async () =>
      (await apiRequest<{ members: DbChatMember[] }>(`/api/chats/${encodeURIComponent(chatId)}/members`))
        .members,
    onData,
    5000
  );
}

export async function updateMemberRoleDb(
  chatId: string,
  memberUid: string,
  role: DbChatMember['role'],
  muted: boolean
): Promise<void> {
  await apiRequest(
    `/api/chats/${encodeURIComponent(chatId)}/members/${encodeURIComponent(memberUid)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ role, muted }),
    }
  );
  notifyTopic(`members:${chatId}`);
}

export async function updateGroupAnnouncementDb(
  chatId: string,
  summary: string,
  details: string
): Promise<void> {
  await apiRequest(`/api/chats/${encodeURIComponent(chatId)}/announcement`, {
    method: 'PATCH',
    body: JSON.stringify({ summary, details }),
  });
  notifyTopic('chats');
}

export async function leaveGroupChatDb(chatId: string): Promise<void> {
  await apiRequest(`/api/chats/${encodeURIComponent(chatId)}/members/me`, {
    method: 'DELETE',
  });
  notifyTopic('chats');
}

export async function addMembersToGroupDb(
  chatId: string,
  members: Array<{ uid: string; name: string; initial: string }>
): Promise<void> {
  if (members.length === 0) return;
  await apiRequest(`/api/chats/${encodeURIComponent(chatId)}/members`, {
    method: 'POST',
    body: JSON.stringify({ memberUids: members.map((m) => m.uid) }),
  });
  notifyTopic(`members:${chatId}`);
  notifyTopic('chats');
}

// ---------- Messages, E2EE, Voice & Attachments ----------
export function subscribeToMessages(
  chatId: string,
  onData: (messages: DbMessage[]) => void
): Unsubscribe {
  return createTopicPoller(
    `messages:${chatId}`,
    async () =>
      (await apiRequest<{ messages: DbMessage[] }>(`/api/chats/${encodeURIComponent(chatId)}/messages`))
        .messages,
    onData,
    2200,
    { topic: 'messages', targetId: chatId }
  );
}

export async function sendChatMessageDb(opts: {
  chat: DbChat;
  sender: DbUserPublic;
  text: string;
  peerPublicKeyJwk?: string | null;
  kind?: DbMessage['kind'];
  attachment?: { dataUrl: string; mimeType: string; fileName: string; sizeBytes: number };
  durationSec?: number;
  voiceEffect?: VoiceEffect;
  inviteGameId?: string;
  inviteGameType?: GameId;
}): Promise<void> {
  const { chat, sender, text, peerPublicKeyJwk, attachment } = opts;
  let kind: DbMessage['kind'] = opts.kind ?? 'text';
  let storedText = text.slice(0, 2000);
  let ciphertext: string | undefined;
  let iv: string | undefined;

  if (kind === 'text' && chat.type === 'direct' && peerPublicKeyJwk) {
    const keys = await getOrCreateLocalKeyPair(sender.uid);
    const sharedKey = await deriveSharedAesKey(keys.privateKeyJwk, peerPublicKeyJwk);
    const encrypted = await encryptMessage(text, sharedKey);
    kind = 'e2ee';
    ciphertext = encrypted.ciphertext;
    iv = encrypted.iv;
    storedText = 'Encrypted message';
  }

  const preview =
    kind === 'e2ee'
      ? 'Encrypted message'
      : kind === 'voice'
      ? `Voice note (${Math.round(opts.durationSec ?? 0)}s)`
      : kind === 'image'
      ? 'Sent a photo'
      : kind === 'file'
      ? `File: ${attachment?.fileName ?? 'document'}`
      : kind === 'game'
      ? `Invited to play ${opts.inviteGameType}`
      : text;

  await apiRequest(`/api/chats/${encodeURIComponent(chat.id)}/messages`, {
    method: 'POST',
    body: JSON.stringify({
      kind,
      text: storedText,
      ciphertext,
      iv,
      preview,
      attachment,
      durationSec: opts.durationSec,
      voiceEffect: opts.voiceEffect,
      inviteGameId: opts.inviteGameId,
      inviteGameType: opts.inviteGameType,
    }),
  });
  notifyTopic(`messages:${chat.id}`);
  notifyTopic('chats');
}

export async function fetchAttachmentDataUrl(
  chatId: string,
  attachmentId: string
): Promise<string | null> {
  const res = await apiRequest<{ dataUrl: string | null; signedUrl?: string | null }>(
    `/api/chats/${encodeURIComponent(chatId)}/attachments/${encodeURIComponent(attachmentId)}`
  );
  return res.signedUrl || res.dataUrl || null;
}

export async function markMessageReadDb(chatId: string, messageId: string): Promise<void> {
  await apiRequest(
    `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}/read`,
    { method: 'POST' }
  ).catch(() => {});
}

export async function togglePinMessageDb(
  chatId: string,
  messageId: string,
  nextPinned: boolean
): Promise<void> {
  await apiRequest(
    `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}/pin`,
    {
      method: 'PATCH',
      body: JSON.stringify({ pinned: nextPinned }),
    }
  );
  notifyTopic(`messages:${chatId}`);
}

export async function softDeleteMessageDb(chatId: string, messageId: string): Promise<void> {
  await apiRequest(
    `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}`,
    { method: 'DELETE' }
  );
  notifyTopic(`messages:${chatId}`);
}

// ---------- Rooms, Watch Party & Live Streams ----------
export function subscribeToRooms(onData: (rooms: DbRoom[]) => void): Unsubscribe {
  return createTopicPoller(
    'rooms',
    async () => (await apiRequest<{ rooms: DbRoom[] }>('/api/rooms')).rooms,
    onData,
    4500,
    { topic: 'rooms' }
  );
}

export async function createRoomDb(
  title: string,
  kind: DbRoom['kind'],
  videoUrl?: string
): Promise<string> {
  const res = await apiRequest<{ id: string }>('/api/rooms', {
    method: 'POST',
    body: JSON.stringify({ title, kind, videoUrl }),
  });
  notifyTopic('rooms');
  return res.id;
}

export async function updateRoomPlaybackDb(
  roomId: string,
  isPlaying: boolean,
  positionSec: number
): Promise<void> {
  await apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/playback`, {
    method: 'PATCH',
    body: JSON.stringify({ isPlaying, positionSec }),
  });
  notifyTopic('rooms');
}

export function subscribeToRoomMessages(
  roomId: string,
  onData: (msgs: DbRoomMessage[]) => void
): Unsubscribe {
  return createTopicPoller(
    `room_messages:${roomId}`,
    async () =>
      (await apiRequest<{ messages: DbRoomMessage[] }>(
        `/api/rooms/${encodeURIComponent(roomId)}/messages`
      )).messages,
    onData,
    2500,
    { topic: 'room_messages', targetId: roomId }
  );
}

export async function joinRoomDb(roomId: string): Promise<void> {
  await apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/join`, { method: 'POST' });
  notifyTopic('rooms');
}

export async function sendRoomMessageDb(roomId: string, text: string): Promise<void> {
  await apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/messages`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
  notifyTopic(`room_messages:${roomId}`);
}

// ---------- Events ----------
export function subscribeToEvents(
  onData: (data: { events: DbEvent[]; goingIds: Set<string> }) => void
): Unsubscribe {
  return createTopicPoller(
    'events',
    async () => {
      const res = await apiRequest<{ events: DbEvent[]; goingIds: string[] }>('/api/events');
      return { events: res.events, goingIds: new Set(res.goingIds) };
    },
    onData,
    6000
  );
}

export async function createEventDb(
  title: string,
  schedule: string,
  location: string
): Promise<string> {
  const res = await apiRequest<{ id: string }>('/api/events', {
    method: 'POST',
    body: JSON.stringify({ title, schedule, location }),
  });
  notifyTopic('events');
  return res.id;
}

export async function toggleEventRsvpDb(
  eventId: string,
  currentlyGoing: boolean
): Promise<void> {
  await apiRequest(`/api/events/${encodeURIComponent(eventId)}/rsvp`, {
    method: 'POST',
    body: JSON.stringify({ currentlyGoing }),
  });
  notifyTopic('events');
}

// ---------- Alerts ----------
export function subscribeToAlerts(onData: (alerts: DbAlert[]) => void): Unsubscribe {
  return createTopicPoller(
    'alerts',
    async () => (await apiRequest<{ alerts: DbAlert[] }>('/api/alerts')).alerts,
    onData,
    4500,
    { topic: 'alerts' }
  );
}

export async function markAlertReadDb(alertId: string): Promise<void> {
  await apiRequest(`/api/alerts/${encodeURIComponent(alertId)}/read`, { method: 'POST' });
  notifyTopic('alerts');
}

export async function markAllAlertsReadDb(): Promise<void> {
  await apiRequest('/api/alerts/read-all', { method: 'POST' });
  notifyTopic('alerts');
}

// ---------- Multiplayer Games ----------
export function subscribeToGames(onData: (games: DbGameSession[]) => void): Unsubscribe {
  return createTopicPoller(
    'games',
    async () => (await apiRequest<{ games: DbGameSession[] }>('/api/games')).games,
    onData,
    2500,
    { topic: 'games' }
  );
}

export async function createMultiplayerGameDb(
  type: 'tictactoe' | 'connect4' | 'chess' | 'highcard',
  initialBoard: string,
  chatId?: string
): Promise<string> {
  const clientRequestId = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : 'game-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  const res = await apiRequest<{ id: string }>('/api/games', {
    method: 'POST',
    body: JSON.stringify({ type, initialBoard, chatId, clientRequestId }),
  });
  notifyTopic('games');
  return res.id;
}

export async function joinMultiplayerGameDb(gameId: string): Promise<void> {
  await apiRequest(`/api/games/${encodeURIComponent(gameId)}/join`, { method: 'POST' });
  notifyTopic('games');
}

export async function resumeMultiplayerGameDb(gameId: string): Promise<void> {
  await apiRequest(`/api/games/${encodeURIComponent(gameId)}/resume`, { method: 'POST' });
  notifyTopic('games');
}

export async function rematchMultiplayerGameDb(gameId: string): Promise<string> {
  const result = await apiRequest<{ id: string }>(`/api/games/${encodeURIComponent(gameId)}/rematch`, { method: 'POST' });
  notifyTopic('games');
  return result.id;
}

export async function deleteMultiplayerGameDb(gameId: string): Promise<void> {
  await apiRequest(`/api/games/${encodeURIComponent(gameId)}`, { method: 'DELETE' });
  notifyTopic('games');
}

export async function leaveRoomDb(roomId: string): Promise<void> {
  await apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/leave`, { method: 'POST' });
  notifyTopic('rooms');
}

export async function deleteRoomDb(roomId: string): Promise<void> {
  await apiRequest(`/api/rooms/${encodeURIComponent(roomId)}`, { method: 'DELETE' });
  notifyTopic('rooms');
}

export async function heartbeatRoomDb(roomId: string): Promise<void> {
  await apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/heartbeat`, { method: 'POST' });
}

export async function drawHighCardDb(gameId: string): Promise<void> {
  const idempotencyKey = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : 'draw-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  await apiRequest('/api/games/' + encodeURIComponent(gameId) + '/draw-card', { method: 'POST', body: JSON.stringify({ idempotencyKey }) });
  notifyTopic('games');
}

export async function submitGameMoveDb(
  gameId: string,
  action: { index: number } | { column: number }
): Promise<void> {
  const idempotencyKey = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : 'move-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  await apiRequest(`/api/games/${encodeURIComponent(gameId)}/move`, {
    method: 'POST',
    body: JSON.stringify({ action, idempotencyKey }),
  });
  notifyTopic('games');
}

// ---------- Private, chat-scoped Truth or Dare ----------
export interface TruthDareSession {
  id: string;
  chatId: string;
  hostUid: string;
  status: 'active' | 'finished' | 'expired';
  playerOrder: string[];
  currentIndex: number;
  lastActivityAt?: string;
  expiresAt?: string | null;
  currentUid: string;
  askerUid: string;
  phase: 'choose' | 'prompt' | 'answer';
  currentKind: 'truth' | 'dare' | null;
  roundNumber: number;
}
export interface TruthDareTurn {
  id: string;
  roundNumber: number;
  selectedUid: string;
  askerUid: string;
  kind: 'truth' | 'dare';
  prompt: string;
  answer: string;
  private: boolean;
  completedAt: string;
}
export interface TruthDareState {
  session: TruthDareSession | null;
  history: TruthDareTurn[];
  currentPrompt: string | null;
  currentAnswer: string | null;
}
export function subscribeToTruthDare(chatId: string, onData: (state: TruthDareState) => void): Unsubscribe {
  return createTopicPoller(
    'truth_dare',
    () => apiRequest<TruthDareState>(`/api/truth-or-dare/chat/${encodeURIComponent(chatId)}`),
    onData,
    2200
  );
}
export async function startTruthDare(chatId: string, playerIds: string[], order: 'clockwise' | 'random'): Promise<string> {
  const result = await apiRequest<{ id: string }>('/api/truth-or-dare/start', {
    method: 'POST', body: JSON.stringify({ chatId, playerIds, order }),
  });
  notifyTopic('truth_dare');
  return result.id;
}
export async function chooseTruthDare(sessionId: string, kind: 'truth' | 'dare'): Promise<void> {
  await apiRequest(`/api/truth-or-dare/${encodeURIComponent(sessionId)}/choice`, { method: 'POST', body: JSON.stringify({ kind }) });
  notifyTopic('truth_dare');
}
export async function submitTruthDarePrompt(sessionId: string, prompt: string): Promise<void> {
  await apiRequest(`/api/truth-or-dare/${encodeURIComponent(sessionId)}/prompt`, { method: 'POST', body: JSON.stringify({ prompt }) });
  notifyTopic('truth_dare');
}
export async function submitTruthDareAnswer(sessionId: string, answer: string): Promise<void> {
  await apiRequest(`/api/truth-or-dare/${encodeURIComponent(sessionId)}/answer`, { method: 'POST', body: JSON.stringify({ answer }) });
  notifyTopic('truth_dare');
}
export async function skipTruthDareTurn(sessionId: string): Promise<void> {
  await apiRequest(`/api/truth-or-dare/${encodeURIComponent(sessionId)}/skip`, { method: 'POST' });
  notifyTopic('truth_dare');
}
export async function endTruthDare(sessionId: string): Promise<void> {
  await apiRequest(`/api/truth-or-dare/${encodeURIComponent(sessionId)}/end`, { method: 'POST' });
  notifyTopic('truth_dare');
}

// ---------- Starter Seed ----------
export async function seedStarterRoomsAndEvents(): Promise<void> {
  await apiRequest('/api/starter-seed', { method: 'POST' });
  notifyTopic('rooms');
  notifyTopic('events');
}
