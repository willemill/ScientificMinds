import ReactMarkdown from "react-markdown";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ExternalLink, CheckCircle2, XCircle, Lightbulb, AlertTriangle, Lock, Building2, Banknote, TrendingUp, Beaker, Dna, Microscope, FlaskConical, Sparkles, Printer, Activity, Mouse, Stethoscope, AlertOctagon, Compass, BarChart3, MessageCircle } from "lucide-react";
import { ChatView } from "@/components/ChatView";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis, Legend } from "recharts";

export type ReportSourceType =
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

export interface ReportSource {
  id: number;
  type: ReportSourceType;
  title: string;
  url?: string;
  identifier: string;
  snippet?: string;
}

export interface PreclinicalDirection {
  title: string;
  rationale: string;
  maturity?: string;
  citations: number[];
}
export interface PreclinicalModel {
  name: string;
  kind: string;
  note?: string;
  citations: number[];
}
export interface PreclinicalData {
  directions: PreclinicalDirection[];
  biology: { point: string; citations: number[] }[];
  models: PreclinicalModel[];
  chemistry: { point: string; citations: number[] }[];
  summary?: string;
}

const PRECLINICAL_TYPES: ReportSourceType[] = [
  "europepmc", "uniprot", "chembl", "pubchem", "geo", "gdc",
  "depmap", "cellosaurus", "impc", "mgi", "pride",
];
export const isPreclinicalSource = (t: ReportSourceType) => PRECLINICAL_TYPES.includes(t);

export interface ReportData {
  successes: { point: string; citations: number[] }[];
  failures: { point: string; citations: number[] }[];
  reasoning: { point: string; citations: number[] }[];
  pitfalls: { point: string; citations: number[] }[];
}

export interface SynopsisData {
  target_biology: string;
  preclinical_landscape: string;
  animal_models: string;
  clinical_history: string;
  failure_patterns: string;
  white_space: string;
}

export interface FundingCompany {
  name: string;
  role: string;
  trial_count?: number;
  funding_usd_millions?: number;
  note?: string;
  citations: number[];
}

export interface FundingInvestor {
  name: string;
  stage: string;
  backed_companies?: string[];
  amount_usd_millions?: number;
  note?: string;
  citations: number[];
}

export interface FundingData {
  companies: FundingCompany[];
  investors: FundingInvestor[];
  summary?: string;
}

function CitationChips({ ids, sources }: { ids: number[]; sources: ReportSource[] }) {
  return (
    <span className="inline-flex flex-wrap gap-1 ml-1 align-middle">
      {ids.map((n) => {
        const s = sources.find((x) => x.id === n);
        const href = s?.url;
        const inner = (
          <span className="inline-flex items-center justify-center min-w-[20px] h-[18px] px-1 text-[10px] font-mono rounded bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 transition">
            {n}
          </span>
        );
        return href ? (
          <a key={n} href={href} target="_blank" rel="noreferrer" title={s?.title}>{inner}</a>
        ) : (
          <span key={n} title={s?.title}>{inner}</span>
        );
      })}
    </span>
  );
}

