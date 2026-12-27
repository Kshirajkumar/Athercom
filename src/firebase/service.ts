import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './config';
import {
  deriveSharedAesKey,
  encryptMessage,
  getOrCreateLocalKeyPair,
} from '../utils/crypto';
import type { AppSettings, ThemeColorId, UserProfile, GameId } from '../types';
import type { VoiceEffect } from '../utils/media';

export interface DbUserPublic {
  uid: string;
  name: string;
  username: string;
  usernameLower: string;
  mode?: string;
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
  lastMessageSenderId?: string;
  lastMessageAt?: Timestamp | null;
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
  inviteGameType?: GameId;
  deleted: boolean;
  pinned: boolean;
  readBy: string[];
  createdAt?: Timestamp | null;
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
  createdAt?: Timestamp | null;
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
  createdAt?: Timestamp | null;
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
  type: 'tictactoe' | 'connect4' | 'chess';
  chatId?: string;
  creatorId: string;
  creatorName: string;
  opponentId?: string;
  opponentName?: string;
  status: 'waiting' | 'active' | 'finished';
  turnUid?: string;
  boardState: string;
  winnerUid?: string;
}

// ---------- Auth ----------
export async function signInWithGooglePopup(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signInEmailPass(email: string, password: string): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email, password);
  return result.user;
}

export async function signUpEmailPass(
  email: string,
  password: string,
  displayName: string
): Promise<User> {
  const result = await createUserWithEmailAndPassword(auth, email, password);
  if (displayName.trim()) {
    await updateProfile(result.user, { displayName: displayName.trim().slice(0, 60) });
  }
  try {
    await sendEmailVerification(result.user);
  } catch {
    // Email verification may be throttled in dev
  }
  return result.user;
}

