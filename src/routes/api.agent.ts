import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

// SSE helper
function sseEvent(obj: unknown) {
  return `data: ${JSON.stringify(obj)}\n\n`;
}

interface AgentSource {
  id: number;
  type: "clinicaltrials" | "pubmed" | "proprietary";
  title: string;
  url?: string;
  identifier: string;
  snippet?: string;
}

interface AgentReport {
  successes: { point: string; citations: number[] }[];
  failures: { point: string; citations: number[] }[];
  reasoning: { point: string; citations: number[] }[];
  pitfalls: { point: string; citations: number[] }[];
}

async function fetchClinicalTrials(target: string): Promise<AgentSource[]> {
  try {
    const url = `https://clinicaltrials.gov/api/v2/studies?query.term=${encodeURIComponent(target)}&pageSize=15&fields=NCTId,BriefTitle,OverallStatus,Phase,Condition,WhyStopped,PrimaryOutcomeMeasure`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json() as { studies?: Array<{ protocolSection?: any }> };
    return (data.studies ?? []).map((s, i) => {
      const ps = s.protocolSection ?? {};
      const id = ps.identificationModule?.nctId ?? `unknown-${i}`;
      const title = ps.identificationModule?.briefTitle ?? "Untitled study";
      const status = ps.statusModule?.overallStatus ?? "Unknown";
      const phase = (ps.designModule?.phases ?? []).join(", ") || "N/A";
      const conditions = (ps.conditionsModule?.conditions ?? []).join(", ");
      const whyStopped = ps.statusModule?.whyStopped;
      return {
        id: 0,
        type: "clinicaltrials" as const,
        identifier: id,
        title,
        url: `https://clinicaltrials.gov/study/${id}`,
        snippet: `${phase} · ${status}${conditions ? " · " + conditions : ""}${whyStopped ? " · Stopped: " + whyStopped : ""}`,
      };
    });
  } catch (e) {
    console.error("ClinicalTrials.gov fetch error", e);
    return [];
  }
}

async function fetchPubMed(target: string): Promise<AgentSource[]> {
  try {
    const term = `${target} clinical trial`;
    const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(term)}&retmax=10&retmode=json&sort=date`;
    const sres = await fetch(searchUrl);
    if (!sres.ok) return [];
    const sdata = await sres.json() as { esearchresult?: { idlist?: string[] } };
    const ids = sdata.esearchresult?.idlist ?? [];
    if (ids.length === 0) return [];
    const sumUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(",")}&retmode=json`;
    const sumRes = await fetch(sumUrl);
    if (!sumRes.ok) return [];
    const sumData = await sumRes.json() as { result?: Record<string, any> };
    const result = sumData.result ?? {};
    return ids
      .filter((id) => result[id])
      .map((id) => {
        const item = result[id];
        return {
          id: 0,
          type: "pubmed" as const,
          identifier: `PMID:${id}`,
          title: item.title ?? "Untitled",
          url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
          snippet: `${item.source ?? ""} ${item.pubdate ?? ""}`.trim(),
        };
      });
  } catch (e) {
    console.error("PubMed fetch error", e);
    return [];
  }
}

async function fetchProprietary(supabase: ReturnType<typeof createClient<Database>>, target: string): Promise<AgentSource[]> {
  // Loose match on target (case-insensitive substring)
  const { data, error } = await supabase
    .from("proprietary_trials")
    .select("*")
    .ilike("target", `%${target}%`)
    .limit(20);
  if (error || !data) return [];
  return data.map((t) => ({
    id: 0,
    type: "proprietary" as const,
    identifier: t.internal_id,
    title: `${t.drug_name} — ${t.indication ?? "—"} (${t.phase ?? "—"})`,
    snippet: [t.outcome, t.internal_failure_analysis, t.internal_commentary].filter(Boolean).join(" | "),
  }));
}

