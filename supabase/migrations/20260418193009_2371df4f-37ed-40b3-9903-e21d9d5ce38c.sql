-- watched_targets
CREATE TABLE public.watched_targets (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  target TEXT NOT NULL,
  query_id UUID NULL,
  email_digest BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, target)
);
CREATE INDEX idx_watched_targets_user ON public.watched_targets(user_id);
CREATE INDEX idx_watched_targets_target ON public.watched_targets(target);

ALTER TABLE public.watched_targets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users select own watched"
  ON public.watched_targets FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "Users insert own watched"
  ON public.watched_targets FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own watched"
  ON public.watched_targets FOR UPDATE TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "Users delete own watched"
  ON public.watched_targets FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- target_snapshots (server-only)
CREATE TABLE public.target_snapshots (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  target TEXT NOT NULL,
  source TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  item_count INTEGER NOT NULL DEFAULT 0,
  last_payload JSONB NULL,
  last_checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (target, source)
);

ALTER TABLE public.target_snapshots ENABLE ROW LEVEL SECURITY;
-- No policies: only service role (bypasses RLS) can access.

-- notifications
CREATE TABLE public.notifications (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  target TEXT NOT NULL,
  source TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NULL,
  payload JSONB NULL,
  query_id UUID NULL,
  read_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user_unread ON public.notifications(user_id, read_at);
CREATE INDEX idx_notifications_user_created ON public.notifications(user_id, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users select own notifications"
  ON public.notifications FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "Users update own notifications"
  ON public.notifications FOR UPDATE TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "Users delete own notifications"
  ON public.notifications FOR DELETE TO authenticated
  USING (auth.uid() = user_id);
-- No client INSERT: notifications are created server-side via service role.

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;