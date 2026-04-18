import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

// SSE helper
function sseEvent(obj: unknown) {
  return `data: ${JSON.stringify(obj)}\n\n`;
}

type SourceType =
  | "clinicaltrials"
  | "pubmed"
  | "proprietary"
  | "europepmc"
  | "openfda"
  | "uniprot"
  | "chembl"
  | "pubchem"
  | "geo"
  | "gdc"
  | "depmap"
  | "cellosaurus"
  | "impc"
  | "mgi"
  | "pride";

interface AgentSource {
  id: number;
  type: SourceType;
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

// ---------- Clinical sources ----------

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
    const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(term)}&retmax=8&retmode=json&sort=date`;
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

async function fetchOpenFDA(target: string): Promise<AgentSource[]> {
  try {
    // Drug adverse events / labeling mentions
    const url = `https://api.fda.gov/drug/event.json?search=${encodeURIComponent(`patient.drug.openfda.generic_name:"${target}"`)}&limit=5`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json() as { results?: any[]; meta?: any };
    const results = data.results ?? [];
    if (results.length === 0) return [];
    // Aggregate one summary entry
    const reactions = new Map<string, number>();
    results.forEach((r) => {
      (r.patient?.reaction ?? []).forEach((rx: any) => {
        const term = rx.reactionmeddrapt;
        if (term) reactions.set(term, (reactions.get(term) ?? 0) + 1);
      });
    });
    const top = [...reactions.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t, n]) => `${t} (${n})`).join(", ");
    return [{
      id: 0,
      type: "openfda",
      identifier: `openFDA:${target}`,
      title: `FDA FAERS adverse event signals for ${target}`,
      url: `https://open.fda.gov/data/faers/`,
      snippet: top || "Adverse event records returned without coded reactions.",
    }];
  } catch (e) {
    console.error("openFDA error", e);
    return [];
  }
}

async function fetchEuropePMC(target: string): Promise<AgentSource[]> {
  try {
    const term = `${target} (preclinical OR mechanism OR knockout OR mouse OR organoid)`;
    const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(term)}&format=json&pageSize=8&sort=DATE_desc`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json() as { resultList?: { result?: any[] } };
    const list = data.resultList?.result ?? [];
    return list.map((p) => ({
      id: 0,
      type: "europepmc" as const,
      identifier: p.pmid ? `PMID:${p.pmid}` : (p.id ? `EPMC:${p.id}` : "EPMC"),
      title: p.title ?? "Untitled",
      url: p.pmid ? `https://europepmc.org/article/MED/${p.pmid}` : `https://europepmc.org/search?query=${encodeURIComponent(term)}`,
      snippet: `${p.journalTitle ?? ""} ${p.pubYear ?? ""}${p.authorString ? " · " + p.authorString.slice(0, 80) : ""}`.trim(),
    }));
  } catch (e) {
    console.error("EuropePMC error", e);
    return [];
  }
}

async function fetchUniProt(target: string): Promise<AgentSource[]> {
  try {
    const url = `https://rest.uniprot.org/uniprotkb/search?query=${encodeURIComponent(target)}+AND+reviewed:true+AND+organism_id:9606&format=json&size=3&fields=accession,id,protein_name,gene_names,cc_function`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json() as { results?: any[] };
    return (data.results ?? []).map((p) => {
      const acc = p.primaryAccession;
      const name = p.proteinDescription?.recommendedName?.fullName?.value ?? p.uniProtkbId ?? acc;
      const fn = (p.comments ?? []).find((c: any) => c.commentType === "FUNCTION")?.texts?.[0]?.value;
      const gene = (p.genes ?? []).map((g: any) => g.geneName?.value).filter(Boolean).join(", ");
      return {
        id: 0,
        type: "uniprot" as const,
        identifier: `UniProt:${acc}`,
        title: `${name}${gene ? ` (${gene})` : ""}`,
        url: `https://www.uniprot.org/uniprotkb/${acc}`,
        snippet: fn ? fn.slice(0, 320) : "Reviewed human protein entry.",
      };
    });
  } catch (e) {
    console.error("UniProt error", e);
    return [];
  }
}

