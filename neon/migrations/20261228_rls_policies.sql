-- Neon/Postgres row-level security for Athercom.
-- Uses Neon Auth's auth.user_id() claim helper for Data API sessions.
-- The Vercel API uses its own authenticated server routes and a privileged
-- database connection; do not FORCE RLS until that connection is migrated
-- to a non-owner role with transaction-scoped user claims.

CREATE OR REPLACE FUNCTION public.cc_is_chat_member(p_chat_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.chat_members AS cm
    WHERE cm.chat_id = p_chat_id
      AND cm.uid = auth.user_id()
  )
$$;

REVOKE ALL ON FUNCTION public.cc_is_chat_member(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cc_is_chat_member(text) TO authenticated;

DROP POLICY IF EXISTS cc_chat_members_member ON public.chat_members;
CREATE POLICY cc_chat_members_member ON public.chat_members
  FOR SELECT TO authenticated
  USING (public.cc_is_chat_member(chat_id));

DROP POLICY IF EXISTS cc_chats_member ON public.chats;
CREATE POLICY cc_chats_member ON public.chats
  FOR SELECT TO authenticated
  USING (public.cc_is_chat_member(id));

DROP POLICY IF EXISTS cc_messages_member ON public.messages;
CREATE POLICY cc_messages_select_member ON public.messages
  FOR SELECT TO authenticated
  USING (public.cc_is_chat_member(chat_id));
CREATE POLICY cc_messages_insert_member ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (public.cc_is_chat_member(chat_id) AND sender_id = auth.user_id());
CREATE POLICY cc_messages_update_own ON public.messages
  FOR UPDATE TO authenticated
  USING (public.cc_is_chat_member(chat_id) AND sender_id = auth.user_id())
  WITH CHECK (public.cc_is_chat_member(chat_id) AND sender_id = auth.user_id());
CREATE POLICY cc_messages_delete_own ON public.messages
  FOR DELETE TO authenticated
  USING (public.cc_is_chat_member(chat_id) AND sender_id = auth.user_id());

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cc_users_authenticated_read ON public.users;
CREATE POLICY cc_users_authenticated_read ON public.users
  FOR SELECT TO authenticated USING (uid = auth.user_id());
-- Keep password hashes and token versions inaccessible through the Data API.
DROP POLICY IF EXISTS cc_users_update_own ON public.users;
REVOKE UPDATE ON public.users FROM authenticated;
REVOKE SELECT ON public.users FROM authenticated;
GRANT SELECT (uid, email, name, username, username_lower, mode, status,
  avatar_glyph, theme_color, public_key_jwk, online, email_verified,
  created_at, updated_at) ON public.users TO authenticated;

ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cc_attachments_member_read ON public.attachments;
CREATE POLICY cc_attachments_member_read ON public.attachments
  FOR SELECT TO authenticated
  USING (public.cc_is_chat_member(chat_id));
DROP POLICY IF EXISTS cc_attachments_owner_insert ON public.attachments;
CREATE POLICY cc_attachments_owner_insert ON public.attachments
  FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.user_id() AND public.cc_is_chat_member(chat_id));
DROP POLICY IF EXISTS cc_attachments_owner_update ON public.attachments;
CREATE POLICY cc_attachments_owner_update ON public.attachments
  FOR UPDATE TO authenticated
  USING (owner_id = auth.user_id() AND public.cc_is_chat_member(chat_id))
  WITH CHECK (owner_id = auth.user_id() AND public.cc_is_chat_member(chat_id));
DROP POLICY IF EXISTS cc_attachments_owner_delete ON public.attachments;
CREATE POLICY cc_attachments_owner_delete ON public.attachments
  FOR DELETE TO authenticated
  USING (owner_id = auth.user_id());

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cc_events_authenticated_read ON public.events;
CREATE POLICY cc_events_authenticated_read ON public.events
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS cc_events_creator_insert ON public.events;
CREATE POLICY cc_events_creator_insert ON public.events
  FOR INSERT TO authenticated
  WITH CHECK (creator_id = auth.user_id());