export const Route = createFileRoute("/api/agent")({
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

        const body = await request.json() as { target?: string; query?: string };
        const target = (body.target ?? "").trim();
        const queryText = (body.query ?? target).trim();
        if (!target || target.length > 200) return new Response("Invalid target", { status: 400 });

        const stream = new ReadableStream({
          async start(controller) {
            const enc = new TextEncoder();
            const send = (obj: unknown) => controller.enqueue(enc.encode(sseEvent(obj)));

            try {
              send({ type: "step", id: "parse", status: "done", label: `Parsed target: ${target}` });

              send({ type: "step", id: "ct", status: "running", label: "Searching ClinicalTrials.gov…" });
              send({ type: "step", id: "pm", status: "running", label: "Searching PubMed…" });
              send({ type: "step", id: "prop", status: "running", label: "Querying proprietary database…" });

              const [ctTrials, pmPapers, propTrials] = await Promise.all([
                fetchClinicalTrials(target),
                fetchPubMed(target),
                fetchProprietary(supabase, target),
              ]);

              send({ type: "step", id: "ct", status: "done", label: `ClinicalTrials.gov — found ${ctTrials.length} trials` });
              send({ type: "step", id: "pm", status: "done", label: `PubMed — found ${pmPapers.length} papers` });
              send({ type: "step", id: "prop", status: "done", label: `Proprietary DB — found ${propTrials.length} records` });

              // Number sources
              const sources: AgentSource[] = [];
              [...propTrials, ...ctTrials, ...pmPapers].forEach((s) => {
                sources.push({ ...s, id: sources.length + 1 });
              });

              if (sources.length === 0) {
                send({ type: "error", message: `No data found for "${target}". Try a different target.` });
                controller.close();
                return;
              }

              send({ type: "step", id: "analyze", status: "running", label: "Analyzing outcomes with AI agent…" });

              // Build context for AI
              const sourceContext = sources.map((s) => {
                const tag = s.type === "proprietary" ? "[PROPRIETARY]" : s.type === "clinicaltrials" ? "[CT.gov]" : "[PubMed]";
                return `[${s.id}] ${tag} ${s.identifier} — ${s.title}\n   ${s.snippet ?? ""}`;
              }).join("\n\n");

              // Structured report via tool calling
              const reportResp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${LOVABLE_API_KEY}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  model: "google/gemini-2.5-flash",
                  messages: [
                    {
                      role: "system",
                      content: "You are a clinical trial intelligence analyst. Given trial records and literature for a drug target, produce a concise, evidence-grounded synthesis. Use ONLY the provided sources. Cite each point by source number(s). Be specific about mechanisms, biomarkers, resistance, toxicity, and trial design. Treat [PROPRIETARY] sources as privileged internal knowledge.",
                    },
                    {
                      role: "user",
                      content: `Drug target: ${target}\n\nSources:\n${sourceContext}\n\nGenerate a structured analysis: clinical successes, notable failures, reasoning behind successes/failures, and remaining pitfalls in the field.`,
                    },
                  ],
                  tools: [{
                    type: "function",
                    function: {
                      name: "submit_report",
                      description: "Submit the structured clinical trial intelligence report.",
                      parameters: {
                        type: "object",
                        properties: {
                          successes: {
                            type: "array",
                            items: {
                              type: "object",
                              properties: {
                                point: { type: "string" },
                                citations: { type: "array", items: { type: "number" } },
                              },
                              required: ["point", "citations"],
                            },
                          },
                          failures: {
                            type: "array",
                            items: {
                              type: "object",
                              properties: {
                                point: { type: "string" },
                                citations: { type: "array", items: { type: "number" } },
                              },
                              required: ["point", "citations"],
                            },
                          },
                          reasoning: {
                            type: "array",
                            items: {
                              type: "object",
                              properties: {
                                point: { type: "string" },
                                citations: { type: "array", items: { type: "number" } },
                              },
                              required: ["point", "citations"],
                            },
                          },
                          pitfalls: {
                            type: "array",
                            items: {
                              type: "object",
                              properties: {
                                point: { type: "string" },
                                citations: { type: "array", items: { type: "number" } },
                              },
                              required: ["point", "citations"],
                            },
                          },
                        },
                        required: ["successes", "failures", "reasoning", "pitfalls"],
                      },
                    },
                  }],
                  tool_choice: { type: "function", function: { name: "submit_report" } },
                }),
              });

              if (!reportResp.ok) {
                const t = await reportResp.text();
                console.error("AI gateway error", reportResp.status, t);
                if (reportResp.status === 429) {
                  send({ type: "error", message: "AI rate limit exceeded. Please try again shortly." });
                } else if (reportResp.status === 402) {
                  send({ type: "error", message: "AI credits exhausted. Add credits in Workspace → Usage." });
                } else {
                  send({ type: "error", message: "AI analysis failed." });
                }
                controller.close();
                return;
              }

              const reportData = await reportResp.json() as any;
              const toolCall = reportData.choices?.[0]?.message?.tool_calls?.[0];
              let report: AgentReport = { successes: [], failures: [], reasoning: [], pitfalls: [] };
              if (toolCall?.function?.arguments) {
                try {
                  report = JSON.parse(toolCall.function.arguments);
                } catch (e) {
                  console.error("Failed to parse report", e);
                }
              }

              send({ type: "step", id: "analyze", status: "done", label: "Analysis complete" });
              send({ type: "report", report, sources });

              send({ type: "step", id: "narrate", status: "running", label: "Synthesizing narrative summary…" });

              // Streaming narrative
              const narrResp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${LOVABLE_API_KEY}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  model: "google/gemini-2.5-flash",
                  stream: true,
                  messages: [
                    {
                      role: "system",
                      content: "You are a clinical trial intelligence analyst writing a plain-language briefing for a researcher. Use markdown with section headers (## Overview, ## What's Working, ## What's Failing, ## Why, ## Open Questions). Cite sources inline using [n] where n is the source number. Be precise, mention specific drugs, biomarkers, mechanisms, and trial outcomes. 350-550 words.",
                    },
                    {
                      role: "user",
                      content: `Drug target: ${target}\n\nSources:\n${sourceContext}\n\nWrite the briefing.`,
                    },
                  ],
                }),
              });

              if (!narrResp.ok || !narrResp.body) {
                send({ type: "error", message: "Narrative generation failed." });
                controller.close();
                return;
              }

              const reader = narrResp.body.getReader();
              const decoder = new TextDecoder();
              let buffer = "";
              let narrative = "";
              let streamDone = false;

              while (!streamDone) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                let nl: number;
                while ((nl = buffer.indexOf("\n")) !== -1) {
                  let line = buffer.slice(0, nl);
                  buffer = buffer.slice(nl + 1);
                  if (line.endsWith("\r")) line = line.slice(0, -1);
                  if (!line.startsWith("data: ")) continue;
                  const json = line.slice(6).trim();
                  if (json === "[DONE]") { streamDone = true; break; }
                  try {
                    const parsed = JSON.parse(json);
                    const delta = parsed.choices?.[0]?.delta?.content;
                    if (delta) {
                      narrative += delta;
                      send({ type: "narrative_delta", delta });
                    }
                  } catch {
                    buffer = line + "\n" + buffer;
                    break;
                  }
                }
              }

              send({ type: "step", id: "narrate", status: "done", label: "Narrative ready" });

              // Funding & players extraction
              send({ type: "step", id: "funding", status: "running", label: "Mapping companies & investors…" });

              let funding: any = { companies: [], investors: [], summary: "" };
              try {
                const fundingResp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
                  method: "POST",
                  headers: {
                    Authorization: `Bearer ${LOVABLE_API_KEY}`,
                    "Content-Type": "application/json",
                  },
                  body: JSON.stringify({
                    model: "google/gemini-2.5-flash",
                    messages: [
                      {
                        role: "system",
                        content: "You map the commercial landscape of a drug target. From the provided sources, identify pharma/biotech companies sponsoring or developing assets and venture/private investors backing them. Use ONLY information present or strongly implied by the sources; do not fabricate dollar amounts. If a funding figure is not present in the sources, leave it unset and explain in the note. Cite source numbers for every entity.",
                      },
                      {
                        role: "user",
                        content: `Drug target: ${target}\n\nSources:\n${sourceContext}\n\nExtract the companies and investors active around this target. For each company include role (sponsor/developer/partner), an estimated number of trials referenced, any known funding signal, and citations. For each investor include stage (seed/Series A-D/Growth/PE/Public/Grant), the companies they back from this list, and citations. End with a 1-2 sentence summary of the commercial landscape.`,
                      },
                    ],
                    tools: [{
                      type: "function",
                      function: {
                        name: "submit_funding",
                        description: "Submit the companies and investor breakdown for this drug target.",
                        parameters: {
                          type: "object",
                          properties: {
                            companies: {
                              type: "array",
                              items: {
                                type: "object",
                                properties: {
                                  name: { type: "string" },
                                  role: { type: "string", description: "sponsor, developer, partner, acquirer, etc." },
                                  trial_count: { type: "number" },
                                  funding_usd_millions: { type: "number", description: "Total disclosed funding in USD millions if known from sources; omit if unknown." },
                                  note: { type: "string" },
                                  citations: { type: "array", items: { type: "number" } },
                                },
                                required: ["name", "role", "citations"],
                              },
                            },
                            investors: {
                              type: "array",
                              items: {
                                type: "object",
                                properties: {
                                  name: { type: "string" },
                                  stage: { type: "string" },
                                  backed_companies: { type: "array", items: { type: "string" } },
                                  amount_usd_millions: { type: "number" },
                                  note: { type: "string" },
                                  citations: { type: "array", items: { type: "number" } },
                                },
                                required: ["name", "stage", "citations"],
                              },
                            },
                            summary: { type: "string" },
                          },
                          required: ["companies", "investors", "summary"],
                        },
                      },
                    }],
                    tool_choice: { type: "function", function: { name: "submit_funding" } },
                  }),
                });

                if (fundingResp.ok) {
                  const fJson = await fundingResp.json() as any;
                  const fCall = fJson.choices?.[0]?.message?.tool_calls?.[0];
                  if (fCall?.function?.arguments) {
                    funding = JSON.parse(fCall.function.arguments);
                  }
                } else {
                  console.error("Funding extraction failed", fundingResp.status);
                }
              } catch (e) {
                console.error("Funding extraction error", e);
              }

              send({ type: "step", id: "funding", status: "done", label: `Mapped ${funding.companies?.length ?? 0} companies, ${funding.investors?.length ?? 0} investors` });
              send({ type: "funding", funding });

              // Save query
              const { data: saved, error: saveErr } = await supabase
                .from("queries")
                .insert({
                  user_id: userId,
                  target,
                  query_text: queryText,
                  report: report as any,
                  sources: sources as any,
                  narrative,
                  funding: funding as any,
                })
                .select()
                .single();
              if (saveErr) console.error("save error", saveErr);
              if (saved) send({ type: "saved", id: saved.id });

              send({ type: "done" });
              controller.close();
            } catch (e) {
              console.error("agent stream error", e);
              try {
                controller.enqueue(new TextEncoder().encode(sseEvent({ type: "error", message: "Agent error" })));
              } catch {}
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