async function fetchChEMBL(target: string): Promise<AgentSource[]> {
  try {
    const tRes = await fetch(`https://www.ebi.ac.uk/chembl/api/data/target/search?q=${encodeURIComponent(target)}&format=json&limit=2`);
    if (!tRes.ok) return [];
    const tData = await tRes.json() as { targets?: any[] };
    const targets = tData.targets ?? [];
    return targets.slice(0, 2).map((t) => ({
      id: 0,
      type: "chembl" as const,
      identifier: `ChEMBL:${t.target_chembl_id}`,
      title: `${t.pref_name ?? t.target_chembl_id} — ${t.target_type ?? ""}`.trim(),
      url: `https://www.ebi.ac.uk/chembl/target_report_card/${t.target_chembl_id}/`,
      snippet: `Organism: ${t.organism ?? "—"} · Components: ${(t.target_components?.length ?? 0)} · Bioactivity records available`,
    }));
  } catch (e) {
    console.error("ChEMBL error", e);
    return [];
  }
}

async function fetchPubChem(target: string): Promise<AgentSource[]> {
  try {
    // Use PubChem gene endpoint for the target symbol (works for HGNC-style names like KRAS, BTK)
    const symbol = target.split(/\s+/)[0].toUpperCase();
    const res = await fetch(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/gene/symbol/${encodeURIComponent(symbol)}/human/summary/JSON`);
    if (!res.ok) return [];
    const data = await res.json() as { GeneSummaries?: { GeneSummary?: any[] } };
    const list = data.GeneSummaries?.GeneSummary ?? [];
    return list.slice(0, 1).map((g: any) => ({
      id: 0,
      type: "pubchem" as const,
      identifier: `PubChem-Gene:${g.GeneID}`,
      title: `${g.Symbol} — ${g.Name ?? ""}`.trim(),
      url: `https://pubchem.ncbi.nlm.nih.gov/gene/${g.GeneID}`,
      snippet: `${g.Description ?? ""}`.slice(0, 300) || "PubChem gene record with linked bioassays and tested compounds.",
    }));
  } catch (e) {
    console.error("PubChem error", e);
    return [];
  }
}

async function fetchGEO(target: string): Promise<AgentSource[]> {
  try {
    const term = `${target}[Gene Symbol]`;
    const res = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=gds&term=${encodeURIComponent(term)}&retmax=4&retmode=json`);
    if (!res.ok) return [];
    const data = await res.json() as { esearchresult?: { idlist?: string[] } };
    const ids = data.esearchresult?.idlist ?? [];
    if (ids.length === 0) return [];
    const sum = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=gds&id=${ids.join(",")}&retmode=json`);
    if (!sum.ok) return [];
    const sd = await sum.json() as { result?: Record<string, any> };
    const r = sd.result ?? {};
    return ids.filter((i) => r[i]).map((i) => {
      const it = r[i];
      const acc = it.accession ?? `GDS${i}`;
      return {
        id: 0,
        type: "geo" as const,
        identifier: `GEO:${acc}`,
        title: it.title ?? "GEO dataset",
        url: `https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=${acc}`,
        snippet: `${it.gpl ? "Platform " + it.gpl + " · " : ""}${it.taxon ?? ""}${it.summary ? " · " + String(it.summary).slice(0, 200) : ""}`.trim(),
      };
    });
  } catch (e) {
    console.error("GEO error", e);
    return [];
  }
}

