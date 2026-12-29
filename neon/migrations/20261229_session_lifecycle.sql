-- Athercom transient-session lifecycle. Chat rows and messages are deliberately
-- untouched: conversation history is persistent and is never expired by this job.
ALTER TABLE public.games
  ADD COLUMN IF NOT EXISTS last_activity_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS host_uid text,
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS move_sequence integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS client_request_id text,
  ADD COLUMN IF NOT EXISTS rematch_of text;

UPDATE public.games
SET last_activity_at = COALESCE(updated_at, created_at, now()),
    host_uid = COALESCE(host_uid, creator_id),
    expires_at = CASE
      WHEN status = 'waiting' THEN COALESCE(expires_at, created_at + interval '24 hours')
      WHEN status = 'active' THEN COALESCE(expires_at, updated_at + interval '7 days')
      ELSE expires_at
    END,
    completed_at = CASE WHEN status = 'finished' THEN COALESCE(completed_at, updated_at) ELSE completed_at END;

CREATE INDEX IF NOT EXISTS games_lifecycle_expiry_idx
  ON public.games(status, expires_at) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS games_lifecycle_activity_idx
  ON public.games(last_activity_at) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS games_creator_request_unique
  ON public.games(creator_id, client_request_id) WHERE client_request_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.game_actions (
  id text PRIMARY KEY,
  game_id text NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  actor_uid text NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  action jsonb NOT NULL,
  resulting_version integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT game_actions_idempotency_unique UNIQUE (game_id, actor_uid, idempotency_key)
);
CREATE INDEX IF NOT EXISTS game_actions_game_sequence_idx
  ON public.game_actions(game_id, resulting_version);

CREATE TABLE IF NOT EXISTS public.game_invitations (
  id text PRIMARY KEY,
  game_id text NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  chat_id text REFERENCES public.chats(id) ON DELETE CASCADE,
  inviter_uid text NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  invitee_uid text NOT NULL REFERENCES public.users(uid) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','expired','revoked')),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT game_invitations_game_invitee_unique UNIQUE (game_id, invitee_uid)
);
CREATE INDEX IF NOT EXISTS game_invitations_expiry_idx
  ON public.game_invitations(expires_at) WHERE status = 'pending';

ALTER TABLE public.alerts
  ADD COLUMN IF NOT EXISTS expires_at timestamptz NOT NULL DEFAULT (now() + interval '90 days');
CREATE INDEX IF NOT EXISTS alerts_expiry_idx ON public.alerts(expires_at);

ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public',
  ADD COLUMN IF NOT EXISTS max_members integer NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS last_activity_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
UPDATE public.rooms SET last_activity_at = COALESCE(updated_at, created_at, now());
CREATE INDEX IF NOT EXISTS rooms_lifecycle_expiry_idx
  ON public.rooms(status, expires_at) WHERE deleted_at IS NULL;
ALTER TABLE public.room_members
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now();

-- Safe, repeatable cleanup. It never deletes chats, messages, game results,
-- room messages, or attachment records. Those require explicit user action
-- or a separate ownership-aware retention policy.
CREATE OR REPLACE FUNCTION public.athercom_cleanup_transient_sessions()
RETURNS TABLE(expired_games integer, expired_rooms integer, expired_invites integer, expired_alerts integer)
LANGUAGE plpgsql
AS $$
DECLARE
  g_count integer := 0;
  r_count integer := 0;
  i_count integer := 0;
  a_count integer := 0;
  affected integer := 0;
BEGIN
  UPDATE public.games
  SET status = 'expired', expires_at = NULL, updated_at = now()
  WHERE deleted_at IS NULL
    AND status IN ('waiting','paused')
    AND expires_at IS NOT NULL
    AND expires_at <= now();
  GET DIAGNOSTICS g_count = ROW_COUNT;

  UPDATE public.games
  SET status = 'expired', expires_at = NULL, updated_at = now()
  WHERE deleted_at IS NULL
    AND status = 'active'
    AND last_activity_at <= now() - interval '7 days';
  GET DIAGNOSTICS affected = ROW_COUNT;
  g_count := g_count + affected;

  UPDATE public.rooms
  SET status = 'expired', deleted_at = now(), updated_at = now()
  WHERE deleted_at IS NULL
    AND status = 'active'
    AND (
      (expires_at IS NOT NULL AND expires_at <= now())
      OR last_activity_at <= now() - interval '24 hours'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.room_members rm
      WHERE rm.room_id = rooms.id AND rm.last_seen_at > now() - interval '30 minutes'
    );
  GET DIAGNOSTICS r_count = ROW_COUNT;

  UPDATE public.game_invitations
  SET status = 'expired', responded_at = now()
  WHERE status = 'pending' AND expires_at <= now();
  GET DIAGNOSTICS i_count = ROW_COUNT;

  DELETE FROM public.alerts WHERE expires_at <= now();
  GET DIAGNOSTICS a_count = ROW_COUNT;

  RETURN QUERY SELECT g_count, r_count, i_count, a_count;
END;
$$;
