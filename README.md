# Target Intelligence App

An AI-powered research assistant that aggregates clinical trial, publication, and drug-target data from public biomedical sources and generates structured reports. Includes live target monitoring with notifications.

## Tech Stack

- **Frontend**: React 19, TypeScript, TanStack Start (Vite 7), TanStack Router, Tailwind CSS v4, shadcn/ui
- **Backend**: Lovable Cloud (PostgreSQL + Auth + Realtime + Edge Functions)
- **AI**: Lovable AI Gateway (Google Gemini, OpenAI GPT models)
- **Hosting**: Cloudflare Workers (edge SSR via Wrangler)

## Data Sources

ClinicalTrials.gov · PubMed / Europe PMC · OpenFDA · UniProt · NCBI Gene · OpenTargets · ChEMBL · internal `proprietary_trials` table.

## Prerequisites

- **Node.js** ≥ 20
- **Bun** (recommended) or npm — `curl -fsSL https://bun.sh/install | bash`
- A **Lovable Cloud** project (or your own Supabase project) for the database & auth
- Git

## Setup

1. **Clone the repo**
   ```bash
   git clone <your-repo-url>
   cd <repo-folder>
   ```

2. **Install dependencies**
   ```bash
   bun install
   # or: npm install
   ```

3. **Environment variables**

   Create a `.env` file at the project root (auto-provided when using Lovable Cloud):
   ```bash
   VITE_SUPABASE_URL=https://<your-project>.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<your-anon-key>
   VITE_SUPABASE_PROJECT_ID=<your-project-id>
   ```

4. **Database**

   If working outside Lovable, apply the migrations in `supabase/migrations/` to your Supabase project using the Supabase CLI:
   ```bash
   supabase db push
   ```

## Run Locally

```bash
bun run dev
# or: npm run dev
```

The app will be available at `http://localhost:5173`.

## Build for Production

```bash
bun run build
bun run preview
```

## Deploy

This project targets **Cloudflare Workers** via `wrangler.jsonc`. Inside Lovable, use the **Publish** button. For self-hosting:
```bash
bunx wrangler deploy
```

## Project Structure

- `src/routes/` — file-based routes (TanStack Router)
- `src/routes/api.*.ts` — server API endpoints (research agent, chat)
- `src/routes/hooks/` — scheduled background jobs (e.g., target monitoring)
- `src/components/` — reusable React components (UI in `ui/`)
- `src/integrations/supabase/` — auto-generated Supabase client & types
- `supabase/migrations/` — database schema migrations

## License

Released under the [MIT License](./LICENSE). Provided "AS IS" without warranty of any kind.
