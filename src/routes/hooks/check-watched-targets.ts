import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import crypto from "crypto";

// ---- Source fetchers (lightweight; just enough to detect change) ----

interface SourceItem {
  id: string;
  title: string;
  meta?: string;
}

async function fetchClinicalTrials(target: string): Promise<SourceItem[]> {
  const url = `https://clinicaltrials.gov/api/v2/studies?query.term=${encodeURIComponent(
    target,
  )}&pageSize=50&sort=LastUpdatePostDate:desc`;
  try {
    const res = await fetch(url);
    if (!res.ok) return [];
    const json = (await res.json()) as { studies?: Array<{ protocolSection?: Record<string, unknown> }> };
    return (json.studies ?? []).map((s) => {
      const ps = s.protocolSection ?? {};
      const idMod = (ps as { identificationModule?: { nctId?: string; briefTitle?: string } }).identificationModule ?? {};
      const stMod = (ps as { statusModule?: { overallStatus?: string; lastUpdatePostDateStruct?: { date?: string } } }).statusModule ?? {};
      const dsMod = (ps as { designModule?: { phases?: string[] } }).designModule ?? {};
      return {
        id: idMod.nctId ?? "",
        title: idMod.briefTitle ?? "Untitled trial",
        meta: `${(dsMod.phases ?? []).join("/")} · ${stMod.overallStatus ?? ""} · ${stMod.lastUpdatePostDateStruct?.date ?? ""}`,
      };
    }).filter((x) => x.id);
  } catch {
    return [];
  }
}

async function fetchPubMed(target: string): Promise<SourceItem[]> {
  try {
    const search = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(
      target,
    )}&retmode=json&retmax=30&sort=pub+date`;
    const res = await fetch(search);
    if (!res.ok) return [];
    const json = (await res.json()) as { esearchresult?: { idlist?: string[] } };
    const ids = json.esearchresult?.idlist ?? [];
    return ids.map((id) => ({ id, title: `PMID ${id}` }));
  } catch {
    return [];
  }
}

async function fetchOpenFDA(target: string): Promise<SourceItem[]> {
  try {
    const url = `https://api.fda.gov/drug/event.json?search=patient.drug.openfda.generic_name:%22${encodeURIComponent(
      target,
    )}%22&limit=20`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const json = (await res.json()) as { results?: Array<{ safetyreportid?: string; receivedate?: string }> };
    return (json.results ?? []).map((r) => ({
      id: r.safetyreportid ?? "",
      title: `FAERS report ${r.safetyreportid ?? ""}`,
      meta: r.receivedate,
    })).filter((x) => x.id);
  } catch {
    return [];
  }
}

const SOURCES = {
  clinicaltrials: { label: "ClinicalTrials.gov", fetcher: fetchClinicalTrials },
  pubmed: { label: "PubMed", fetcher: fetchPubMed },
  openfda: { label: "OpenFDA", fetcher: fetchOpenFDA },
} as const;

type SourceKey = keyof typeof SOURCES;

function hashItems(items: SourceItem[]): string {
  const normalized = items
    .map((i) => i.id)
    .filter(Boolean)
    .sort()
    .join("|");
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

export const Route = createFileRoute("/hooks/check-watched-targets")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = request.headers.get("authorization");
        const expected = `Bearer ${process.env.SUPABASE_PUBLISHABLE_KEY}`;
        if (auth !== expected) {
          return new Response(JSON.stringify({ error: "unauthorized" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }

        // Distinct targets being watched
        const { data: watched, error: wErr } = await supabaseAdmin
          .from("watched_targets")
          .select("target");
        if (wErr) {
          return new Response(JSON.stringify({ error: wErr.message }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
        const targets = Array.from(new Set((watched ?? []).map((w) => w.target)));

        let totalChanges = 0;
        let totalNotifications = 0;

        for (const target of targets) {
          for (const sourceKey of Object.keys(SOURCES) as SourceKey[]) {
            const { label, fetcher } = SOURCES[sourceKey];
            const items = await fetcher(target);
            const hash = hashItems(items);
            const itemCount = items.length;

            const { data: snap } = await supabaseAdmin
              .from("target_snapshots")
              .select("content_hash, item_count, last_payload")
              .eq("target", target)
              .eq("source", sourceKey)
              .maybeSingle();

            const isFirst = !snap;
            const changed = !isFirst && snap.content_hash !== hash;

            // Upsert snapshot
            await supabaseAdmin.from("target_snapshots").upsert(
              [{
                target,
                source: sourceKey,
                content_hash: hash,
                item_count: itemCount,
                last_payload: items.slice(0, 50) as unknown as import("@/integrations/supabase/types").Json,
                last_checked_at: new Date().toISOString(),
              }],
              { onConflict: "target,source" },
            );

            if (!changed) continue;

            // Compute new items vs previous payload
            const prevIds = new Set(
              ((snap?.last_payload as unknown as SourceItem[] | null) ?? []).map((i) => i.id),
            );
            const newItems = items.filter((i) => !prevIds.has(i.id));
            if (newItems.length === 0) continue;

            totalChanges++;

            // All users watching this target
            const { data: watchers } = await supabaseAdmin
              .from("watched_targets")
              .select("user_id, query_id")
              .eq("target", target);

            const summary = newItems
              .slice(0, 3)
              .map((i) => i.title)
              .join(" · ");

            const rows = (watchers ?? []).map((w) => ({
              user_id: w.user_id,
              target,
              source: sourceKey,
              title: `${newItems.length} new ${label} update${newItems.length > 1 ? "s" : ""} for ${target}`,
              summary,
              payload: newItems as unknown as import("@/integrations/supabase/types").Json,
              query_id: w.query_id,
            }));

            if (rows.length > 0) {
              const { error: insErr } = await supabaseAdmin.from("notifications").insert(rows);
              if (!insErr) totalNotifications += rows.length;
            }
          }
        }

        return new Response(
          JSON.stringify({
            success: true,
            targets_checked: targets.length,
            sources_changed: totalChanges,
            notifications_created: totalNotifications,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    },
  },
});