async function fetchGDC(target: string): Promise<AgentSource[]> {
  try {
    const symbol = target.split(/\s+/)[0].toUpperCase();
    const filters = encodeURIComponent(JSON.stringify({
      op: "in",
      content: { field: "genes.symbol", value: [symbol] },
    }));
    const res = await fetch(`https://api.gdc.cancer.gov/genes?filters=${filters}&fields=symbol,gene_id,biotype,description,cytoband&size=1&format=json`);
    if (!res.ok) return [];
    const data = await res.json() as { data?: { hits?: any[] } };
    const hits = data.data?.hits ?? [];
    if (hits.length === 0) return [];
    const g = hits[0];
    return [{
      id: 0,
      type: "gdc" as const,
      identifier: `GDC:${g.gene_id ?? symbol}`,
      title: `TCGA/GDC profile — ${g.symbol}`,
      url: `https://portal.gdc.cancer.gov/genes/${g.gene_id ?? symbol}`,
      snippet: `${g.description ? String(g.description).slice(0, 240) : "Pan-cancer mutation, expression and CNV profile across TCGA cohorts."}${g.cytoband ? " · " + (Array.isArray(g.cytoband) ? g.cytoband.join(",") : g.cytoband) : ""}`,
    }];
  } catch (e) {
    console.error("GDC error", e);
    return [];
  }
}

async function fetchDepMap(target: string): Promise<AgentSource[]> {
  // DepMap has no open REST search; provide a curated portal pointer for the gene symbol.
  const symbol = target.split(/\s+/)[0].toUpperCase();
  return [{
    id: 0,
    type: "depmap",
    identifier: `DepMap:${symbol}`,
    title: `DepMap dependency profile — ${symbol}`,
    url: `https://depmap.org/portal/gene/${symbol}?tab=overview`,
    snippet: `Cancer cell-line CRISPR & RNAi dependency, expression, mutation, and co-essentiality data for ${symbol} across the Cancer Cell Line Encyclopedia.`,
  }];
}

async function fetchCellosaurus(target: string): Promise<AgentSource[]> {
  try {
    const res = await fetch(`https://api.cellosaurus.org/search/cell-line?q=${encodeURIComponent(target)}&format=json&rows=3&fields=id,ac,sy,di,derived-from-site`);
    if (!res.ok) return [];
    const data = await res.json() as any;
    const lines = data?.["Cellosaurus"]?.["cell-line-list"] ?? data?.["cell-line-list"] ?? [];
    if (!Array.isArray(lines) || lines.length === 0) return [];
    return lines.slice(0, 3).map((c: any) => {
      const id = (c.accession?.[0]?.value) ?? (c["accession-list"]?.[0]?.value) ?? "CVCL";
      const name = c.name ?? c["name-list"]?.[0]?.value ?? id;
      return {
        id: 0,
        type: "cellosaurus" as const,
        identifier: `Cellosaurus:${id}`,
        title: `Cell line ${name}`,
        url: `https://www.cellosaurus.org/${id}`,
        snippet: `Reference cell-line entry relevant to ${target} models.`,
      };
    });
  } catch (e) {
    console.error("Cellosaurus error", e);
    return [];
  }
}

async function fetchMGI(target: string): Promise<AgentSource[]> {
  // MGI has no simple JSON search; return a curated portal entry for the gene symbol.
  const symbol = target.split(/\s+/)[0];
  return [{
    id: 0,
    type: "mgi",
    identifier: `MGI:${symbol}`,
    title: `Mouse Genome Informatics — ${symbol}`,
    url: `https://www.informatics.jax.org/quicksearch/summary?queryType=exactPhrase&query=${encodeURIComponent(symbol)}`,
    snippet: `Mouse ortholog, allele, and phenotype catalog (knockouts, conditional alleles, transgenics) for ${symbol}.`,
  }];
}

