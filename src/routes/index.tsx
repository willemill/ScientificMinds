import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useRef, type FormEvent } from "react";
import { useAuth } from "@/context/auth";
import { supabase } from "@/integrations/supabase/client";
import { AppSidebar } from "@/components/AppSidebar";
import { ReportView, type ReportData, type ReportSource, type FundingData, type PreclinicalData, type SynopsisData } from "@/components/ReportView";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { FlaskConical, Loader2, CheckCircle2, Search, Sparkles } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/")({
  component: HomePage,
});

interface AgentStep {
  id: string;
  status: "running" | "done";
  label: string;
}

function HomePage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [target, setTarget] = useState("");
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [report, setReport] = useState<ReportData | null>(null);
  const [sources, setSources] = useState<ReportSource[]>([]);
  const [narrative, setNarrative] = useState("");
  const [funding, setFunding] = useState<FundingData | null>(null);
  const [preclinical, setPreclinical] = useState<PreclinicalData | null>(null);
  const [synopsis, setSynopsis] = useState<SynopsisData | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/login" });
  }, [user, loading, navigate]);

  const reset = () => {
    setSteps([]);
    setReport(null);
    setSources([]);
    setNarrative("");
    setFunding(null);
    setPreclinical(null);
    setSynopsis(null);
    setSavedId(null);
  };

  const runAgent = async (e: FormEvent) => {
    e.preventDefault();
    const t = target.trim();
    if (!t) return;
    reset();
    setRunning(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) throw new Error("Not authenticated");

      const resp = await fetch("/api/agent", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ target: t, query: t }),
        signal: controller.signal,
      });

      if (!resp.ok || !resp.body) {
        toast.error("Agent failed to start");
        setRunning(false);
        return;
      }

      const reader = resp.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let streamDone = false;

      while (!streamDone) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) !== -1) {
          let line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (!line.startsWith("data: ")) continue;
          const json = line.slice(6).trim();
          if (!json) continue;
          try {
            const evt = JSON.parse(json);
            handleEvent(evt);
            if (evt.type === "done" || evt.type === "error") streamDone = true;
          } catch {
            buf = line + "\n" + buf;
            break;
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        console.error(err);
        toast.error("Agent error");
      }
    } finally {
      setRunning(false);
    }
  };

  const handleEvent = (evt: any) => {
    if (evt.type === "step") {
      setSteps((prev) => {
        const idx = prev.findIndex((s) => s.id === evt.id);
        if (idx === -1) return [...prev, { id: evt.id, status: evt.status, label: evt.label }];
        const next = [...prev];
        next[idx] = { id: evt.id, status: evt.status, label: evt.label };
        return next;
      });
    } else if (evt.type === "report") {
      setReport(evt.report);
      setSources(evt.sources);
    } else if (evt.type === "narrative_delta") {
      setNarrative((n) => n + evt.delta);
    } else if (evt.type === "funding") {
      setFunding(evt.funding);
    } else if (evt.type === "preclinical") {
      setPreclinical(evt.preclinical);
    } else if (evt.type === "synopsis") {
      setSynopsis(evt.synopsis);
    } else if (evt.type === "saved") {
      setSavedId(evt.id);
    } else if (evt.type === "error") {
      toast.error(evt.message);
    }
  };

  const examples = ["KRAS G12C", "BTK", "PD-L1", "EGFR", "HER2", "BRAF"];

  if (loading) {
    return <div className="min-h-screen grid place-items-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  }
  if (!user) return null;

  return (
    <div className="flex min-h-screen bg-background">
      <AppSidebar onNew={reset} />
      <main className="flex-1 min-w-0">
        <div className="max-w-5xl mx-auto px-6 py-10">
          {!report && !running && (
            <div className="text-center mb-10">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-medium mb-4">
                <Sparkles className="h-3 w-3" /> Agentic clinical trial intelligence
              </div>
              <h1 className="text-4xl font-bold tracking-tight">What target are you researching?</h1>
              <p className="mt-3 text-muted-foreground">
                Synthesize clinical and preclinical signal across ClinicalTrials.gov, PubMed, openFDA, UniProt, ChEMBL, GEO, GDC/TCGA, DepMap, IMPC and more.
              </p>
            </div>
          )}

          <form onSubmit={runAgent} className="relative">
            <div className="relative">
              <FlaskConical className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
              <Input
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="Enter a drug target (e.g., KRAS G12C, BTK, PD-L1)"
                className="h-14 pl-12 pr-32 text-base shadow-sm"
                disabled={running}
              />
              <Button
                type="submit"
                disabled={running || !target.trim()}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-10"
              >
                {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Search className="h-4 w-4 mr-1.5" /> Run agent</>}
              </Button>
            </div>
          </form>

          {!report && !running && (
            <div className="mt-4 flex flex-wrap gap-2 justify-center">
              {examples.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setTarget(ex)}
                  className="px-3 py-1 text-xs rounded-full border bg-card hover:bg-accent transition font-mono"
                >
                  {ex}
                </button>
              ))}
            </div>
          )}

          {(running || steps.length > 0) && (
            <Card className="mt-6">
              <CardContent className="py-4">
                <div className="text-xs uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                  <Sparkles className="h-3 w-3" /> Agent activity
                </div>
                <ul className="space-y-2">
                  {steps.map((s) => (
                    <li key={s.id} className="flex items-center gap-2 text-sm">
                      {s.status === "done" ? (
                        <CheckCircle2 className="h-4 w-4 text-success shrink-0" />
                      ) : (
                        <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
                      )}
                      <span className={s.status === "done" ? "text-foreground" : "text-muted-foreground"}>{s.label}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {report && sources.length > 0 && (
            <div className="mt-8">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-2xl font-bold">{target}</h2>
                  <p className="text-xs text-muted-foreground">{sources.length} sources analyzed</p>
                </div>
                {savedId && (
                  <Button variant="outline" size="sm" onClick={() => navigate({ to: "/report/$id", params: { id: savedId } })}>
                    Open saved report
                  </Button>
                )}
              </div>
              <ReportView report={report} sources={sources} narrative={narrative} funding={funding} preclinical={preclinical} synopsis={synopsis} target={target} queryId={savedId} />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