DROP POLICY IF EXISTS cc_events_creator_update ON public.events;
CREATE POLICY cc_events_creator_update ON public.events
  FOR UPDATE TO authenticated
  USING (creator_id = auth.user_id()) WITH CHECK (creator_id = auth.user_id());
DROP POLICY IF EXISTS cc_events_creator_delete ON public.events;
CREATE POLICY cc_events_creator_delete ON public.events
  FOR DELETE TO authenticated
  USING (creator_id = auth.user_id());

ALTER TABLE public.event_rsvps ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cc_event_rsvps_own ON public.event_rsvps;
CREATE POLICY cc_event_rsvps_own ON public.event_rsvps
  FOR ALL TO authenticated
  USING (uid = auth.user_id())
  WITH CHECK (uid = auth.user_id());

ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cc_games_participant_read ON public.games;
CREATE POLICY cc_games_participant_read ON public.games
  FOR SELECT TO authenticated
  USING (
    creator_id = auth.user_id()
    OR opponent_id = auth.user_id()
    OR (chat_id IS NOT NULL AND public.cc_is_chat_member(chat_id))
  );
DROP POLICY IF EXISTS cc_games_creator_insert ON public.games;
CREATE POLICY cc_games_creator_insert ON public.games
  FOR INSERT TO authenticated
  WITH CHECK (
    creator_id = auth.user_id()
    AND (chat_id IS NULL OR public.cc_is_chat_member(chat_id))
  );
DROP POLICY IF EXISTS cc_games_participant_update ON public.games;
CREATE POLICY cc_games_participant_update ON public.games
  FOR UPDATE TO authenticated
  USING (creator_id = auth.user_id() OR opponent_id = auth.user_id())
  WITH CHECK (creator_id = auth.user_id() OR opponent_id = auth.user_id());
DROP POLICY IF EXISTS cc_games_creator_delete ON public.games;
CREATE POLICY cc_games_creator_delete ON public.games
  FOR DELETE TO authenticated
  USING (creator_id = auth.user_id());

ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cc_rooms_authenticated_read ON public.rooms;
CREATE POLICY cc_rooms_authenticated_read ON public.rooms
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS cc_rooms_host_insert ON public.rooms;
CREATE POLICY cc_rooms_host_insert ON public.rooms
  FOR INSERT TO authenticated
  WITH CHECK (host_id = auth.user_id());
DROP POLICY IF EXISTS cc_rooms_host_update ON public.rooms;
CREATE POLICY cc_rooms_host_update ON public.rooms
  FOR UPDATE TO authenticated
  USING (host_id = auth.user_id()) WITH CHECK (host_id = auth.user_id());
DROP POLICY IF EXISTS cc_rooms_host_delete ON public.rooms;
CREATE POLICY cc_rooms_host_delete ON public.rooms
  FOR DELETE TO authenticated
  USING (host_id = auth.user_id());

ALTER TABLE public.room_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cc_room_messages_authenticated_read ON public.room_messages;
CREATE POLICY cc_room_messages_authenticated_read ON public.room_messages
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS cc_room_messages_sender_insert ON public.room_messages;
CREATE POLICY cc_room_messages_sender_insert ON public.room_messages
  FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.user_id());
DROP POLICY IF EXISTS cc_room_messages_sender_update ON public.room_messages;
CREATE POLICY cc_room_messages_sender_update ON public.room_messages
  FOR UPDATE TO authenticated
  USING (sender_id = auth.user_id()) WITH CHECK (sender_id = auth.user_id());
DROP POLICY IF EXISTS cc_room_messages_sender_delete ON public.room_messages;
CREATE POLICY cc_room_messages_sender_delete ON public.room_messages
  FOR DELETE TO authenticated
  USING (sender_id = auth.user_id());