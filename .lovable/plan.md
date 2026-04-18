
## Logo + Subscriber-Gated Forum Link

### 1. Logo — inline SVG "neural node" mark
Create `src/components/Logo.tsx` — a self-contained SVG component representing connected neural/molecular nodes:
- Three nodes arranged in a triangle, connected by lines, with a pulsing center node
- Uses `currentColor` for strokes/fills so it inherits theme colors (works on light/dark and on the primary-colored sidebar tile)
- Props: `className`, `size` (defaults to 16)
- Wordmark stays as text next to it ("ScientificMinds" / "Trial Intelligence")

Drop-in replacement for the `<FlaskConical />` usage in:
- `src/components/AppSidebar.tsx` (sidebar header tile)
- `src/routes/login.tsx` and `src/routes/signup.tsx` (auth page brand mark)
- `src/routes/__root.tsx` (browser favicon-style head, if currently using FlaskConical)

### 2. Subscriber role infrastructure (database)
New migration following the project's role pattern:
- **enum** `app_role`: `'admin' | 'subscriber'`
- **table** `user_roles`: `id`, `user_id` (FK auth.users, cascade), `role app_role`, `created_at`, unique `(user_id, role)`
- **RLS** on `user_roles`: users can `SELECT` their own rows; no insert/update/delete from client (managed by admin via SQL or future webhook)
- **security-definer function** `public.has_role(_user_id uuid, _role app_role) returns boolean` — used by RLS and by the client to check membership
- **Seed**: grant `'subscriber'` (and keep `'admin'`) to the existing admin account so the forum link is immediately visible for testing

### 3. Forum link in sidebar — gated
Update `src/components/AppSidebar.tsx`:
- On mount, call `supabase.rpc('has_role', { _user_id: user.id, _role: 'subscriber' })` and store the boolean
- If `true`, render a new "Community Forum" link (lucide `Users` icon) below the "New query" button, opening `https://discord.gg/scientificminds` (placeholder constant `FORUM_URL` at top of file — easy to swap) in a new tab with `rel="noopener noreferrer"`
- If `false`, render a muted, locked-looking row showing "Community Forum · Subscribers only" with a lock icon and no href (tooltip explains upgrade)

### 4. Files touched
- **Created**: `src/components/Logo.tsx`, one new Supabase migration (enum + table + RLS + `has_role` function + seed)
- **Updated**: `src/components/AppSidebar.tsx`, `src/routes/login.tsx`, `src/routes/signup.tsx`, `src/routes/__root.tsx`

### Out of scope
- Auto-granting `subscriber` on payment (will plug in once Stripe/Paddle is enabled)
- Building an in-app forum
- Logo PNG export / favicon regeneration (the inline SVG covers in-app use; favicon swap can follow)
