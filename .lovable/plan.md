
## AI Assistant Tab — Per-Report Scientific Chatbot

A new **Assistant** tab at the end of the tab stack. Each report gets its own conversation, scoped to that target's collected data, and deleted automatically when the report is deleted.

### Scope guardrails (system prompt)
The bot will only discuss:
- The specific drug target in the report
- Scientific directions and mechanism hypotheses
- Preclinical models and assay design
- Translational strategy and trial pipeline planning (Phase 1 design, biomarkers, endpoints)

It will politely refuse off-topic requests, other targets, general chat, and individual medical advice.

### Architecture

```text
[Assistant tab UI] --POST /api/chat--> [Server route]
                                         |
                                         |-- verify JWT, load query row (user-owned)
                                         |-- load prior chat_messages for queryId
                                         |-- build system prompt (target + synopsis +
                                         |   preclinical + funding + top sources)
                                         |-- stream Lovable AI Gateway (Gemini)
                                         |-- persist user msg + assistant msg
                                         v
                                    [chat_messages table]
                                    FK queries(id) ON DELETE CASCADE
```

### Database (migration)
- `chat_messages`: `id`, `query_id` (FK → queries, **ON DELETE CASCADE**), `user_id`, `role` ('user'|'assistant'), `content`, `created_at`
- RLS: users can select/insert/delete their own rows
- Cascade ensures conversation is wiped when report is deleted (already wired in `report.$id.tsx` delete handler)

### Backend — `src/routes/api.chat.ts`
- POST, JWT auth via existing Supabase middleware pattern
- Loads query, verifies ownership, builds compact context from `synopsis` + `narrative` excerpt + top citations + `preclinical` + `funding`
- Streams via Lovable AI Gateway (`google/gemini-3-flash-preview`) using same SSE pattern as `api.agent.ts`
- Handles 429 / 402 with toast-friendly errors

### Frontend — `ChatView` in `ReportView.tsx`
- New tab at the end with `MessageCircle` icon
- Loads prior messages on mount via supabase client
- Markdown bubbles (react-markdown already installed), streaming token-by-token
- Suggested starter prompts: *"What's the most promising preclinical direction?"*, *"Outline a Phase 1 trial"*, *"What biomarkers should we track?"*
- On `/` (unsaved live report): show "Save the report to start a conversation" until `savedId` exists
- On `/report/$id`: fully active

### Wiring
- `ReportView` gains optional `queryId` prop
- `index.tsx` passes `savedId`; `report.$id.tsx` passes route `id`

### Paywall question
You asked whether the chatbot should sit behind an additional paywall on top of the base subscription. I recommend **build it now, gate it later**:
- Ships value to all subscribers immediately
- Avoids adding Stripe/Paddle entitlement plumbing in this turn (significant scope)
- A `has_chat_access` check is a small follow-up once subscription tiers exist — the UI can show a locked state with an upgrade CTA without touching the backend

If you'd prefer to gate it from day one, say so and I'll add a feature-flag check now (returns `403` from `/api/chat` and a locked-tab UI) so the wiring is ready when payments are added.

### Out of scope this turn
- Actual subscription/payment provider (Stripe/Paddle)
- Conversation export, multi-conversation per report, sharing