async function fetchIMPC(target: string): Promise<AgentSource[]> {
  try {
    const symbol = target.split(/\s+/)[0];
    const res = await fetch(`https://www.ebi.ac.uk/mi/impc/solr/gene/select?q=marker_symbol:${encodeURIComponent(symbol)}&wt=json&rows=1`);
    if (!res.ok) return [];
    const data = await res.json() as { response?: { docs?: any[] } };
    const docs = data.response?.docs ?? [];
    if (docs.length === 0) return [];
    const d = docs[0];
    const phenos: string[] = d.top_level_mp_term_name ?? d.mp_term_name ?? [];
    return [{
      id: 0,
      type: "impc",
      identifier: `IMPC:${d.mgi_accession_id ?? symbol}`,
      title: `IMPC knockout phenotypes — ${symbol}`,
      url: `https://www.mousephenotype.org/data/genes/${d.mgi_accession_id ?? symbol}`,
      snippet: phenos.length ? `Phenotypes: ${phenos.slice(0, 8).join(", ")}` : `Standardized knockout-mouse phenotyping data for ${symbol}.`,
    }];
  } catch (e) {
    console.error("IMPC error", e);
    return [];
  }
}

async function fetchPRIDE(target: string): Promise<AgentSource[]> {
  try {
    const res = await fetch(`https://www.ebi.ac.uk/pride/ws/archive/v2/projects?keyword=${encodeURIComponent(target)}&pageSize=3`);
    if (!res.ok) return [];
    const data = await res.json() as any;
    const list = data?._embedded?.compactprojects ?? data?._embedded?.projects ?? [];
    if (!Array.isArray(list) || list.length === 0) return [];
    return list.slice(0, 3).map((p: any) => ({
      id: 0,
      type: "pride" as const,
      identifier: `PRIDE:${p.accession}`,
      title: p.title ?? `PRIDE proteomics dataset ${p.accession}`,
      url: `https://www.ebi.ac.uk/pride/archive/projects/${p.accession}`,
      snippet: `${p.projectDescription ? String(p.projectDescription).slice(0, 240) : "Proteomics dataset."}`,
    }));
  } catch (e) {
    console.error("PRIDE error", e);
    return [];
  }
}