export async function resendVerificationEmail(): Promise<void> {
  if (auth.currentUser) {
    await sendEmailVerification(auth.currentUser);
  }
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

// ---------- User Profile & Keys ----------
export async function ensureUserDocs(
  user: User
): Promise<{
  publicProfile: DbUserPublic;
  settings: AppSettings;
  phone: string;
  needsUsernameSetup: boolean;
}> {
  const pubRef = doc(db, 'users', user.uid);
  const privRef = doc(db, 'users', user.uid, 'private', 'info');
  const keys = await getOrCreateLocalKeyPair(user.uid);

  let pubData: DbUserPublic | null = null;
  let createdFreshAccount = false;
  try {
    const snap = await getDoc(pubRef);
    if (snap.exists()) {
      pubData = snap.data() as DbUserPublic;
      if (pubData.publicKeyJwk !== keys.publicKeyJwk || !pubData.online) {
        await updateDoc(pubRef, {
          publicKeyJwk: keys.publicKeyJwk,
          online: true,
          updatedAt: serverTimestamp(),
        });
        pubData = { ...pubData, publicKeyJwk: keys.publicKeyJwk, online: true };
      }
    } else {
      createdFreshAccount = true;
      const baseName = (user.displayName || user.email?.split('@')[0] || 'Student').slice(0, 40);
      const rawHandle = baseName.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 14) || 'student';
      const fallbackHandle = `${rawHandle}${user.uid.slice(0, 4).toLowerCase()}`.slice(0, 20);
      const nextPub = {
        uid: user.uid,
        name: baseName,
        username: fallbackHandle,
        usernameLower: fallbackHandle,
        mode: 'Exam mode',
        status: 'Online',
        avatarGlyph: baseName.charAt(0).toUpperCase() || 'C',
        themeColor: 'indigo' as ThemeColorId,
        publicKeyJwk: keys.publicKeyJwk,
        online: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(pubRef, nextPub);
      await setDoc(doc(db, 'usernames', fallbackHandle), {
        uid: user.uid,
        username: fallbackHandle,
        createdAt: serverTimestamp(),
      }).catch(() => {});
      pubData = {
        uid: user.uid,
        name: nextPub.name,
        username: nextPub.username,
        usernameLower: nextPub.usernameLower,
        mode: nextPub.mode,
        status: nextPub.status,
        avatarGlyph: nextPub.avatarGlyph,
        themeColor: nextPub.themeColor,
        publicKeyJwk: keys.publicKeyJwk,
        online: true,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }

  let settings: AppSettings = {
    theme: 'system',
    showLastSeen: true,
    readReceipts: true,
    showPreviews: false,
    pushEnabled: true,
    soundsAndMotion: true,
  };
  let phone = '';
  let needsUsernameSetup = createdFreshAccount;

  try {
    const privSnap = await getDoc(privRef);
    if (privSnap.exists()) {
      const d = privSnap.data();
      settings = {
        theme: (d.theme as AppSettings['theme']) || 'system',
        showLastSeen: Boolean(d.showLastSeen ?? true),
        readReceipts: Boolean(d.readReceipts ?? true),
        showPreviews: Boolean(d.showPreviews ?? false),
        pushEnabled: Boolean(d.pushEnabled ?? true),
        soundsAndMotion: Boolean(d.soundsAndMotion ?? true),
      };
      phone = typeof d.phone === 'string' ? d.phone : '';
      if (d.usernameChosen === false) {
        needsUsernameSetup = true;
      } else if (d.usernameChosen === true) {
        needsUsernameSetup = false;
      }
    } else {
      await setDoc(privRef, {
        uid: user.uid,
        email: (user.email || `${user.uid}@campus.local`).slice(0, 160),
        theme: 'system',
        showLastSeen: true,
        readReceipts: true,
        showPreviews: false,
        pushEnabled: true,
        soundsAndMotion: true,
        ambientLighting: true,
        phone: '',
        usernameChosen: !createdFreshAccount,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/private/info`);
  }

  return { publicProfile: pubData!, settings, phone, needsUsernameSetup };
}

export async function checkUsernameAvailabilityDb(
  handle: string,
  currentUid?: string
): Promise<{ available: boolean; clean: string; lower: string }> {
  const clean = handle.trim().replace(/^@+/, '');
  const lower = clean.toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(lower)) {
    return { available: false, clean, lower };
  }
  try {
    const snap = await getDoc(doc(db, 'usernames', lower));
    if (!snap.exists()) {
      return { available: true, clean, lower };
    }
    const ownerUid = snap.data().uid as string | undefined;
    return { available: Boolean(currentUid && ownerUid === currentUid), clean, lower };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `usernames/${lower}`);
  }
}

export async function claimAndSetUsername(
  uid: string,
  newUsername: string,
  previousUsername?: string
): Promise<string> {
  const clean = newUsername.trim().replace(/^@+/, '');
  const lower = clean.toLowerCase();
  const handleRef = doc(db, 'usernames', lower);
  const pubRef = doc(db, 'users', uid);
  const privRef = doc(db, 'users', uid, 'private', 'info');

  try {
    const existing = await getDoc(handleRef);
    if (existing.exists() && existing.data().uid !== uid) {
      throw new Error('That @username is already taken.');
    }
    const batch = writeBatch(db);
    if (!existing.exists()) {
      batch.set(handleRef, {
        uid,
        username: clean,
        createdAt: serverTimestamp(),
      });
    }
    const prevLower = (previousUsername ?? '').trim().replace(/^@+/, '').toLowerCase();
    if (prevLower && prevLower !== lower && /^[a-z0-9_]{3,20}$/.test(prevLower)) {
      const prevRef = doc(db, 'usernames', prevLower);
      const prevSnap = await getDoc(prevRef);
      if (prevSnap.exists() && prevSnap.data().uid === uid) {
        batch.delete(prevRef);
      }
    }
    batch.update(pubRef, {
      username: clean,
      usernameLower: lower,
      updatedAt: serverTimestamp(),
    });
    batch.update(privRef, {
      usernameChosen: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return clean;
  } catch (error) {
    if (error instanceof Error && error.message.includes('already taken')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `usernames/${lower}`);
  }
}

export async function updatePublicProfileDb(
  uid: string,
  patch: Partial<UserProfile>,
  previousUsername?: string
): Promise<void> {
  if (patch.username !== undefined) {
    const nextClean = patch.username.trim().replace(/^@+/, '');
    const prevClean = (previousUsername ?? '').trim().replace(/^@+/, '');
    if (nextClean.toLowerCase() !== prevClean.toLowerCase()) {
      await claimAndSetUsername(uid, nextClean, prevClean);
    }
  }
  const pubRef = doc(db, 'users', uid);
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) payload.name = patch.name.slice(0, 60);
  if (patch.mode !== undefined) payload.mode = patch.mode.slice(0, 40);
  if (patch.status !== undefined) payload.status = patch.status.slice(0, 40);
  if (patch.avatarGlyph !== undefined) payload.avatarGlyph = patch.avatarGlyph.slice(0, 4);
  if (patch.themeColor !== undefined) payload.themeColor = patch.themeColor;
  if (Object.keys(payload).length > 1) {
    try {
      await updateDoc(pubRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  }
}

export async function updatePrivateSettingsDb(
  uid: string,
  patch: Partial<AppSettings> & { ambientLighting?: boolean; phone?: string; usernameChosen?: boolean }
): Promise<void> {
  const privRef = doc(db, 'users', uid, 'private', 'info');
  const sanitized = { ...patch };
  if (sanitized.phone !== undefined) {
    sanitized.phone = sanitized.phone.trim().slice(0, 24);
  }
  try {
    await updateDoc(privRef, {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/private/info`);
  }
}

export async function lookupUserByUsername(handle: string): Promise<DbUserPublic | null> {
  const lower = handle.trim().replace(/^@+/, '').toLowerCase();
  if (lower.length < 3) return null;
  try {
    const claimSnap = await getDoc(doc(db, 'usernames', lower));
    if (claimSnap.exists()) {
      const targetUid = claimSnap.data().uid as string;
      const pubSnap = await getDoc(doc(db, 'users', targetUid));
      if (pubSnap.exists()) return pubSnap.data() as DbUserPublic;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `usernames/${lower}`);
  }
}

export async function listPublicDirectory(excludeUid: string): Promise<DbUserPublic[]> {
  try {
    const q = query(
      collection(db, 'users'),
      where('themeColor', 'in', ['indigo', 'violet', 'teal', 'rose', 'ocean']),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as DbUserPublic)
      .filter((u) => u.uid !== excludeUid);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function getPublicUser(uid: string): Promise<DbUserPublic | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as DbUserPublic) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }
}

// ---------- Contacts ----------
export function subscribeToContacts(
  uid: string,
  onData: (contacts: DbContact[]) => void
): Unsubscribe {
  const path = `users/${uid}/contacts`;
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as DbContact));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function saveContact(
  uid: string,
  peer: DbUserPublic,
  phone?: string
): Promise<void> {
  const path = `users/${uid}/contacts/${peer.uid}`;
  try {
    await setDoc(doc(db, 'users', uid, 'contacts', peer.uid), {
      contactUid: peer.uid,
      name: peer.name,
      username: peer.username,
      initial: peer.avatarGlyph.slice(0, 1).toUpperCase(),
      status: peer.status || 'Online',
      ...(phone && phone.trim().length > 0 ? { phone: phone.trim().slice(0, 24) } : {}),
      blocked: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleBlockContactDb(
  uid: string,
  contactUid: string,
  nextBlocked: boolean
): Promise<void> {
  const path = `users/${uid}/contacts/${contactUid}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'contacts', contactUid), {
      blocked: nextBlocked,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteContactDb(uid: string, contactUid: string): Promise<void> {
  const path = `users/${uid}/contacts/${contactUid}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'contacts', contactUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Chats & Members ----------
export function subscribeToChats(
  uid: string,
  onData: (chats: DbChat[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'chats'),
    where('memberIds', 'array-contains', uid),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DbChat, 'id'>) }));
      list.sort((a, b) => {
        const ta = a.lastMessageAt?.toMillis?.() ?? 0;
        const tb = b.lastMessageAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'chats')
  );
}

export async function getOrCreateDirectChat(
  me: DbUserPublic,
  peer: DbUserPublic
): Promise<string> {
  const sorted = [me.uid, peer.uid].sort();
  const chatId = `dm_${sorted[0]}_${sorted[1]}`.slice(0, 120);
  const chatRef = doc(db, 'chats', chatId);
  try {
    const existing = await getDoc(chatRef);
    if (existing.exists()) return chatId;

    const batch = writeBatch(db);
    batch.set(chatRef, {
      type: 'direct',
      name: peer.name,
      initial: peer.avatarGlyph.slice(0, 1).toUpperCase(),
      ownerId: me.uid,
      memberIds: [me.uid, peer.uid],
      lastMessageText: 'Encrypted chat ready',
      lastMessageSenderId: me.uid,
      lastMessageAt: serverTimestamp(),
      e2eeEnabled: Boolean(peer.publicKeyJwk),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'chats', chatId, 'members', me.uid), {
      uid: me.uid,
      name: me.name,
      initial: me.avatarGlyph.slice(0, 1).toUpperCase(),
      role: 'owner',
      muted: false,
      joinedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'chats', chatId, 'members', peer.uid), {
      uid: peer.uid,
      name: peer.name,
      initial: peer.avatarGlyph.slice(0, 1).toUpperCase(),
      role: 'member',
      muted: false,
      joinedAt: serverTimestamp(),
    });
    await batch.commit();
    return chatId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chats/${chatId}`);
  }
}

export async function createGroupChatDb(
  me: DbUserPublic,
  name: string,
  extraMembers: DbUserPublic[]
): Promise<string> {
  const chatRef = doc(collection(db, 'chats'));
  const chatId = chatRef.id;
  const memberIds = Array.from(new Set([me.uid, ...extraMembers.map((m) => m.uid)])).slice(0, 25);

  try {
    const batch = writeBatch(db);
    batch.set(chatRef, {
      type: 'group',
      name: name.trim().slice(0, 80),
      initial: name.trim().charAt(0).toUpperCase() || 'G',
      ownerId: me.uid,
      memberIds,
      lastMessageText: 'Group created',
      lastMessageSenderId: me.uid,
      lastMessageAt: serverTimestamp(),
      announcementTitle: 'Announcement',
      announcementSummary: `Welcome to ${name.trim().slice(0, 60)}`,
      announcementDetails: 'Admins and moderators can pin updates, manage member roles, and moderate messages.',
      e2eeEnabled: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'chats', chatId, 'members', me.uid), {
      uid: me.uid,
      name: me.name,
      initial: me.avatarGlyph.slice(0, 1).toUpperCase(),
      role: 'owner',
      muted: false,
      joinedAt: serverTimestamp(),
    });
    for (const peer of extraMembers) {
      if (peer.uid === me.uid) continue;
      batch.set(doc(db, 'chats', chatId, 'members', peer.uid), {
        uid: peer.uid,
        name: peer.name,
        initial: peer.avatarGlyph.slice(0, 1).toUpperCase(),
        role: 'member',
        muted: false,
        joinedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return chatId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chats/${chatId}`);
  }
}

export function subscribeToChatMembers(
  chatId: string,
  onData: (members: DbChatMember[]) => void
): Unsubscribe {
  const path = `chats/${chatId}/members`;
  const q = query(collection(db, path), limit(25));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as DbChatMember)),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function updateMemberRoleDb(
  chatId: string,
  memberUid: string,
  role: DbChatMember['role'],
  muted: boolean
): Promise<void> {
  const path = `chats/${chatId}/members/${memberUid}`;
  try {
    await updateDoc(doc(db, 'chats', chatId, 'members', memberUid), { role, muted });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateGroupAnnouncementDb(
  chatId: string,
  summary: string,
  details: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'chats', chatId), {
      announcementSummary: summary.slice(0, 200),
      announcementDetails: details.slice(0, 600),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chats/${chatId}`);
  }
}

export async function leaveGroupChatDb(chatId: string, uid: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'chats', chatId), {
      memberIds: arrayRemove(uid),
      updatedAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'chats', chatId, 'members', uid));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chats/${chatId}`);
  }
}

export async function addMembersToGroupDb(
  chatId: string,
  members: Array<{ uid: string; name: string; initial: string }>
): Promise<void> {
  if (members.length === 0) return;
  try {
    const batch = writeBatch(db);
    const ids = members.map((m) => m.uid);
    batch.update(doc(db, 'chats', chatId), {
      memberIds: arrayUnion(...ids),
      updatedAt: serverTimestamp(),
    });
    for (const m of members) {
      batch.set(doc(db, 'chats', chatId, 'members', m.uid), {
        uid: m.uid,
        name: m.name.slice(0, 60),
        initial: (m.initial.slice(0, 1) || m.name.charAt(0) || 'C').toUpperCase(),
        role: 'member',
        muted: false,
        joinedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chats/${chatId}`);
  }
}

// ---------- Messages, E2EE, Voice & Attachments ----------
export function subscribeToMessages(
  chatId: string,
  onData: (messages: DbMessage[]) => void
): Unsubscribe {
  const path = `chats/${chatId}/messages`;
  const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DbMessage, 'id'>) })));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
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
  const messagesCol = collection(db, 'chats', chat.id, 'messages');
  const msgRef = doc(messagesCol);
  const path = `chats/${chat.id}/messages/${msgRef.id}`;

  let kind: DbMessage['kind'] = opts.kind ?? 'text';
  let storedText = text.slice(0, 2000);
  let ciphertext: string | undefined;
  let iv: string | undefined;
  let attachmentId: string | undefined;

  try {
    // Upload small inline attachment in separate doc first
    if (attachment) {
      const attRef = doc(collection(db, 'chats', chat.id, 'attachments'));
      attachmentId = attRef.id;
      await setDoc(attRef, {
        ownerId: sender.uid,
        dataUrl: attachment.dataUrl,
        mimeType: attachment.mimeType.slice(0, 80),
        fileName: attachment.fileName.slice(0, 140),
        sizeBytes: Math.min(attachment.sizeBytes, 400000),
        createdAt: serverTimestamp(),
      });
    }

    // Real Web Crypto E2EE for 1:1 direct text chats when peer public key exists
    if (kind === 'text' && chat.type === 'direct' && peerPublicKeyJwk) {
      const keys = await getOrCreateLocalKeyPair(sender.uid);
      const sharedKey = await deriveSharedAesKey(keys.privateKeyJwk, peerPublicKeyJwk);
      const encrypted = await encryptMessage(text, sharedKey);
      kind = 'e2ee';
      ciphertext = encrypted.ciphertext;
      iv = encrypted.iv;
      storedText = 'Encrypted message';
    }

    const payload: Record<string, unknown> = {
      senderId: sender.uid,
      senderName: sender.name.slice(0, 60),
      senderInitial: sender.avatarGlyph.slice(0, 1).toUpperCase(),
      kind,
      text: storedText,
      deleted: false,
      pinned: false,
      readBy: [sender.uid],
      createdAt: serverTimestamp(),
    };
    if (ciphertext && iv) {
      payload.ciphertext = ciphertext;
      payload.iv = iv;
    }
    if (attachmentId && attachment) {
      payload.attachmentId = attachmentId;
      payload.fileName = attachment.fileName.slice(0, 140);
      payload.mimeType = attachment.mimeType.slice(0, 80);
      payload.sizeBytes = Math.min(attachment.sizeBytes, 400000);
    }
    if (opts.durationSec !== undefined) payload.durationSec = Math.min(120, Math.max(0, opts.durationSec));
    if (opts.voiceEffect) payload.voiceEffect = opts.voiceEffect;
    if (opts.inviteGameId) payload.inviteGameId = opts.inviteGameId;
    if (opts.inviteGameType) payload.inviteGameType = opts.inviteGameType;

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

    const batch = writeBatch(db);
    batch.set(msgRef, payload);
    batch.update(doc(db, 'chats', chat.id), {
      lastMessageText: preview.slice(0, 160),
      lastMessageSenderId: sender.uid,
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    // Send alert to other chat members (best-effort)
    const recipients = chat.memberIds.filter((id) => id !== sender.uid).slice(0, 5);
    for (const rUid of recipients) {
      await setDoc(doc(collection(db, 'users', rUid, 'alerts')), {
        fromUid: sender.uid,
        fromName: sender.name.slice(0, 60),
        fromInitial: sender.avatarGlyph.slice(0, 1).toUpperCase(),
        text: preview.slice(0, 120),
        read: false,
        targetScreen: 'chat',
        targetId: chat.id,
        createdAt: serverTimestamp(),
      }).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAttachmentDataUrl(
  chatId: string,
  attachmentId: string
): Promise<string | null> {
  const path = `chats/${chatId}/attachments/${attachmentId}`;
  try {
    const snap = await getDoc(doc(db, 'chats', chatId, 'attachments', attachmentId));
    if (!snap.exists()) return null;
    return (snap.data().dataUrl as string) || null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function markMessageReadDb(
  chatId: string,
  messageId: string,
  uid: string
): Promise<void> {
  const path = `chats/${chatId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'chats', chatId, 'messages', messageId), {
      readBy: arrayUnion(uid),
    });
  } catch {
    // Non-fatal read-receipt error
  }
}

export async function togglePinMessageDb(
  chatId: string,
  messageId: string,
  nextPinned: boolean
): Promise<void> {
  const path = `chats/${chatId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'chats', chatId, 'messages', messageId), {
      pinned: nextPinned,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function softDeleteMessageDb(
  chatId: string,
  messageId: string
): Promise<void> {
  const path = `chats/${chatId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'chats', chatId, 'messages', messageId), {
      deleted: true,
      text: 'Message removed',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------- Rooms, Watch Party, Live Streams ----------
export function subscribeToRooms(onData: (rooms: DbRoom[]) => void): Unsubscribe {
  const q = query(
    collection(db, 'rooms'),
    where('kind', 'in', ['lounge', 'watch', 'live']),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DbRoom, 'id'>) }))),
    (err) => handleFirestoreError(err, OperationType.LIST, 'rooms')
  );
}

export async function createRoomDb(
  host: DbUserPublic,
  title: string,
  kind: DbRoom['kind'],
  videoUrl?: string
): Promise<string> {
  const ref = doc(collection(db, 'rooms'));
  try {
    await setDoc(ref, {
      title: title.trim().slice(0, 80),
      subtitle: kind === 'watch' ? `Hosted by ${host.name}` : '1 person inside',
      kind,
      hostId: host.uid,
      hostName: host.name.slice(0, 60),
      peopleCount: 1,
      isPlaying: kind === 'watch',
      positionSec: 0,
      ...(videoUrl ? { videoUrl: videoUrl.slice(0, 300) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${ref.id}`);
  }
}

export async function updateRoomPlaybackDb(
  roomId: string,
  isPlaying: boolean,
  positionSec: number
): Promise<void> {
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      isPlaying,
      positionSec: Math.max(0, Math.round(positionSec)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomId}`);
  }
}

export function subscribeToRoomMessages(
  roomId: string,
  onData: (msgs: DbRoomMessage[]) => void
): Unsubscribe {
  const path = `rooms/${roomId}/messages`;
  const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(80));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DbRoomMessage, 'id'>) }))),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function sendRoomMessageDb(
  roomId: string,
  sender: DbUserPublic,
  text: string
): Promise<void> {
  const path = `rooms/${roomId}/messages`;
  try {
    await setDoc(doc(collection(db, path)), {
      senderId: sender.uid,
      senderName: sender.name.slice(0, 60),
      text: text.trim().slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ---------- Events ----------
export function subscribeToEvents(onData: (events: DbEvent[]) => void): Unsubscribe {
  const q = query(collection(db, 'events'), where('attendeeCount', '>=', 0), limit(40));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DbEvent, 'id'>) }))),
    (err) => handleFirestoreError(err, OperationType.LIST, 'events')
  );
}

