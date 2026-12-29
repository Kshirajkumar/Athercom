import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    uid: text('uid').primaryKey(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    name: text('name').notNull(),
    username: text('username').notNull(),
    usernameLower: text('username_lower').notNull().unique(),
    mode: text('mode').notNull().default('Exam mode'),
    status: text('status').notNull().default('Online'),
    avatarGlyph: text('avatar_glyph').notNull().default('C'),
    themeColor: text('theme_color').notNull().default('indigo'),
    publicKeyJwk: text('public_key_jwk'),
    online: boolean('online').notNull().default(true),
    emailVerified: boolean('email_verified').notNull().default(true),
    tokenVersion: integer('token_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('users_username_lower_idx').on(t.usernameLower)]
);

export const userPrivate = pgTable('user_private', {
  uid: text('uid')
    .primaryKey()
    .references(() => users.uid, { onDelete: 'cascade' }),
  theme: text('theme').notNull().default('system'),
  showLastSeen: boolean('show_last_seen').notNull().default(true),
  readReceipts: boolean('read_receipts').notNull().default(true),
  showPreviews: boolean('show_previews').notNull().default(false),
  pushEnabled: boolean('push_enabled').notNull().default(true),
  soundsAndMotion: boolean('sounds_and_motion').notNull().default(true),
  ambientLighting: boolean('ambient_lighting').notNull().default(true),
  phone: text('phone').notNull().default(''),
  usernameChosen: boolean('username_chosen').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const contacts = pgTable(
  'contacts',
  {
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    contactUid: text('contact_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    username: text('username').notNull(),
    initial: text('initial').notNull(),
    status: text('status').notNull().default('Online'),
    phone: text('phone'),
    blocked: boolean('blocked').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.ownerUid, t.contactUid] })]
);

export const chats = pgTable(
  'chats',
  {
    id: text('id').primaryKey(),
    type: text('type').notNull(), // 'direct' | 'group'
    name: text('name').notNull(),
    initial: text('initial').notNull(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    memberIds: jsonb('member_ids').$type<string[]>().notNull().default([]),
    lastMessageText: text('last_message_text').notNull().default(''),
    lastMessageSenderId: text('last_message_sender_id').notNull().default(''),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).defaultNow().notNull(),
    announcementTitle: text('announcement_title'),
    announcementSummary: text('announcement_summary'),
    announcementDetails: text('announcement_details'),
    e2eeEnabled: boolean('e2ee_enabled').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('chats_last_message_idx').on(t.lastMessageAt)]
);

export const chatMembers = pgTable(
  'chat_members',
  {
    chatId: text('chat_id')
      .notNull()
      .references(() => chats.id, { onDelete: 'cascade' }),
    uid: text('uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    initial: text('initial').notNull(),
    role: text('role').notNull().default('member'), // 'owner' | 'admin' | 'moderator' | 'member'
    muted: boolean('muted').notNull().default(false),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.chatId, t.uid] }),
    index('chat_members_uid_idx').on(t.uid),
  ]
);

export const messages = pgTable(
  'messages',
  {
    id: text('id').primaryKey(),
    chatId: text('chat_id')
      .notNull()
      .references(() => chats.id, { onDelete: 'cascade' }),
    senderId: text('sender_id').notNull(),
    senderName: text('sender_name').notNull(),
    senderInitial: text('sender_initial').notNull(),
    kind: text('kind').notNull().default('text'),
    text: text('text').notNull().default(''),
    ciphertext: text('ciphertext'),
    iv: text('iv'),
    attachmentId: text('attachment_id'),
    fileName: text('file_name'),
    mimeType: text('mime_type'),
    sizeBytes: integer('size_bytes'),
    durationSec: integer('duration_sec'),
    voiceEffect: text('voice_effect'),
    inviteGameId: text('invite_game_id'),
    inviteGameType: text('invite_game_type'),
    deleted: boolean('deleted').notNull().default(false),
    pinned: boolean('pinned').notNull().default(false),
    readBy: jsonb('read_by').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('messages_chat_created_idx').on(t.chatId, t.createdAt)]
);

export const attachments = pgTable('attachments', {
  id: text('id').primaryKey(),
  chatId: text('chat_id')
    .notNull()
    .references(() => chats.id, { onDelete: 'cascade' }),
  ownerId: text('owner_id').notNull(),
  dataUrl: text('data_url'),
  storageBucket: text('storage_bucket'),
  storageKey: text('storage_key'),
  processed: boolean('processed').notNull().default(false),
  mimeType: text('mime_type').notNull(),
  fileName: text('file_name').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const rooms = pgTable('rooms', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  subtitle: text('subtitle').notNull(),
  kind: text('kind').notNull(), // 'lounge' | 'watch' | 'live'
  hostId: text('host_id').notNull(),
  hostName: text('host_name').notNull(),
  peopleCount: integer('people_count').notNull().default(1),
  isPlaying: boolean('is_playing').notNull().default(false),
  positionSec: integer('position_sec').notNull().default(0),
  videoUrl: text('video_url'),
  status: text('status').notNull().default('active'),
  visibility: text('visibility').notNull().default('public'),
  maxMembers: integer('max_members').notNull().default(20),
  lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const roomMembers = pgTable(
  'room_members',
  {
    roomId: text('room_id').notNull().references(() => rooms.id, { onDelete: 'cascade' }),
    uid: text('uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    displayName: text('display_name').notNull(),
    role: text('role').notNull().default('member'), // 'host' | 'member'
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.roomId, t.uid] }), index('room_members_uid_idx').on(t.uid)]
);

export const roomMessages = pgTable(
  'room_messages',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    senderId: text('sender_id').notNull(),
    senderName: text('sender_name').notNull(),
    text: text('text').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('room_messages_room_created_idx').on(t.roomId, t.createdAt)]
);

