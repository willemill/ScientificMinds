import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAuth } from "@/context/auth";
import { supabase } from "@/integrations/supabase/client";
import { AppSidebar } from "@/components/AppSidebar";
import { ReportView, type ReportData, type ReportSource, type FundingData, type PreclinicalData, type SynopsisData } from "@/components/ReportView";
import { WatchToggle } from "@/components/WatchToggle";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export const Route = createFileRoute("/report/$id")({
  component: ReportPage,
});

function ReportPage() {
  const { id } = Route.useParams();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<{
    target: string;
    report: ReportData;
    sources: ReportSource[];
    narrative: string;
    funding: FundingData | null;
    preclinical: PreclinicalData | null;
    synopsis: SynopsisData | null;
  } | null>(null);

  useEffect(() => {
    if (!authLoading && !user) navigate({ to: "/login" });
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      setLoading(true);
      const { data: row, error } = await supabase
        .from("queries")
        .select("target, report, sources, narrative, funding, preclinical, synopsis")
        .eq("id", id)
        .single();
      if (error || !row) {
        toast.error("Report not found");
        navigate({ to: "/" });
        return;
      }
      setData({
        target: row.target,
        report: (row.report as unknown as ReportData) ?? { successes: [], failures: [], reasoning: [], pitfalls: [] },
        sources: (row.sources as unknown as ReportSource[]) ?? [],
        narrative: row.narrative ?? "",
        funding: (row.funding as unknown as FundingData) ?? null,
        preclinical: (row.preclinical as unknown as PreclinicalData) ?? null,
        synopsis: (row.synopsis as unknown as SynopsisData) ?? null,
      });
      setLoading(false);
    })();
  }, [id, user, navigate]);

  const remove = async () => {
    if (!confirm("Delete this report?")) return;
    const { error } = await supabase.from("queries").delete().eq("id", id);
    if (error) {
      toast.error("Failed to delete");
      return;
    }
    toast.success("Deleted");
    navigate({ to: "/" });
  };

  if (authLoading || loading) {
    return <div className="min-h-screen grid place-items-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  }
  if (!user || !data) return null;

  return (
    <div className="flex min-h-screen bg-background">
      <AppSidebar activeId={id} />
      <main className="flex-1 min-w-0">
        <div className="max-w-5xl mx-auto px-6 py-10">
          <div className="flex items-center justify-between mb-6">
            <div>
              <div className="text-xs uppercase tracking-wider text-muted-foreground">Saved report</div>
              <h1 className="text-3xl font-bold tracking-tight mt-1">{data.target}</h1>
              <p className="text-xs text-muted-foreground mt-1">{data.sources.length} sources</p>
            </div>
            <div className="flex items-center gap-2">
              <WatchToggle target={data.target} queryId={id} />
              <Button variant="outline" size="sm" onClick={remove} className="gap-2">
                <Trash2 className="h-4 w-4" /> Delete
              </Button>
            </div>
          </div>
          <ReportView report={data.report} sources={data.sources} narrative={data.narrative} funding={data.funding} preclinical={data.preclinical} synopsis={data.synopsis} target={data.target} queryId={id} />
        </div>
      </main>
    </div>
  );
}