export async function createEventDb(
  creator: DbUserPublic,
  title: string,
  schedule: string,
  location: string
): Promise<string> {
  const ref = doc(collection(db, 'events'));
  try {
    const batch = writeBatch(db);
    batch.set(ref, {
      title: title.trim().slice(0, 80),
      schedule: schedule.trim().slice(0, 80),
      location: location.trim().slice(0, 80),
      creatorId: creator.uid,
      attendeeCount: 1,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'events', ref.id, 'rsvps', creator.uid), {
      uid: creator.uid,
      displayName: creator.name.slice(0, 60),
      status: 'going',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `events/${ref.id}`);
  }
}

export async function toggleEventRsvpDb(
  eventId: string,
  user: DbUserPublic,
  currentlyGoing: boolean
): Promise<void> {
  const rsvpRef = doc(db, 'events', eventId, 'rsvps', user.uid);
  const evRef = doc(db, 'events', eventId);
  try {
    const batch = writeBatch(db);
    if (currentlyGoing) {
      batch.delete(rsvpRef);
      batch.update(evRef, { attendeeCount: increment(-1) });
    } else {
      batch.set(rsvpRef, {
        uid: user.uid,
        displayName: user.name.slice(0, 60),
        status: 'going',
        createdAt: serverTimestamp(),
      });
      batch.update(evRef, { attendeeCount: increment(1) });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `events/${eventId}`);
  }
}

export async function getUserEventRsvps(eventIds: string[], uid: string): Promise<Set<string>> {
  const going = new Set<string>();
  for (const id of eventIds.slice(0, 20)) {
    try {
      const snap = await getDoc(doc(db, 'events', id, 'rsvps', uid));
      if (snap.exists()) going.add(id);
    } catch {
      // Ignore individual read issue
    }
  }
  return going;
}

// ---------- Alerts ----------
export function subscribeToAlerts(
  uid: string,
  onData: (alerts: DbAlert[]) => void
): Unsubscribe {
  const path = `users/${uid}/alerts`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(40));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DbAlert, 'id'>) }))),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function markAlertReadDb(uid: string, alertId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'alerts', alertId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/alerts/${alertId}`);
  }
}

export async function markAllAlertsReadDb(uid: string, alertIds: string[]): Promise<void> {
  if (alertIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const id of alertIds.slice(0, 40)) {
      batch.update(doc(db, 'users', uid, 'alerts', id), { read: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/alerts`);
  }
}

