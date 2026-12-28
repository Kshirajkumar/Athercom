import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _neonPgPool: Pool | undefined;
  var _neonSchemaInit: Promise<void> | undefined;
}

export function getDatabaseUrl(): string {
  return (process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim();
}

export function isDatabaseConfigured(): boolean {
  return getDatabaseUrl().length > 0;
}

function normalizeSslMode(connectionString: string): string {
  try {
    const parsed = new URL(connectionString);
    const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    // Preserve the current pg-connection-string secure behaviour explicitly and
    // avoid the deprecation warning before pg v9 changes these mode semantics.
    if (sslMode && ['prefer', 'require', 'verify-ca'].includes(sslMode)) {
      parsed.searchParams.set('sslmode', 'verify-full');
    }
    return parsed.toString();
  } catch {
    return connectionString;
  }
}

function shouldUseSsl(connectionString: string): boolean | { rejectUnauthorized: boolean } {
  const lower = connectionString.toLowerCase();
  if (
    lower.includes('sslmode=disable') ||
    lower.includes('@localhost') ||
    lower.includes('@127.0.0.1')
  ) {
    return false;
  }
  // Verify the Neon server certificate instead of accepting any TLS certificate.
  return { rejectUnauthorized: true };
}

export function getPool(): Pool {
  const rawConnectionString = getDatabaseUrl();
  const connectionString = normalizeSslMode(rawConnectionString);
  if (!connectionString) {
    throw new Error(
      'Database is not configured yet. Add DATABASE_URL from your Neon project to server environment variables.'
    );
  }
  if (!global._neonPgPool) {
    global._neonPgPool = new Pool({
      connectionString,
      ssl: shouldUseSsl(connectionString),
      max: 5,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 12000,
    });
    global._neonPgPool.on('error', (err) => {
      console.error('Unexpected error on idle Neon PostgreSQL client:', err);
    });
  }
  return global._neonPgPool;
}

let cachedDb: NodePgDatabase<typeof schema> | null = null;

export function getDb(): NodePgDatabase<typeof schema> {
  if (!cachedDb) {
    cachedDb = drizzle(getPool(), { schema });
  }
  return cachedDb;
}

const BOOTSTRAP_SQL = `
CREATE TABLE IF NOT EXISTS users (
  uid TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  name TEXT NOT NULL,
  username TEXT NOT NULL,
  username_lower TEXT NOT NULL UNIQUE,
  mode TEXT NOT NULL DEFAULT 'Exam mode',
  status TEXT NOT NULL DEFAULT 'Online',
  avatar_glyph TEXT NOT NULL DEFAULT 'C',
  theme_color TEXT NOT NULL DEFAULT 'indigo',
  public_key_jwk TEXT,
  online BOOLEAN NOT NULL DEFAULT true,
  email_verified BOOLEAN NOT NULL DEFAULT true,
  token_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS users_username_lower_idx ON users (username_lower);

CREATE TABLE IF NOT EXISTS user_private (
  uid TEXT PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
  theme TEXT NOT NULL DEFAULT 'system',
  show_last_seen BOOLEAN NOT NULL DEFAULT true,
  read_receipts BOOLEAN NOT NULL DEFAULT true,
  show_previews BOOLEAN NOT NULL DEFAULT false,
  push_enabled BOOLEAN NOT NULL DEFAULT true,
  sounds_and_motion BOOLEAN NOT NULL DEFAULT true,
  ambient_lighting BOOLEAN NOT NULL DEFAULT true,
  phone TEXT NOT NULL DEFAULT '',
  username_chosen BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS contacts (
  owner_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  contact_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  name TEXT NOT NULL,
  username TEXT NOT NULL,
  initial TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Online',
  phone TEXT,
  blocked BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (owner_uid, contact_uid)
);

CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  initial TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  member_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_message_text TEXT NOT NULL DEFAULT '',
  last_message_sender_id TEXT NOT NULL DEFAULT '',
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  announcement_title TEXT,
  announcement_summary TEXT,
  announcement_details TEXT,
  e2ee_enabled BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS chats_last_message_idx ON chats (last_message_at);

CREATE TABLE IF NOT EXISTS chat_members (
  chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  name TEXT NOT NULL,
  initial TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  muted BOOLEAN NOT NULL DEFAULT false,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (chat_id, uid)
);
CREATE INDEX IF NOT EXISTS chat_members_uid_idx ON chat_members (uid);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  sender_initial TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'text',
  text TEXT NOT NULL DEFAULT '',
  ciphertext TEXT,
  iv TEXT,
  attachment_id TEXT,
  file_name TEXT,
  mime_type TEXT,
  size_bytes INTEGER,
  duration_sec INTEGER,
  voice_effect TEXT,
  invite_game_id TEXT,
  invite_game_type TEXT,
  deleted BOOLEAN NOT NULL DEFAULT false,
  pinned BOOLEAN NOT NULL DEFAULT false,
  read_by JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS messages_chat_created_idx ON messages (chat_id, created_at);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  data_url TEXT,
  storage_bucket TEXT,
  storage_key TEXT,
  processed BOOLEAN NOT NULL DEFAULT false,
  mime_type TEXT NOT NULL,
  file_name TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE attachments ALTER COLUMN data_url DROP NOT NULL;
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS storage_bucket TEXT;
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS storage_key TEXT;
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS processed BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL,
  kind TEXT NOT NULL,
  host_id TEXT NOT NULL,
  host_name TEXT NOT NULL,
  people_count INTEGER NOT NULL DEFAULT 1,
  is_playing BOOLEAN NOT NULL DEFAULT false,
  position_sec INTEGER NOT NULL DEFAULT 0,
  video_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS room_members (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (room_id, uid)
);
CREATE INDEX IF NOT EXISTS room_members_uid_idx ON room_members (uid);

CREATE TABLE IF NOT EXISTS room_messages (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS room_messages_room_created_idx ON room_messages (room_id, created_at);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  schedule TEXT NOT NULL,
  location TEXT NOT NULL,
  creator_id TEXT NOT NULL,
  attendee_count INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS event_rsvps (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'going',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (event_id, uid)
);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  recipient_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  from_uid TEXT NOT NULL,
  from_name TEXT NOT NULL,
  from_initial TEXT NOT NULL,
  text TEXT NOT NULL,
  read BOOLEAN NOT NULL DEFAULT false,
  target_screen TEXT NOT NULL,
  target_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS alerts_recipient_created_idx ON alerts (recipient_uid, created_at);

CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  chat_id TEXT,
  creator_id TEXT NOT NULL,
  creator_name TEXT NOT NULL,
  opponent_id TEXT,
  opponent_name TEXT,
  status TEXT NOT NULL DEFAULT 'waiting',
  turn_uid TEXT,
  board_state TEXT NOT NULL,
  winner_uid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS truth_dare_sessions (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  host_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active',
  player_order JSONB NOT NULL,
  current_index INTEGER NOT NULL DEFAULT 0,
  current_uid TEXT NOT NULL,
  asker_uid TEXT NOT NULL,
  phase TEXT NOT NULL DEFAULT 'choose',
  current_kind TEXT,
  round_number INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS truth_dare_sessions_chat_status_idx
  ON truth_dare_sessions(chat_id, status, updated_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS truth_dare_one_active_per_chat_idx
  ON truth_dare_sessions(chat_id) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS truth_dare_turns (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES truth_dare_sessions(id) ON DELETE CASCADE,
  round_number INTEGER NOT NULL,
  selected_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  asker_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  prompt TEXT NOT NULL,
  answer TEXT NOT NULL DEFAULT '',
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(session_id, round_number)
);
CREATE INDEX IF NOT EXISTS truth_dare_turns_session_round_idx
  ON truth_dare_turns(session_id, round_number DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT USAGE ON SCHEMA public TO authenticated;
    REVOKE ALL ON users FROM authenticated;
    GRANT SELECT (uid, name, username, username_lower, mode, status, avatar_glyph, theme_color, public_key_jwk, online, updated_at) ON users TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON user_private, contacts, chats, chat_members, messages, rooms, room_messages, events, event_rsvps, alerts, games TO authenticated;
    GRANT SELECT ON truth_dare_sessions, truth_dare_turns TO authenticated;
    REVOKE INSERT, UPDATE, DELETE ON truth_dare_sessions, truth_dare_turns FROM authenticated;

    CREATE OR REPLACE FUNCTION public.cc_is_chat_member(p_chat_id text)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public, pg_temp
    AS $fn$
      SELECT EXISTS (SELECT 1 FROM public.chat_members cm
        WHERE cm.chat_id = p_chat_id AND cm.uid = auth.user_id()::text)
    $fn$;
    REVOKE ALL ON FUNCTION public.cc_is_chat_member(text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION public.cc_is_chat_member(text) TO authenticated;

    ALTER TABLE truth_dare_sessions ENABLE ROW LEVEL SECURITY;
    ALTER TABLE truth_dare_turns ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS cc_truth_dare_sessions_member ON truth_dare_sessions;
    CREATE POLICY cc_truth_dare_sessions_member ON truth_dare_sessions FOR SELECT TO authenticated
      USING (public.cc_is_chat_member(chat_id));
    DROP POLICY IF EXISTS cc_truth_dare_turns_participant ON truth_dare_turns;
    CREATE POLICY cc_truth_dare_turns_participant ON truth_dare_turns FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM truth_dare_sessions s
          WHERE s.id = truth_dare_turns.session_id
            AND public.cc_is_chat_member(s.chat_id)
        )
        AND (
          kind = 'dare'
          OR asker_uid = auth.user_id()::text
          OR selected_uid = auth.user_id()::text
        )
      );

    ALTER TABLE user_private ENABLE ROW LEVEL SECURITY;
    ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;
    ALTER TABLE alerts ENABLE ROW LEVEL SECURITY;
    ALTER TABLE chats ENABLE ROW LEVEL SECURITY;
    ALTER TABLE chat_members ENABLE ROW LEVEL SECURITY;
    ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS cc_user_private_own ON user_private;
    CREATE POLICY cc_user_private_own ON user_private FOR ALL TO authenticated
      USING (uid = auth.user_id()::text)
      WITH CHECK (uid = auth.user_id()::text);

    DROP POLICY IF EXISTS cc_contacts_own ON contacts;
    CREATE POLICY cc_contacts_own ON contacts FOR ALL TO authenticated
      USING (owner_uid = auth.user_id()::text)
      WITH CHECK (owner_uid = auth.user_id()::text);

    DROP POLICY IF EXISTS cc_alerts_own ON alerts;
    CREATE POLICY cc_alerts_own ON alerts FOR ALL TO authenticated
      USING (recipient_uid = auth.user_id()::text);

    DROP POLICY IF EXISTS cc_chats_member ON chats;
    CREATE POLICY cc_chats_member ON chats FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM chat_members cm WHERE cm.chat_id = chats.id AND cm.uid = auth.user_id()::text));

    DROP POLICY IF EXISTS cc_chat_members_member ON chat_members;
    CREATE POLICY cc_chat_members_member ON chat_members FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM chat_members cm WHERE cm.chat_id = chat_members.chat_id AND cm.uid = auth.user_id()::text));

    DROP POLICY IF EXISTS cc_messages_member ON messages;
    CREATE POLICY cc_messages_member ON messages FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM chat_members cm WHERE cm.chat_id = messages.chat_id AND cm.uid = auth.user_id()::text));
  END IF;
EXCEPTION WHEN OTHERS THEN
  -- Safely ignore when Neon Data API auth schema is not provisioned on local Postgres
  NULL;
END $$;
`;

export async function ensureNeonSchema(): Promise<void> {
  // Production schema changes are deployed through reviewed, versioned migrations.
  // Never run bootstrap DDL / ALTER TABLE / policy replacement from request handlers:
  // serverless instances can execute this concurrently and deadlock each other.
  if (process.env.NODE_ENV === 'production') return;
  if (!isDatabaseConfigured()) {
    throw new Error(
      'Database is not configured yet. Add DATABASE_URL from your Neon project to server environment variables.'
    );
  }
  if (!global._neonSchemaInit) {
    global._neonSchemaInit = (async () => {
      const pool = getPool();
      await pool.query(BOOTSTRAP_SQL);
    })().catch((err) => {
      global._neonSchemaInit = undefined;
      throw err;
    });
  }
  return global._neonSchemaInit;
}
