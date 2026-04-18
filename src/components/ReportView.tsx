import ReactMarkdown from "react-markdown";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { ExternalLink, CheckCircle2, XCircle, Lightbulb, AlertTriangle, Lock, Building2, Banknote, TrendingUp } from "lucide-react";

export interface ReportSource {
  id: number;
  type: "clinicaltrials" | "pubmed" | "proprietary";
  title: string;
  url?: string;
  identifier: string;
  snippet?: string;
}

export interface ReportData {
  successes: { point: string; citations: number[] }[];
  failures: { point: string; citations: number[] }[];
  reasoning: { point: string; citations: number[] }[];
  pitfalls: { point: string; citations: number[] }[];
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

function SourceList({ sources }: { sources: ReportSource[] }) {
  const grouped = {
    proprietary: sources.filter((s) => s.type === "proprietary"),
    clinicaltrials: sources.filter((s) => s.type === "clinicaltrials"),
    pubmed: sources.filter((s) => s.type === "pubmed"),
  };
  const labels = {
    proprietary: { name: "Proprietary Database", icon: Lock, color: "text-warning" },
    clinicaltrials: { name: "ClinicalTrials.gov", icon: ExternalLink, color: "text-primary" },
    pubmed: { name: "PubMed", icon: ExternalLink, color: "text-success" },
  };
  return (
    <div className="space-y-5">
      {(Object.keys(grouped) as Array<keyof typeof grouped>).map((k) => {
        const list = grouped[k];
        if (list.length === 0) return null;
        const { name, icon: Icon, color } = labels[k];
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

export function ReportView({
  report,
  sources,
  narrative,
}: {
  report: ReportData;
  sources: ReportSource[];
  narrative: string;
}) {
  return (
    <Tabs defaultValue="structured" className="w-full">
      <TabsList>
        <TabsTrigger value="structured">Structured</TabsTrigger>
        <TabsTrigger value="narrative">Narrative</TabsTrigger>
      </TabsList>

      <TabsContent value="structured" className="mt-4">
        <div className="grid gap-4 md:grid-cols-2">
          <Section title="Successes" icon={CheckCircle2} color="text-success" items={report.successes} sources={sources} />
          <Section title="Failures" icon={XCircle} color="text-destructive" items={report.failures} sources={sources} />
          <Section title="Reasoning" icon={Lightbulb} color="text-primary" items={report.reasoning} sources={sources} />
          <Section title="Pitfalls" icon={AlertTriangle} color="text-warning" items={report.pitfalls} sources={sources} />
        </div>
        <div className="mt-6">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3">Sources</h3>
          <SourceList sources={sources} />
        </div>
      </TabsContent>

      <TabsContent value="narrative" className="mt-4">
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <Card>
            <CardContent className="pt-6">
              {narrative ? (
                <NarrativeWithCitations text={narrative} sources={sources} />
              ) : (
                <p className="text-sm text-muted-foreground">Narrative is being generated…</p>
              )}
            </CardContent>
          </Card>
          <div className="lg:sticky lg:top-4 lg:self-start lg:max-h-[calc(100vh-2rem)] lg:overflow-auto">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3">Sources</h3>
            <SourceList sources={sources} />
          </div>
        </div>
      </TabsContent>
    </Tabs>
  );
}