// ---------- Multiplayer Games ----------
export function subscribeToGames(onData: (games: DbGameSession[]) => void): Unsubscribe {
  const q = query(
    collection(db, 'games'),
    where('status', 'in', ['waiting', 'active', 'finished']),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DbGameSession, 'id'>) }))),
    (err) => handleFirestoreError(err, OperationType.LIST, 'games')
  );
}

export async function createMultiplayerGameDb(
  creator: DbUserPublic,
  type: 'tictactoe' | 'connect4' | 'chess',
  initialBoard: string,
  chatId?: string
): Promise<string> {
  const ref = doc(collection(db, 'games'));
  try {
    await setDoc(ref, {
      type,
      ...(chatId ? { chatId } : {}),
      creatorId: creator.uid,
      creatorName: creator.name.slice(0, 60),
      status: 'waiting',
      turnUid: creator.uid,
      boardState: initialBoard,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `games/${ref.id}`);
  }
}

export async function joinMultiplayerGameDb(
  gameId: string,
  opponent: DbUserPublic
): Promise<void> {
  try {
    await updateDoc(doc(db, 'games', gameId), {
      opponentId: opponent.uid,
      opponentName: opponent.name.slice(0, 60),
      status: 'active',
      turnUid: opponent.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `games/${gameId}`);
  }
}

export async function submitGameMoveDb(
  gameId: string,
  boardState: string,
  nextTurnUid: string,
  status: 'active' | 'finished',
  winnerUid?: string
): Promise<void> {
  try {
    const payload: Record<string, unknown> = {
      boardState,
      turnUid: nextTurnUid,
      status,
      updatedAt: serverTimestamp(),
    };
    if (winnerUid) payload.winnerUid = winnerUid;
    await updateDoc(doc(db, 'games', gameId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `games/${gameId}`);
  }
}

// ---------- Explicit One-Time Starter Seed (<= 6 docs, user-triggered only) ----------
export async function seedStarterRoomsAndEvents(user: DbUserPublic): Promise<void> {
  const batch = writeBatch(db);
  const rooms = [
    { id: 'study_lounge', title: 'Study lounge', subtitle: 'Quiet focus & live chat', kind: 'lounge' as const },
    { id: 'movie_night', title: 'Movie night', subtitle: 'Synced terrace projector', kind: 'watch' as const },
    { id: 'tech_fest_live', title: 'Tech fest, day 1', subtitle: 'Auditorium main stage', kind: 'live' as const },
  ];
  for (const r of rooms) {
    batch.set(doc(db, 'rooms', r.id), {
      title: r.title,
      subtitle: r.subtitle,
      kind: r.kind,
      hostId: user.uid,
      hostName: user.name,
      peopleCount: 1,
      isPlaying: r.kind === 'watch',
      positionSec: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  const events = [
    { id: 'hack_night', title: 'Hack night', schedule: 'Fri 8 Jan, 6 pm', location: 'Lab 2' },
    { id: 'open_mic', title: 'Open mic', schedule: 'Sat 16 Jan, 5 pm', location: 'Auditorium' },
    { id: 'football_finals', title: 'Football finals', schedule: 'Sun 24 Jan, 4 pm', location: 'Ground' },
  ];
  for (const ev of events) {
    batch.set(doc(db, 'events', ev.id), {
      title: ev.title,
      schedule: ev.schedule,
      location: ev.location,
      creatorId: user.uid,
      attendeeCount: 1,
      createdAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'rooms/events starter seed');
  }
}

export async function deleteUserAccountData(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'private', 'info'));
    await deleteDoc(doc(db, 'users', uid));
  } catch {
    // Best-effort cleanup
  }
  await signOut(auth);
}
