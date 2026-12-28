-- Persistent room membership and authorization.
-- Existing room hosts are backfilled as members; existing guest membership
-- cannot be reconstructed because the previous schema did not store it.
CREATE TABLE IF NOT EXISTS public.room_members (
  room_id text NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  uid text NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  display_name text NOT NULL,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('host', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, uid)
);
CREATE INDEX IF NOT EXISTS room_members_uid_idx ON public.room_members(uid);

INSERT INTO public.room_members (room_id, uid, display_name, role)
SELECT r.id, r.host_id, left(r.host_name, 60), 'host'
FROM public.rooms AS r
ON CONFLICT (room_id, uid) DO NOTHING;

CREATE OR REPLACE FUNCTION public.cc_is_room_member(p_room_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.room_members AS rm
    WHERE rm.room_id = p_room_id AND rm.uid = auth.user_id()::text
  )
$$;
REVOKE ALL ON FUNCTION public.cc_is_room_member(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cc_is_room_member(text) TO authenticated;

ALTER TABLE public.room_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cc_room_members_self_read ON public.room_members;
CREATE POLICY cc_room_members_self_read ON public.room_members
  FOR SELECT TO authenticated USING (uid = auth.user_id()::text);
REVOKE INSERT, UPDATE, DELETE ON public.room_members FROM authenticated;
GRANT SELECT ON public.room_members TO authenticated;

ALTER TABLE public.room_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cc_room_messages_authenticated_read ON public.room_messages;
CREATE POLICY cc_room_messages_member_read ON public.room_messages
  FOR SELECT TO authenticated USING (public.cc_is_room_member(room_id));
DROP POLICY IF EXISTS cc_room_messages_sender_insert ON public.room_messages;
CREATE POLICY cc_room_messages_member_insert ON public.room_messages
  FOR INSERT TO authenticated
  WITH CHECK (public.cc_is_room_member(room_id) AND sender_id = auth.user_id()::text);
DROP POLICY IF EXISTS cc_room_messages_sender_update ON public.room_messages;
CREATE POLICY cc_room_messages_member_update_own ON public.room_messages
  FOR UPDATE TO authenticated
  USING (public.cc_is_room_member(room_id) AND sender_id = auth.user_id()::text)
  WITH CHECK (public.cc_is_room_member(room_id) AND sender_id = auth.user_id()::text);
DROP POLICY IF EXISTS cc_room_messages_sender_delete ON public.room_messages;
CREATE POLICY cc_room_messages_member_delete_own ON public.room_messages
  FOR DELETE TO authenticated
  USING (public.cc_is_room_member(room_id) AND sender_id = auth.user_id()::text);
