-- Run after neon/migrations/20261229_session_lifecycle.sql.
-- Retention applies only to transient sessions/notifications; never chats or chat messages.
CREATE OR REPLACE FUNCTION public.athercom_cleanup_transient_sessions()
RETURNS TABLE(expired_games integer, expired_truth_dare integer, expired_rooms integer, expired_invites integer, expired_alerts integer)
LANGUAGE plpgsql
AS $$
DECLARE
  g_count integer := 0;
  td_count integer := 0;
  r_count integer := 0;
  i_count integer := 0;
  a_count integer := 0;
  affected integer := 0;
BEGIN
  UPDATE public.games
  SET status = 'expired', expires_at = NULL, updated_at = now()
  WHERE deleted_at IS NULL AND status IN ('waiting','paused')
    AND expires_at IS NOT NULL AND expires_at <= now();
  GET DIAGNOSTICS g_count = ROW_COUNT;

  UPDATE public.games
  SET status = 'expired', expires_at = NULL, updated_at = now()
  WHERE deleted_at IS NULL AND status = 'active'
    AND last_activity_at <= now() - interval '7 days';
  GET DIAGNOSTICS affected = ROW_COUNT;
  g_count := g_count + affected;

  UPDATE public.truth_dare_sessions
  SET status = 'expired', expires_at = NULL, updated_at = now()
  WHERE status = 'active' AND (
    (expires_at IS NOT NULL AND expires_at <= now())
    OR last_activity_at <= now() - interval '24 hours'
  );
  GET DIAGNOSTICS td_count = ROW_COUNT;

  UPDATE public.rooms
  SET status = 'expired', deleted_at = now(), updated_at = now()
  WHERE deleted_at IS NULL AND status = 'active'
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

  RETURN QUERY SELECT g_count, td_count, r_count, i_count, a_count;
END;
$$;
