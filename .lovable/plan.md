
# Clinical Trials Intelligence Agent

A web app where researchers query a drug target and an AI agent returns a plain-language synthesis of clinical trial successes, failures, reasoning, pitfalls, and sources.

## Auth & Accounts
- Email/password login via Lovable Cloud auth
- Each user has their own private query history and saved reports
- `profiles` table for display name; `queries` table for saved sessions

## Mock Proprietary Database
Seed a `proprietary_trials` table with ~30–50 realistic-looking enriched trial records (trial ID, target, mechanism notes, internal failure analysis, biomarker context, off-target effects, internal commentary). The agent treats this as a privileged data source.

## Real Data Sources
- **ClinicalTrials.gov API** (free, no key) — pull trials matching the target, including status, phase, conditions, outcomes
- **PubMed E-utilities** (free, no key) — pull recent abstracts on the target
- Both queried server-side from a TanStack `createServerFn`

## Agent Pipeline (server function, streaming)
1. Parse user query → extract drug target
2. Query ClinicalTrials.gov + PubMed + proprietary DB in parallel
3. Stream agent steps to UI via SSE: "Searching ClinicalTrials.gov…", "Found 23 trials…", "Querying proprietary database…", "Analyzing outcomes…", "Synthesizing report…"
4. Lovable AI (Gemini) produces a structured JSON report via tool calling: `{ successes, failures, reasoning, pitfalls, sources[] }`
5. Stream the final narrative summary token-by-token

## UI

**Main query page (`/`)** — protected
- Centered search bar: "Enter a drug target (e.g., KRAS G12C, BTK, PD-L1)"
- Below: live agent activity feed (steps appear as they happen, with spinners/checkmarks)
- Once complete: report area with **toggle** between two views:
  - **Structured**: collapsible cards for Successes, Failures, Reasoning, Pitfalls, each with inline numbered citations
  - **Narrative**: flowing prose with side panel listing every source (clickable links to ClinicalTrials.gov / PubMed / proprietary record)
- "Save report" and "New query" actions

**Sidebar** — query history list, click to reload any past report

**Auth pages** — `/login`, `/signup`

## Design
Clean clinical/research aesthetic — white background, deep blue primary, generous whitespace, monospace accents for trial IDs, subtle card shadows. Markdown rendering for the narrative view.

## Out of scope (for now)
- Real proprietary DB integration (mock data only — swap-in ready)
- PDF export of reports
- Multi-user/team sharing