// ---------- Route ----------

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

              // ----- CLINICAL FETCHES -----
              send({ type: "step", id: "ct", status: "running", label: "Searching ClinicalTrials.gov…" });
              send({ type: "step", id: "pm", status: "running", label: "Searching PubMed…" });
              send({ type: "step", id: "prop", status: "running", label: "Querying proprietary database…" });
              send({ type: "step", id: "fda", status: "running", label: "Querying openFDA FAERS…" });

              const [ctTrials, pmPapers, propTrials, fdaSrcs] = await Promise.all([
                fetchClinicalTrials(target),
                fetchPubMed(target),
                fetchProprietary(supabase, target),
                fetchOpenFDA(target),
              ]);

              send({ type: "step", id: "ct", status: "done", label: `ClinicalTrials.gov — ${ctTrials.length} trials` });
              send({ type: "step", id: "pm", status: "done", label: `PubMed — ${pmPapers.length} papers` });
              send({ type: "step", id: "prop", status: "done", label: `Proprietary DB — ${propTrials.length} records` });
              send({ type: "step", id: "fda", status: "done", label: `openFDA — ${fdaSrcs.length} signal${fdaSrcs.length === 1 ? "" : "s"}` });

              // ----- PRECLINICAL FETCHES -----
              send({ type: "step", id: "epmc", status: "running", label: "Searching Europe PMC (preclinical)…" });
              send({ type: "step", id: "uniprot", status: "running", label: "Fetching UniProt protein record…" });
              send({ type: "step", id: "chembl", status: "running", label: "Querying ChEMBL bioactivity…" });
              send({ type: "step", id: "pubchem", status: "running", label: "Fetching PubChem gene record…" });
              send({ type: "step", id: "geo", status: "running", label: "Searching GEO datasets…" });
              send({ type: "step", id: "gdc", status: "running", label: "Querying GDC/TCGA…" });
              send({ type: "step", id: "depmap", status: "running", label: "Pulling DepMap dependency profile…" });
              send({ type: "step", id: "cell", status: "running", label: "Searching Cellosaurus cell lines…" });
              send({ type: "step", id: "impc", status: "running", label: "Querying IMPC knockout phenotypes…" });
              send({ type: "step", id: "mgi", status: "running", label: "Fetching MGI mouse models…" });
              send({ type: "step", id: "pride", status: "running", label: "Searching PRIDE proteomics…" });

              const [
                epmcSrcs, uniprotSrcs, chemblSrcs, pubchemSrcs, geoSrcs,
                gdcSrcs, depmapSrcs, cellSrcs, impcSrcs, mgiSrcs, prideSrcs,
              ] = await Promise.all([
                fetchEuropePMC(target),
                fetchUniProt(target),
                fetchChEMBL(target),
                fetchPubChem(target),
                fetchGEO(target),
                fetchGDC(target),
                fetchDepMap(target),
                fetchCellosaurus(target),
                fetchIMPC(target),
                fetchMGI(target),
                fetchPRIDE(target),
              ]);

              send({ type: "step", id: "epmc", status: "done", label: `Europe PMC — ${epmcSrcs.length} papers` });
              send({ type: "step", id: "uniprot", status: "done", label: `UniProt — ${uniprotSrcs.length} entries` });
              send({ type: "step", id: "chembl", status: "done", label: `ChEMBL — ${chemblSrcs.length} targets` });
              send({ type: "step", id: "pubchem", status: "done", label: `PubChem — ${pubchemSrcs.length} entries` });
              send({ type: "step", id: "geo", status: "done", label: `GEO — ${geoSrcs.length} datasets` });
              send({ type: "step", id: "gdc", status: "done", label: `GDC/TCGA — ${gdcSrcs.length} entries` });
              send({ type: "step", id: "depmap", status: "done", label: `DepMap — ${depmapSrcs.length} profile` });
              send({ type: "step", id: "cell", status: "done", label: `Cellosaurus — ${cellSrcs.length} cell lines` });
              send({ type: "step", id: "impc", status: "done", label: `IMPC — ${impcSrcs.length} entries` });
              send({ type: "step", id: "mgi", status: "done", label: `MGI — ${mgiSrcs.length} entries` });
              send({ type: "step", id: "pride", status: "done", label: `PRIDE — ${prideSrcs.length} datasets` });

              // Number sources — clinical first, then preclinical
              const clinicalRaw = [...propTrials, ...ctTrials, ...pmPapers, ...fdaSrcs];
              const preclinicalRaw = [
                ...uniprotSrcs, ...gdcSrcs, ...depmapSrcs, ...chemblSrcs, ...pubchemSrcs,
                ...geoSrcs, ...prideSrcs, ...impcSrcs, ...mgiSrcs, ...cellSrcs, ...epmcSrcs,
              ];
              const sources: AgentSource[] = [];
              [...clinicalRaw, ...preclinicalRaw].forEach((s) => {
                sources.push({ ...s, id: sources.length + 1 });
              });

              if (sources.length === 0) {
                send({ type: "error", message: `No data found for "${target}". Try a different target.` });
                controller.close();
                return;
              }

              const PRECLINICAL_TYPES: SourceType[] = [
                "europepmc", "uniprot", "chembl", "pubchem", "geo", "gdc",
                "depmap", "cellosaurus", "impc", "mgi", "pride",
              ];
              const clinicalSources = sources.filter((s) => !PRECLINICAL_TYPES.includes(s.type));
              const preclinicalSources = sources.filter((s) => PRECLINICAL_TYPES.includes(s.type));

              const fmt = (s: AgentSource) => `[${s.id}] [${s.type.toUpperCase()}] ${s.identifier} — ${s.title}\n   ${s.snippet ?? ""}`;
              const clinicalContext = clinicalSources.map(fmt).join("\n\n");
              const preclinicalContext = preclinicalSources.map(fmt).join("\n\n");
              const allContext = sources.map(fmt).join("\n\n");

              send({ type: "step", id: "analyze", status: "running", label: "Analyzing clinical outcomes…" });

              // Structured clinical report via tool calling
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
                      content: `Drug target: ${target}\n\nSources (clinical-focused):\n${clinicalContext}\n\nGenerate a structured analysis: clinical successes, notable failures, reasoning behind successes/failures, and remaining pitfalls.`,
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
                          successes: { type: "array", items: { type: "object", properties: { point: { type: "string" }, citations: { type: "array", items: { type: "number" } } }, required: ["point", "citations"] } },
                          failures: { type: "array", items: { type: "object", properties: { point: { type: "string" }, citations: { type: "array", items: { type: "number" } } }, required: ["point", "citations"] } },
                          reasoning: { type: "array", items: { type: "object", properties: { point: { type: "string" }, citations: { type: "array", items: { type: "number" } } }, required: ["point", "citations"] } },
                          pitfalls: { type: "array", items: { type: "object", properties: { point: { type: "string" }, citations: { type: "array", items: { type: "number" } } }, required: ["point", "citations"] } },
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
                if (reportResp.status === 429) send({ type: "error", message: "AI rate limit exceeded. Please try again shortly." });
                else if (reportResp.status === 402) send({ type: "error", message: "AI credits exhausted. Add credits in Workspace → Usage." });
                else send({ type: "error", message: "AI analysis failed." });
                controller.close();
                return;
              }

              const reportData = await reportResp.json() as any;
              const toolCall = reportData.choices?.[0]?.message?.tool_calls?.[0];
              let report: AgentReport = { successes: [], failures: [], reasoning: [], pitfalls: [] };
              if (toolCall?.function?.arguments) {
                try { report = JSON.parse(toolCall.function.arguments); } catch (e) { console.error("Failed to parse report", e); }
              }

              send({ type: "step", id: "analyze", status: "done", label: "Clinical analysis complete" });
              send({ type: "report", report, sources });

              send({ type: "step", id: "narrate", status: "running", label: "Synthesizing narrative summary…" });

              const narrResp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
                method: "POST",
                headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
                body: JSON.stringify({
                  model: "google/gemini-2.5-flash",
                  stream: true,
                  messages: [
                    { role: "system", content: "You are a clinical trial intelligence analyst writing a plain-language briefing for a researcher. Use markdown with section headers (## Overview, ## What's Working, ## What's Failing, ## Why, ## Open Questions). Cite sources inline using [n] where n is the source number. Be precise, mention specific drugs, biomarkers, mechanisms, and trial outcomes. 350-550 words." },
                    { role: "user", content: `Drug target: ${target}\n\nSources:\n${allContext}\n\nWrite the briefing.` },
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

              // ----- PRECLINICAL DIRECTIONS -----
              send({ type: "step", id: "preclin", status: "running", label: "Synthesizing emerging preclinical directions…" });

              let preclinical: any = { directions: [], biology: [], models: [], chemistry: [], summary: "" };
              try {
                const preResp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
                  method: "POST",
                  headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
                  body: JSON.stringify({
                    model: "google/gemini-2.5-flash",
                    messages: [
                      { role: "system", content: "You map the EMERGING / PRECLINICAL landscape of a drug target. Use ONLY the provided preclinical sources (UniProt, ChEMBL, PubChem, GEO, GDC/TCGA, DepMap, Cellosaurus, IMPC, MGI, PRIDE, Europe PMC). Be specific: mention biomarkers, dependencies, resistance nodes, mouse phenotypes, expression patterns, tractable chemotypes. Cite source numbers for every claim. Do not fabricate data." },
                      { role: "user", content: `Drug target: ${target}\n\nPreclinical sources:\n${preclinicalContext || "(none)"}\n\nProduce: emerging therapeutic directions, target biology insights, recommended preclinical models, and chemistry/tool-compound notes.` },
                    ],
                    tools: [{
                      type: "function",
                      function: {
                        name: "submit_preclinical",
                        description: "Submit the preclinical / emerging-direction breakdown for this drug target.",
                        parameters: {
                          type: "object",
                          properties: {
                            directions: {
                              type: "array",
                              description: "Emerging therapeutic directions (new modalities, combinations, indications, mechanisms).",
                              items: {
                                type: "object",
                                properties: {
                                  title: { type: "string" },
                                  rationale: { type: "string" },
                                  maturity: { type: "string", description: "hypothesis | early preclinical | advanced preclinical | IND-enabling" },
                                  citations: { type: "array", items: { type: "number" } },
                                },
                                required: ["title", "rationale", "citations"],
                              },
                            },
                            biology: {
                              type: "array",
                              description: "Target biology / dependency / expression insights.",
                              items: {
                                type: "object",
                                properties: { point: { type: "string" }, citations: { type: "array", items: { type: "number" } } },
                                required: ["point", "citations"],
                              },
                            },
                            models: {
                              type: "array",
                              description: "Recommended preclinical models (cell lines, mouse models, organoids).",
                              items: {
                                type: "object",
                                properties: {
                                  name: { type: "string" },
                                  kind: { type: "string", description: "cell line | mouse KO | PDX | organoid | other" },
                                  note: { type: "string" },
                                  citations: { type: "array", items: { type: "number" } },
                                },
                                required: ["name", "kind", "citations"],
                              },
                            },
                            chemistry: {
                              type: "array",
                              description: "Chemistry / tool compounds / tractability notes.",
                              items: {
                                type: "object",
                                properties: { point: { type: "string" }, citations: { type: "array", items: { type: "number" } } },
                                required: ["point", "citations"],
                              },
                            },
                            summary: { type: "string" },
                          },
                          required: ["directions", "biology", "models", "chemistry", "summary"],
                        },
                      },
                    }],
                    tool_choice: { type: "function", function: { name: "submit_preclinical" } },
                  }),
                });

                if (preResp.ok) {
                  const pJson = await preResp.json() as any;
                  const pCall = pJson.choices?.[0]?.message?.tool_calls?.[0];
                  if (pCall?.function?.arguments) {
                    preclinical = JSON.parse(pCall.function.arguments);
                  }
                } else {
                  console.error("Preclinical extraction failed", preResp.status);
                }
              } catch (e) {
                console.error("Preclinical extraction error", e);
              }

              send({ type: "step", id: "preclin", status: "done", label: `Preclinical — ${preclinical.directions?.length ?? 0} directions, ${preclinical.models?.length ?? 0} models` });
              send({ type: "preclinical", preclinical });

              // ----- FUNDING / PLAYERS -----
              send({ type: "step", id: "funding", status: "running", label: "Mapping companies & investors…" });

              let funding: any = { companies: [], investors: [], summary: "" };
              try {
                const fundingResp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
                  method: "POST",
                  headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
                  body: JSON.stringify({
                    model: "google/gemini-2.5-flash",
                    messages: [
                      { role: "system", content: "You map the commercial landscape of a drug target. From the provided sources, identify pharma/biotech companies sponsoring or developing assets and venture/private investors backing them. Use ONLY information present or strongly implied by the sources; do not fabricate dollar amounts. If a funding figure is not present in the sources, leave it unset and explain in the note. Cite source numbers for every entity." },
                      { role: "user", content: `Drug target: ${target}\n\nSources:\n${allContext}\n\nExtract the companies and investors active around this target. For each company include role (sponsor/developer/partner), an estimated number of trials referenced, any known funding signal, and citations. For each investor include stage (seed/Series A-D/Growth/PE/Public/Grant), the companies they back from this list, and citations. End with a 1-2 sentence summary of the commercial landscape.` },
                    ],
                    tools: [{
                      type: "function",
                      function: {
                        name: "submit_funding",
                        description: "Submit the companies and investor breakdown for this drug target.",
                        parameters: {
                          type: "object",
                          properties: {
                            companies: { type: "array", items: { type: "object", properties: { name: { type: "string" }, role: { type: "string" }, trial_count: { type: "number" }, funding_usd_millions: { type: "number" }, note: { type: "string" }, citations: { type: "array", items: { type: "number" } } }, required: ["name", "role", "citations"] } },
                            investors: { type: "array", items: { type: "object", properties: { name: { type: "string" }, stage: { type: "string" }, backed_companies: { type: "array", items: { type: "string" } }, amount_usd_millions: { type: "number" }, note: { type: "string" }, citations: { type: "array", items: { type: "number" } } }, required: ["name", "stage", "citations"] } },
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
                  if (fCall?.function?.arguments) funding = JSON.parse(fCall.function.arguments);
                } else {
                  console.error("Funding extraction failed", fundingResp.status);
                }
              } catch (e) {
                console.error("Funding extraction error", e);
              }

              send({ type: "step", id: "funding", status: "done", label: `Mapped ${funding.companies?.length ?? 0} companies, ${funding.investors?.length ?? 0} investors` });
              send({ type: "funding", funding });

              // ----- SYNOPSIS (executive overview) -----
              send({ type: "step", id: "synopsis", status: "running", label: "Drafting executive synopsis…" });
              let synopsis: any = {
                target_biology: "", preclinical_landscape: "", animal_models: "",
                clinical_history: "", failure_patterns: "", white_space: "",
              };
              try {
                const synResp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
                  method: "POST",
                  headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
                  body: JSON.stringify({
                    model: "google/gemini-2.5-flash",
                    messages: [
                      { role: "system", content: "You are a senior translational scientist writing the executive synopsis at the front of a drug-target intelligence report. Use ONLY the provided sources. Cite EVERY factual claim inline using [n] (the source numbers). Be specific (mention drugs, compound classes, receptor subtypes, biomarkers, KO mouse phenotypes, trial NCT IDs, adverse events). Each section should be 3-6 dense sentences in plain language. Do not invent data — if a section is thin in the sources, say so explicitly." },
                      { role: "user", content: `Drug target: ${target}\n\nSources:\n${allContext}\n\nProduce a six-section synopsis answering:\n1. Target Biology Summary — what the target does, its role in signaling, known receptor subtypes / isoforms / paralogs.\n2. Preclinical Landscape — compound classes tested, binding affinities/selectivity, early toxicity signals.\n3. Animal Model Outcomes — which approaches worked in mouse/disease models and what failed (be concrete about phenotypes & strains).\n4. Clinical Trial History — Phase I/II/III trials touching this pathway, outcomes, adverse events. Reference NCT IDs where possible.\n5. Failure Pattern Analysis — why past programs were discontinued (toxicity, selectivity, translation, biomarker).\n6. White Space Map — indications, populations, modalities or delivery mechanisms not yet explored.` },
                    ],
                    tools: [{
                      type: "function",
                      function: {
                        name: "submit_synopsis",
                        description: "Submit the six-section executive synopsis.",
                        parameters: {
                          type: "object",
                          properties: {
                            target_biology: { type: "string" },
                            preclinical_landscape: { type: "string" },
                            animal_models: { type: "string" },
                            clinical_history: { type: "string" },
                            failure_patterns: { type: "string" },
                            white_space: { type: "string" },
                          },
                          required: ["target_biology", "preclinical_landscape", "animal_models", "clinical_history", "failure_patterns", "white_space"],
                        },
                      },
                    }],
                    tool_choice: { type: "function", function: { name: "submit_synopsis" } },
                  }),
                });
                if (synResp.ok) {
                  const sJson = await synResp.json() as any;
                  const sCall = sJson.choices?.[0]?.message?.tool_calls?.[0];
                  if (sCall?.function?.arguments) synopsis = JSON.parse(sCall.function.arguments);
                } else {
                  console.error("Synopsis extraction failed", synResp.status);
                }
              } catch (e) {
                console.error("Synopsis extraction error", e);
              }
              send({ type: "step", id: "synopsis", status: "done", label: "Synopsis ready" });
              send({ type: "synopsis", synopsis });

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
                  preclinical: preclinical as any,
                  synopsis: synopsis as any,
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
