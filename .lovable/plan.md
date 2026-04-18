
## Live Target Monitoring & Notifications

Let users "watch" any target they've researched and get notified when new clinical trials, publications, or status changes appear.

### What gets monitored
For each watched target, a scheduled job re-runs lightweight checks against the same data sources the agent already uses:
- **ClinicalTrials.gov** — new studies, phase changes, status changes (e.g. Recruiting → Active, or Completed with results posted)
- **PubMed / Europe PMC** — new publications mentioning the target
- **OpenFDA** — new adverse event signals or drug approvals
- (ChEMBL / OpenTargets / UniProt change less frequently — checked weekly, not daily)

We hash a normalized snapshot per source so we only flag genuine deltas, not re-fetches of the same data.

### User-facing UX
1. **"Watch this target" toggle** on each report page (top-right, near the existing actions). Toggling on creates a `watched_targets` row; toggling off deletes it.
2. **Bell icon in the sidebar** with an unread count badge. Opens a dropdown listing recent updates ("3 new trials for KRAS G12C", "New Phase 2 result for BTK"), each linking back to the relevant report tab.
3. **Notifications page** (`/notifications`) — full history, mark-as-read, filter by target.
4. **Optional email digest** — daily summary email of all updates across watched targets (off by default; toggle in a small settings popover). Uses the existing Lovable email infrastructure pattern.

### Technical pieces

**Database (new migration)**
- `watched_targets` — `id`, `user_id`, `target`, `query_id` (nullable, links to originating report), `email_digest` bool, `created_at`. Unique on `(user_id, target)`. RLS: users CRUD their own.
- `target_snapshots` — `id`, `target`, `source` (e.g. `clinicaltrials`, `pubmed`), `content_hash`, `item_count`, `last_checked_at`. Shared across users (one snapshot per target+source) so we don't re-fetch per-watcher. No RLS needed (server-only access via service role).
- `notifications` — `id`, `user_id`, `target`, `source`, `title`, `summary`, `payload` jsonb (the new items), `read_at` nullable, `created_at`. RLS: users CRUD their own.

**Server route** `src/routes/hooks/check-watched-targets.ts`
- Triggered by pg_cron every 6 hours
- Loads distinct `(target, source)` pairs across all `watched_targets`
- For each pair: fetches latest from the source, computes hash, compares to `target_snapshots`
- On change: diffs to find new items, inserts a `notifications` row for **each user** watching that target
- Updates `target_snapshots` with new hash and timestamp

**Cron** — pg_cron job calling the hook route every 6 hours (configurable later).

**Realtime** — enable Supabase Realtime on `notifications` so the sidebar bell badge updates live without a refresh.

**Email digest (optional, daily)** — separate cron at 8am UTC; for users with `email_digest = true`, aggregates unread `notifications` from the past 24h and sends one email via the project's existing email queue. Skipped this turn unless you want it day-one.

### Files touched
- **New**: migration (3 tables + RLS + realtime publication), `src/routes/hooks/check-watched-targets.ts`, `src/routes/notifications.tsx`, `src/components/WatchToggle.tsx`, `src/components/NotificationBell.tsx`
- **Updated**: `src/components/AppSidebar.tsx` (add bell), `src/routes/report.$id.tsx` (add watch toggle), `src/components/ReportView.tsx` (pass-through prop)

### Out of scope this turn
- Email digest (can be added in a follow-up — wiring is ready)
- Push/web-push notifications
- Per-source granularity in the toggle (you watch the whole target or nothing)
- Slack/Discord webhooks