export const events = pgTable('events', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  schedule: text('schedule').notNull(),
  location: text('location').notNull(),
  creatorId: text('creator_id').notNull(),
  attendeeCount: integer('attendee_count').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const eventRsvps = pgTable(
  'event_rsvps',
  {
    eventId: text('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    uid: text('uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    displayName: text('display_name').notNull(),
    status: text('status').notNull().default('going'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.uid] })]
);

export const alerts = pgTable(
  'alerts',
  {
    id: text('id').primaryKey(),
    recipientUid: text('recipient_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    fromUid: text('from_uid').notNull(),
    fromName: text('from_name').notNull(),
    fromInitial: text('from_initial').notNull(),
    text: text('text').notNull(),
    read: boolean('read').notNull().default(false),
    targetScreen: text('target_screen').notNull(),
    targetId: text('target_id'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('alerts_recipient_created_idx').on(t.recipientUid, t.createdAt), index('alerts_expiry_idx').on(t.expiresAt)]
);

export const truthDareSessions = pgTable(
  'truth_dare_sessions',
  {
    id: text('id').primaryKey(),
    chatId: text('chat_id').notNull().references(() => chats.id, { onDelete: 'cascade' }),
    hostUid: text('host_uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    status: text('status').notNull().default('active'),
    playerOrder: jsonb('player_order').$type<string[]>().notNull(),
    currentIndex: integer('current_index').notNull().default(0),
    currentUid: text('current_uid').notNull(),
    askerUid: text('asker_uid').notNull(),
    phase: text('phase').notNull().default('choose'),
    currentKind: text('current_kind'),
    roundNumber: integer('round_number').notNull().default(1),
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('truth_dare_sessions_chat_status_idx').on(t.chatId, t.status, t.updatedAt), index('truth_dare_sessions_expiry_idx').on(t.status, t.expiresAt)]
);

export const truthDareTurns = pgTable(
  'truth_dare_turns',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id').notNull().references(() => truthDareSessions.id, { onDelete: 'cascade' }),
    roundNumber: integer('round_number').notNull(),
    selectedUid: text('selected_uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    askerUid: text('asker_uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    prompt: text('prompt').notNull(),
    answer: text('answer').notNull().default(''),
    completedAt: timestamp('completed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('truth_dare_turns_session_round_idx').on(t.sessionId, t.roundNumber)]
);

export const games = pgTable('games', {
  id: text('id').primaryKey(),
  type: text('type').notNull(), // 'tictactoe' | 'connect4' | 'chess'
  chatId: text('chat_id'),
  creatorId: text('creator_id').notNull(),
  creatorName: text('creator_name').notNull(),
  opponentId: text('opponent_id'),
  opponentName: text('opponent_name'),
  status: text('status').notNull().default('waiting'),
  turnUid: text('turn_uid'),
  boardState: text('board_state').notNull(),
  winnerUid: text('winner_uid'),
  hostUid: text('host_uid'),
  lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  version: integer('version').notNull().default(1),
  moveSequence: integer('move_sequence').notNull().default(0),
  clientRequestId: text('client_request_id'),
  rematchOf: text('rematch_of'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});


export const gameActions = pgTable(
  'game_actions',
  {
    id: text('id').primaryKey(),
    gameId: text('game_id').notNull().references(() => games.id, { onDelete: 'cascade' }),
    actorUid: text('actor_uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    idempotencyKey: text('idempotency_key').notNull(),
    action: jsonb('action').$type<Record<string, number>>().notNull(),
    resultingVersion: integer('resulting_version').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('game_actions_game_sequence_idx').on(t.gameId, t.resultingVersion),
    uniqueIndex('game_actions_idempotency_unique').on(t.gameId, t.actorUid, t.idempotencyKey),
  ]
);

export const gameInvitations = pgTable(
  'game_invitations',
  {
    id: text('id').primaryKey(),
    gameId: text('game_id').notNull().references(() => games.id, { onDelete: 'cascade' }),
    chatId: text('chat_id').references(() => chats.id, { onDelete: 'cascade' }),
    inviterUid: text('inviter_uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    inviteeUid: text('invitee_uid').notNull().references(() => users.uid, { onDelete: 'cascade' }),
    status: text('status').notNull().default('pending'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).defaultNow().notNull(),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('game_invitations_expiry_idx').on(t.status, t.expiresAt),
    uniqueIndex('game_invitations_game_invitee_unique').on(t.gameId, t.inviteeUid),
  ]
);
