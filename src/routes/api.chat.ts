import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

function sseEvent(obj: unknown) {
  return `data: ${JSON.stringify(obj)}\n\n`;
}

interface ChatMsg {
  role: "user" | "assistant";
  content: string;
}

function buildSystemPrompt(target: string, query: {
  synopsis: unknown;
  narrative: string | null;
  sources: unknown;
  funding: unknown;
  preclinical: unknown;
}): string {
  // Compact context — keep token budget reasonable
  const synopsis = query.synopsis ? JSON.stringify(query.synopsis).slice(0, 6000) : "";
  const preclinical = query.preclinical ? JSON.stringify(query.preclinical).slice(0, 4000) : "";
  const funding = query.funding ? JSON.stringify(query.funding).slice(0, 2000) : "";
  const narrative = (query.narrative ?? "").slice(0, 4000);

  // Top sources — title + identifier + snippet only
  let sourcesBlock = "";
  if (Array.isArray(query.sources)) {
    const top = (query.sources as Array<{ id: number; type: string; title: string; identifier: string; snippet?: string }>)
      .slice(0, 40)
      .map((s) => `[${s.id}] (${s.type}) ${s.title} — ${s.identifier}${s.snippet ? ` :: ${s.snippet}` : ""}`)
      .join("\n");
    sourcesBlock = top;
  }

  return `You are a scientific research assistant focused exclusively on the drug target "${target}".

Your role is strictly limited to discussing:
- The biology, mechanism, and pharmacology of ${target}
- Scientific directions and hypotheses for ${target}
- Preclinical model design, assay strategy, and translational research for ${target}
- Clinical trial pipeline planning for ${target} (Phase 1 design, biomarkers, endpoints, patient selection, safety monitoring)
- Failure-mode analysis and white-space exploration for ${target}

You MUST politely refuse to discuss:
- Other unrelated drug targets, diseases, or scientific topics
- General chitchat, opinions outside science, jokes, role-play
- Individual medical advice, diagnosis, or treatment recommendations
- Anything not directly related to advancing a ${target} program toward the clinic

When refusing, briefly explain you are scoped to ${target} and offer a related on-topic suggestion.

Ground your answers in the report context below. Cite source IDs in square brackets like [3] when referencing specific evidence. If the report does not contain enough information, say so explicitly rather than speculating.

Format responses in concise markdown with short paragraphs, bullets, and bold labels where helpful.

=== REPORT CONTEXT ===

EXECUTIVE SYNOPSIS:
${synopsis || "(not available)"}

CLINICAL NARRATIVE:
${narrative || "(not available)"}

PRECLINICAL DATA:
${preclinical || "(not available)"}

FUNDING & PLAYERS:
${funding || "(not available)"}

SOURCES (cite by id):
${sourcesBlock || "(none)"}
=== END CONTEXT ===`;
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const SUPABASE_URL = process.env.SUPABASE_URL;
        const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
        const LOVABLE_API_KEY = process.env.LOVABLE_API_KEY;

        if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !LOVABLE_API_KEY) {
          return new Response("Server not configured", { status: 500 });
        }

        const authHeader = request.headers.get("authorization");
        if (!authHeader?.startsWith("Bearer ")) {
          return new Response("Unauthorized", { status: 401 });
        }
        const token = authHeader.replace("Bearer ", "");

        const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });

        const { data: claims } = await supabase.auth.getClaims(token);
        if (!claims?.claims?.sub) return new Response("Unauthorized", { status: 401 });
        const userId = claims.claims.sub;

        let body: { queryId?: string; message?: string };
        try {
          body = await request.json();
        } catch {
          return new Response("Invalid body", { status: 400 });
        }
        const queryId = (body.queryId ?? "").trim();
        const message = (body.message ?? "").trim();
        if (!queryId || !message) return new Response("queryId and message required", { status: 400 });
        if (message.length > 4000) return new Response("Message too long", { status: 400 });

        // Load report (RLS scopes to owner)
        const { data: queryRow, error: qErr } = await supabase
          .from("queries")
          .select("target, synopsis, narrative, sources, funding, preclinical")
          .eq("id", queryId)
          .single();
        if (qErr || !queryRow) return new Response("Report not found", { status: 404 });

        // Load prior messages
        const { data: priorMessages } = await supabase
          .from("chat_messages")
          .select("role, content")
          .eq("query_id", queryId)
          .order("created_at", { ascending: true })
          .limit(40);

        const history: ChatMsg[] = (priorMessages ?? []).map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        }));

        // Persist user message before streaming
        const { error: insErr } = await supabase
          .from("chat_messages")
          .insert({ query_id: queryId, user_id: userId, role: "user", content: message });
        if (insErr) return new Response("Failed to save message", { status: 500 });

        const systemPrompt = buildSystemPrompt(queryRow.target, {
          synopsis: queryRow.synopsis,
          narrative: queryRow.narrative,
          sources: queryRow.sources,
          funding: queryRow.funding,
          preclinical: queryRow.preclinical,
        });

        const aiResp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${LOVABLE_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "google/gemini-3-flash-preview",
            stream: true,
            messages: [
              { role: "system", content: systemPrompt },
              ...history,
              { role: "user", content: message },
            ],
          }),
        });

        if (!aiResp.ok || !aiResp.body) {
          if (aiResp.status === 429) {
            return new Response(JSON.stringify({ error: "Rate limit reached. Please try again in a moment." }), {
              status: 429,
              headers: { "Content-Type": "application/json" },
            });
          }
          if (aiResp.status === 402) {
            return new Response(JSON.stringify({ error: "AI credits exhausted. Add funds in Settings → Workspace → Usage." }), {
              status: 402,
              headers: { "Content-Type": "application/json" },
            });
          }
          const t = await aiResp.text().catch(() => "");
          console.error("AI gateway error", aiResp.status, t);
          return new Response(JSON.stringify({ error: "AI service error" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }

        // Pipe through SSE while accumulating assistant content for persistence
        const stream = new ReadableStream({
          async start(controller) {
            const enc = new TextEncoder();
            const dec = new TextDecoder();
            const reader = aiResp.body!.getReader();
            let buffer = "";
            let assistantText = "";

            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += dec.decode(value, { stream: true });

                let nl: number;
                while ((nl = buffer.indexOf("\n")) !== -1) {
                  let line = buffer.slice(0, nl);
                  buffer = buffer.slice(nl + 1);
                  if (line.endsWith("\r")) line = line.slice(0, -1);
                  if (line.startsWith(":") || line.trim() === "") continue;
                  if (!line.startsWith("data: ")) continue;
                  const json = line.slice(6).trim();
                  if (json === "[DONE]") continue;
                  try {
                    const parsed = JSON.parse(json) as {
                      choices?: Array<{ delta?: { content?: string } }>;
                    };
                    const delta = parsed.choices?.[0]?.delta?.content;
                    if (delta) {
                      assistantText += delta;
                      controller.enqueue(enc.encode(sseEvent({ type: "delta", content: delta })));
                    }
                  } catch {
                    // Partial JSON — put back and wait for more
                    buffer = line + "\n" + buffer;
                    break;
                  }
                }
              }

              // Persist assistant message
              if (assistantText) {
                await supabase.from("chat_messages").insert({
                  query_id: queryId,
                  user_id: userId,
                  role: "assistant",
                  content: assistantText,
                });
              }
              controller.enqueue(enc.encode(sseEvent({ type: "done" })));
            } catch (e) {
              console.error("Stream error", e);
              controller.enqueue(enc.encode(sseEvent({ type: "error", error: "Stream interrupted" })));
            } finally {
              controller.close();
            }
          },
        });

        return new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
          },
        });
      },
    },
  },
});