function Section({
  title,
  icon: Icon,
  color,
  items,
  sources,
}: {
  title: string;
  icon: typeof CheckCircle2;
  color: string;
  items: { point: string; citations: number[] }[];
  sources: ReportSource[];
}) {
  if (!items?.length) return null;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className={`h-4 w-4 ${color}`} />
          {title}
          <Badge variant="secondary" className="ml-auto">{items.length}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        <ul className="space-y-3">
          {items.map((it, i) => (
            <li key={i} className="text-sm leading-relaxed">
              <span>{it.point}</span>
              <CitationChips ids={it.citations} sources={sources} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

const SOURCE_LABELS: Record<ReportSourceType, { name: string; icon: typeof ExternalLink; color: string }> = {
  proprietary: { name: "Proprietary Database", icon: Lock, color: "text-warning" },
  clinicaltrials: { name: "ClinicalTrials.gov", icon: ExternalLink, color: "text-primary" },
  pubmed: { name: "PubMed", icon: ExternalLink, color: "text-success" },
  openfda: { name: "openFDA (FAERS)", icon: AlertTriangle, color: "text-warning" },
  europepmc: { name: "Europe PMC", icon: ExternalLink, color: "text-success" },
  uniprot: { name: "UniProt", icon: Dna, color: "text-primary" },
  chembl: { name: "ChEMBL", icon: FlaskConical, color: "text-primary" },
  pubchem: { name: "PubChem", icon: FlaskConical, color: "text-primary" },
  geo: { name: "GEO (NCBI)", icon: Microscope, color: "text-primary" },
  gdc: { name: "GDC / TCGA", icon: Dna, color: "text-primary" },
  depmap: { name: "DepMap", icon: Beaker, color: "text-warning" },
  cellosaurus: { name: "Cellosaurus", icon: Beaker, color: "text-primary" },
  impc: { name: "IMPC", icon: Microscope, color: "text-primary" },
  mgi: { name: "MGI", icon: Microscope, color: "text-primary" },
  pride: { name: "PRIDE", icon: Dna, color: "text-primary" },
};
const SOURCE_ORDER: ReportSourceType[] = [
  "proprietary", "clinicaltrials", "pubmed", "openfda",
  "uniprot", "gdc", "depmap", "chembl", "pubchem",
  "geo", "pride", "impc", "mgi", "cellosaurus", "europepmc",
];

function SourceList({ sources }: { sources: ReportSource[] }) {
  return (
    <div className="space-y-5">
      {SOURCE_ORDER.map((k) => {
        const list = sources.filter((s) => s.type === k);
        if (list.length === 0) return null;
        const { name, icon: Icon, color } = SOURCE_LABELS[k];
        return (
          <div key={k}>
            <div className="flex items-center gap-2 mb-2 text-xs uppercase tracking-wider text-muted-foreground">
              <Icon className={`h-3 w-3 ${color}`} /> {name} · {list.length}
            </div>
            <ul className="space-y-2">
              {list.map((s) => (
                <li key={s.id} className="text-sm border rounded-md p-2.5 bg-card">
                  <div className="flex items-start gap-2">
                    <span className="font-mono text-[10px] mt-0.5 px-1.5 py-0.5 rounded bg-primary/10 text-primary">{s.id}</span>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium leading-snug">{s.title}</div>
                      <div className="font-mono text-[11px] text-muted-foreground mt-0.5">{s.identifier}</div>
                      {s.snippet && <div className="text-xs text-muted-foreground mt-1 line-clamp-2">{s.snippet}</div>}
                      {s.url && (
                        <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline mt-1">
                          Open <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function NarrativeWithCitations({ text, sources }: { text: string; sources: ReportSource[] }) {
  // Replace [n] with linked superscripts
  const linked = text.replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, (_m, group: string) => {
    const nums = group.split(",").map((n) => n.trim());
    const links = nums.map((n) => {
      const s = sources.find((x) => x.id === Number(n));
      const href = s?.url;
      if (href) return `[${n}](${href})`;
      return `**[${n}]**`;
    });
    return ` ${links.join(",")}`;
  });
  return (
    <div className="prose-research max-w-none">
      <ReactMarkdown>{linked}</ReactMarkdown>
    </div>
  );
}

function FundingView({ funding, sources }: { funding: FundingData; sources: ReportSource[] }) {
  const companies = funding?.companies ?? [];
  const investors = funding?.investors ?? [];
  const fundedCompanies = companies.filter((c) => typeof c.funding_usd_millions === "number" && c.funding_usd_millions! > 0);
  const totalFunding = fundedCompanies.reduce((s, c) => s + (c.funding_usd_millions ?? 0), 0);
  const maxFunding = Math.max(1, ...fundedCompanies.map((c) => c.funding_usd_millions ?? 0));
  const totalTrials = companies.reduce((s, c) => s + (c.trial_count ?? 0), 0);

  if (companies.length === 0 && investors.length === 0) {
    return (
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground">Funding & player breakdown is being generated…</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {funding.summary && (
        <Card>
          <CardContent className="pt-6 text-sm text-muted-foreground leading-relaxed">{funding.summary}</CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-6">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Companies</div>
            <div className="text-2xl font-bold mt-1">{companies.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Investors</div>
            <div className="text-2xl font-bold mt-1">{investors.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Disclosed funding</div>
            <div className="text-2xl font-bold mt-1">{totalFunding > 0 ? `$${totalFunding.toFixed(0)}M` : "—"}</div>
            <div className="text-[11px] text-muted-foreground mt-0.5">{totalTrials} trials referenced</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4 text-primary" />
            Companies & sponsors
            <Badge variant="secondary" className="ml-auto">{companies.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0 space-y-3">
          {companies.map((c, i) => {
            const pct = c.funding_usd_millions ? (c.funding_usd_millions / maxFunding) * 100 : 0;
            return (
              <div key={i} className="border rounded-md p-3 bg-card">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium leading-snug flex items-center gap-2 flex-wrap">
                      {c.name}
                      <Badge variant="outline" className="text-[10px] font-normal capitalize">{c.role}</Badge>
                      {typeof c.trial_count === "number" && (
                        <span className="text-[11px] text-muted-foreground">{c.trial_count} trial{c.trial_count === 1 ? "" : "s"}</span>
                      )}
                    </div>
                    {c.note && <div className="text-xs text-muted-foreground mt-1">{c.note}</div>}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-mono font-semibold">
                      {c.funding_usd_millions ? `$${c.funding_usd_millions}M` : <span className="text-muted-foreground font-normal">—</span>}
                    </div>
                    <CitationChips ids={c.citations} sources={sources} />
                  </div>
                </div>
                {c.funding_usd_millions ? (
                  <div className="mt-2 h-1.5 rounded-full bg-muted overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-primary to-primary/60" style={{ width: `${pct}%` }} />
                  </div>
                ) : null}
              </div>
            );
          })}
          {companies.length === 0 && <p className="text-sm text-muted-foreground">No companies identified.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Banknote className="h-4 w-4 text-success" />
            Investors & VC groups
            <Badge variant="secondary" className="ml-auto">{investors.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0 space-y-3">
          {investors.map((v, i) => (
            <div key={i} className="border rounded-md p-3 bg-card">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium leading-snug flex items-center gap-2 flex-wrap">
                    {v.name}
                    <Badge variant="outline" className="text-[10px] font-normal">{v.stage}</Badge>
                  </div>
                  {v.backed_companies && v.backed_companies.length > 0 && (
                    <div className="text-xs text-muted-foreground mt-1">
                      <TrendingUp className="inline h-3 w-3 mr-1" />
                      Backs: {v.backed_companies.join(", ")}
                    </div>
                  )}
                  {v.note && <div className="text-xs text-muted-foreground mt-1">{v.note}</div>}
                </div>
                <div className="text-right shrink-0">
                  {typeof v.amount_usd_millions === "number" && (
                    <div className="text-sm font-mono font-semibold">${v.amount_usd_millions}M</div>
                  )}
                  <CitationChips ids={v.citations} sources={sources} />
                </div>
              </div>
            </div>
          ))}
          {investors.length === 0 && <p className="text-sm text-muted-foreground">No investors identified from the available sources.</p>}
        </CardContent>
      </Card>
    </div>
  );
}

function PreclinicalView({ preclinical, sources }: { preclinical: PreclinicalData; sources: ReportSource[] }) {
  const directions = preclinical?.directions ?? [];
  const biology = preclinical?.biology ?? [];
  const models = preclinical?.models ?? [];
  const chemistry = preclinical?.chemistry ?? [];
  const preclinicalSources = sources.filter((s) => isPreclinicalSource(s.type));

  if (directions.length === 0 && biology.length === 0 && models.length === 0 && chemistry.length === 0) {
    return (
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground">Preclinical synthesis is being generated…</p>
        </CardContent>
      </Card>
    );
  }

  const maturityColor: Record<string, string> = {
    "hypothesis": "bg-muted text-muted-foreground",
    "early preclinical": "bg-primary/10 text-primary",
    "advanced preclinical": "bg-success/15 text-success",
    "IND-enabling": "bg-warning/15 text-warning",
  };

  return (
    <div className="space-y-6">
      {preclinical.summary && (
        <Card>
          <CardContent className="pt-6 text-sm text-muted-foreground leading-relaxed">{preclinical.summary}</CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-4">
        <Card><CardContent className="pt-6"><div className="text-xs uppercase tracking-wider text-muted-foreground">Directions</div><div className="text-2xl font-bold mt-1">{directions.length}</div></CardContent></Card>
        <Card><CardContent className="pt-6"><div className="text-xs uppercase tracking-wider text-muted-foreground">Biology insights</div><div className="text-2xl font-bold mt-1">{biology.length}</div></CardContent></Card>
        <Card><CardContent className="pt-6"><div className="text-xs uppercase tracking-wider text-muted-foreground">Models</div><div className="text-2xl font-bold mt-1">{models.length}</div></CardContent></Card>
        <Card><CardContent className="pt-6"><div className="text-xs uppercase tracking-wider text-muted-foreground">Chemistry notes</div><div className="text-2xl font-bold mt-1">{chemistry.length}</div></CardContent></Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-primary" />
            Emerging directions
            <Badge variant="secondary" className="ml-auto">{directions.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0 space-y-3">
          {directions.map((d, i) => (
            <div key={i} className="border rounded-md p-3 bg-card">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="font-medium leading-snug flex-1 min-w-0">{d.title}</div>
                {d.maturity && (
                  <span className={`text-[10px] px-2 py-0.5 rounded-full capitalize ${maturityColor[d.maturity.toLowerCase()] ?? "bg-muted text-muted-foreground"}`}>
                    {d.maturity}
                  </span>
                )}
              </div>
              <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">{d.rationale}</p>
              <div className="mt-2"><CitationChips ids={d.citations} sources={sources} /></div>
            </div>
          ))}
          {directions.length === 0 && <p className="text-sm text-muted-foreground">No emerging directions identified.</p>}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Section title="Target biology" icon={Dna} color="text-primary" items={biology} sources={sources} />
        <Section title="Chemistry & tractability" icon={FlaskConical} color="text-primary" items={chemistry} sources={sources} />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Microscope className="h-4 w-4 text-primary" />
            Recommended preclinical models
            <Badge variant="secondary" className="ml-auto">{models.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0 space-y-2">
          {models.map((m, i) => (
            <div key={i} className="border rounded-md p-3 bg-card">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <div className="font-medium leading-snug flex items-center gap-2 flex-wrap">
                    {m.name}
                    <Badge variant="outline" className="text-[10px] font-normal capitalize">{m.kind}</Badge>
                  </div>
                  {m.note && <div className="text-xs text-muted-foreground mt-1">{m.note}</div>}
                </div>
                <CitationChips ids={m.citations} sources={sources} />
              </div>
            </div>
          ))}
          {models.length === 0 && <p className="text-sm text-muted-foreground">No specific models recommended yet.</p>}
        </CardContent>
      </Card>

      {preclinicalSources.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3">Preclinical sources</h3>
          <SourceList sources={preclinicalSources} />
        </div>
      )}
    </div>
  );
}

function SynopsisView({
  synopsis,
  sources,
  target,
}: {
  synopsis: SynopsisData;
  sources: ReportSource[];
  target: string;
}) {
  const sections: { key: keyof SynopsisData; title: string; icon: typeof Activity; color: string }[] = [
    { key: "target_biology", title: "Target Biology Summary", icon: Dna, color: "text-primary" },
    { key: "preclinical_landscape", title: "Preclinical Landscape", icon: FlaskConical, color: "text-primary" },
    { key: "animal_models", title: "Animal Model Outcomes", icon: Mouse, color: "text-primary" },
    { key: "clinical_history", title: "Clinical Trial History", icon: Stethoscope, color: "text-success" },
    { key: "failure_patterns", title: "Failure Pattern Analysis", icon: AlertOctagon, color: "text-destructive" },
    { key: "white_space", title: "White Space Map", icon: Compass, color: "text-warning" },
  ];

  const hasContent = sections.some((s) => (synopsis?.[s.key] ?? "").trim().length > 0);

  if (!hasContent) {
    return (
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground">Executive synopsis is being generated…</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4 print:space-y-3" id="synopsis-printable">
      <div className="flex items-center justify-between gap-4 print:hidden">
        <div className="text-sm text-muted-foreground">
          A six-section executive overview that introduces every later tab. Use the print button to export as PDF.
        </div>
        <Button onClick={() => window.print()} size="sm" variant="outline" className="gap-2">
          <Printer className="h-4 w-4" /> Print / Save PDF
        </Button>
      </div>

      <div className="hidden print:block mb-4">
        <h1 className="text-2xl font-bold">ScientificMinds — Executive Synopsis</h1>
        <p className="text-sm text-muted-foreground">Target: <span className="font-mono">{target}</span></p>
      </div>

      {sections.map(({ key, title, icon: Icon, color }) => {
        const text = (synopsis?.[key] ?? "").trim();
        return (
          <Card key={key} className="print:break-inside-avoid print:shadow-none print:border">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Icon className={`h-4 w-4 ${color}`} />
                {title}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              {text ? (
                <div className="prose-research max-w-none text-sm leading-relaxed">
                  <NarrativeWithCitations text={text} sources={sources} />
                </div>
              ) : (
                <p className="text-sm text-muted-foreground italic">Not enough signal in the available sources to populate this section.</p>
              )}
            </CardContent>
          </Card>
        );
      })}

      <Card className="print:break-inside-avoid print:shadow-none print:border">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Sources referenced</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <ol className="text-xs space-y-1 columns-1 md:columns-2 print:columns-2">
            {sources.map((s) => (
              <li key={s.id} className="break-inside-avoid">
                <span className="font-mono text-primary">[{s.id}]</span> {s.title} <span className="text-muted-foreground">— {s.identifier}</span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}

// ---------- Visuals ----------

const PHASE_BUCKETS = ["Early Phase 1", "Phase 1", "Phase 1/2", "Phase 2", "Phase 2/3", "Phase 3", "Phase 4", "Other"];
const ACTIVE_RAW = new Set([
  "RECRUITING", "ACTIVE_NOT_RECRUITING", "NOT_YET_RECRUITING", "ENROLLING_BY_INVITATION", "ACTIVE",
  "Recruiting", "Active, not recruiting", "Not yet recruiting", "Enrolling by invitation", "Active",
]);

function prettyStatus(raw: string): string {
  if (!raw) return "Unknown";
  return raw.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}
function prettyPhase(raw: string): string {
  if (!raw) return "Other";
  const r = raw.toUpperCase().replace(/_/g, " ").trim();
  if (r.includes("EARLY") && r.includes("1")) return "Early Phase 1";
  if (r.includes("4")) return "Phase 4";
  if (r.includes("2") && r.includes("3")) return "Phase 2/3";
  if (r.includes("1") && r.includes("2")) return "Phase 1/2";
  if (r.includes("3")) return "Phase 3";
  if (r.includes("2")) return "Phase 2";
  if (r.includes("1")) return "Phase 1";
  return "Other";
}

interface ParsedTrial { id: string; phase: string; status: string; active: boolean; }

function parseTrialsFromSources(sources: ReportSource[]): ParsedTrial[] {
  return sources
    .filter((s) => s.type === "clinicaltrials" && s.snippet)
    .map((s) => {
      const parts = s.snippet!.split("·").map((p) => p.trim());
      const rawPhase = parts[0] ?? "";
      const rawStatus = parts[1] ?? "";
      return {
        id: s.identifier,
        phase: prettyPhase(rawPhase),
        status: prettyStatus(rawStatus),
        active: ACTIVE_RAW.has(rawStatus),
      };
    });
}

const FALLBACK_COLORS = [
  "hsl(220 70% 50%)", "hsl(160 60% 45%)", "hsl(30 80% 55%)", "hsl(280 65% 60%)",
  "hsl(340 75% 55%)", "hsl(190 70% 50%)", "hsl(50 85% 55%)", "hsl(0 0% 50%)",
];

function VisualsView({ sources }: { sources: ReportSource[] }) {
  const trials = parseTrialsFromSources(sources);

  if (trials.length === 0) {
    return (
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground">No clinical trials available to visualize yet.</p>
        </CardContent>
      </Card>
    );
  }

  const activeTrials = trials.filter((t) => t.active);
  const phaseCounts = PHASE_BUCKETS.map((p) => ({
    phase: p,
    total: trials.filter((t) => t.phase === p).length,
    active: trials.filter((t) => t.phase === p && t.active).length,
  })).filter((d) => d.total > 0);

  const statusMap = new Map<string, number>();
  trials.forEach((t) => statusMap.set(t.status, (statusMap.get(t.status) ?? 0) + 1));
  const statusData = Array.from(statusMap.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

  const tooltipStyle = {
    background: "hsl(var(--background))",
    border: "1px solid hsl(var(--border))",
    borderRadius: 8,
    fontSize: 12,
  } as const;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-4">
        <Card><CardContent className="pt-6"><div className="text-xs uppercase tracking-wider text-muted-foreground">Total trials</div><div className="text-2xl font-bold mt-1">{trials.length}</div></CardContent></Card>
        <Card><CardContent className="pt-6"><div className="text-xs uppercase tracking-wider text-muted-foreground">Active trials</div><div className="text-2xl font-bold mt-1 text-success">{activeTrials.length}</div></CardContent></Card>
        <Card><CardContent className="pt-6"><div className="text-xs uppercase tracking-wider text-muted-foreground">Distinct phases</div><div className="text-2xl font-bold mt-1">{phaseCounts.length}</div></CardContent></Card>
        <Card><CardContent className="pt-6"><div className="text-xs uppercase tracking-wider text-muted-foreground">Distinct statuses</div><div className="text-2xl font-bold mt-1">{statusData.length}</div></CardContent></Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <BarChart3 className="h-4 w-4 text-primary" />
            Trials by phase (active vs. all)
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={phaseCounts} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="phase" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                <RTooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="total" name="All trials" fill="hsl(220 70% 75%)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="active" name="Active" fill="hsl(220 70% 45%)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-success" />
              Status breakdown
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90} paddingAngle={2}>
                    {statusData.map((entry, i) => (
                      <Cell key={entry.name} fill={FALLBACK_COLORS[i % FALLBACK_COLORS.length]} />
                    ))}
                  </Pie>
                  <RTooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Active share by phase</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <ul className="space-y-2 text-sm">
              {phaseCounts.map((p) => {
                const pct = (p.active / Math.max(1, p.total)) * 100;
                return (
                  <li key={p.phase} className="border rounded-md p-2.5 bg-card">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{p.phase}</span>
                      <span className="font-mono text-xs text-muted-foreground">{p.active}/{p.total} active</span>
                    </div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-muted overflow-hidden">
                      <div className="h-full bg-success" style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function ReportView({
  report,
  sources,
  narrative,
  funding,
  preclinical,
  synopsis,
  target,
  queryId,
}: {
  report: ReportData;
  sources: ReportSource[];
  narrative: string;
  funding?: FundingData | null;
  preclinical?: PreclinicalData | null;
  synopsis?: SynopsisData | null;
  target: string;
  queryId?: string | null;
}) {
  return (
    <Tabs defaultValue="synopsis" className="w-full">
      <TabsList className="flex-wrap h-auto print:hidden">
        <TabsTrigger value="synopsis">Synopsis</TabsTrigger>
        <TabsTrigger value="visuals">Visuals</TabsTrigger>
        <TabsTrigger value="clinical">Clinical</TabsTrigger>
        <TabsTrigger value="preclinical">Preclinical</TabsTrigger>
        <TabsTrigger value="funding">Funding & Players</TabsTrigger>
        <TabsTrigger value="assistant" className="gap-1.5"><MessageCircle className="h-3.5 w-3.5" />Assistant</TabsTrigger>
      </TabsList>

      <TabsContent value="visuals" className="mt-4">
        <VisualsView sources={sources} />
      </TabsContent>

      <TabsContent value="synopsis" className="mt-4">
        <SynopsisView
          synopsis={synopsis ?? { target_biology: "", preclinical_landscape: "", animal_models: "", clinical_history: "", failure_patterns: "", white_space: "" }}
          sources={sources}
          target={target}
        />
      </TabsContent>

      <TabsContent value="clinical" className="mt-4">
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-6">
            <Card>
              <CardContent className="pt-6">
                {narrative ? (
                  <NarrativeWithCitations text={narrative} sources={sources} />
                ) : (
                  <p className="text-sm text-muted-foreground">Clinical briefing is being generated…</p>
                )}
              </CardContent>
            </Card>

            <div className="grid gap-4 md:grid-cols-2">
              <Section title="Successes" icon={CheckCircle2} color="text-success" items={report.successes} sources={sources} />
              <Section title="Failures" icon={XCircle} color="text-destructive" items={report.failures} sources={sources} />
              <Section title="Reasoning" icon={Lightbulb} color="text-primary" items={report.reasoning} sources={sources} />
              <Section title="Pitfalls" icon={AlertTriangle} color="text-warning" items={report.pitfalls} sources={sources} />
            </div>
          </div>
          <div className="lg:sticky lg:top-4 lg:self-start lg:max-h-[calc(100vh-2rem)] lg:overflow-auto">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3">Sources</h3>
            <SourceList sources={sources} />
          </div>
        </div>
      </TabsContent>

      <TabsContent value="preclinical" className="mt-4">
        <PreclinicalView preclinical={preclinical ?? { directions: [], biology: [], models: [], chemistry: [], summary: "" }} sources={sources} />
      </TabsContent>

      <TabsContent value="funding" className="mt-4">
        <FundingView funding={funding ?? { companies: [], investors: [], summary: "" }} sources={sources} />
      </TabsContent>

      <TabsContent value="assistant" className="mt-4">
        <ChatView queryId={queryId ?? null} target={target} />
      </TabsContent>
    </Tabs>
  );
}
