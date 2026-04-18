import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAuth } from "@/context/auth";
import { supabase } from "@/integrations/supabase/client";
import { AppSidebar } from "@/components/AppSidebar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Bell, Check, Loader2, Trash2 } from "lucide-react";
import { formatDistanceToNow } from "@/lib/format-time";
import { toast } from "sonner";

export const Route = createFileRoute("/notifications")({
  component: NotificationsPage,
});

interface Notification {
  id: string;
  target: string;
  source: string;
  title: string;
  summary: string | null;
  query_id: string | null;
  read_at: string | null;
  created_at: string;
}

function NotificationsPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("all");

  useEffect(() => {
    if (!authLoading && !user) navigate({ to: "/login" });
  }, [user, authLoading, navigate]);

  const load = async () => {
    setLoading(true);
    const { data } = await supabase
      .from("notifications")
      .select("id, target, source, title, summary, query_id, read_at, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (data) setItems(data as Notification[]);
    setLoading(false);
  };

  useEffect(() => {
    if (user) load();
  }, [user]);

  const targets = Array.from(new Set(items.map((i) => i.target)));
  const filtered = filter === "all" ? items : items.filter((i) => i.target === filter);

  const markRead = async (id: string) => {
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
    setItems((p) => p.map((i) => (i.id === id ? { ...i, read_at: new Date().toISOString() } : i)));
  };

  const markAllRead = async () => {
    if (!user) return;
    const now = new Date().toISOString();
    await supabase.from("notifications").update({ read_at: now }).is("read_at", null).eq("user_id", user.id);
    setItems((p) => p.map((i) => (i.read_at ? i : { ...i, read_at: now })));
    toast.success("All marked as read");
  };

  const remove = async (id: string) => {
    await supabase.from("notifications").delete().eq("id", id);
    setItems((p) => p.filter((i) => i.id !== id));
  };

  if (authLoading || !user) {
    return <div className="min-h-screen grid place-items-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  }

  const unread = items.filter((i) => !i.read_at).length;

  return (
    <div className="flex min-h-screen bg-background">
      <AppSidebar />
      <main className="flex-1 min-w-0">
        <div className="max-w-4xl mx-auto px-6 py-10">
          <div className="flex items-center justify-between mb-6">
            <div>
              <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
                <Bell className="h-3 w-3" /> Live monitoring
              </div>
              <h1 className="text-3xl font-bold tracking-tight mt-1">Notifications</h1>
              <p className="text-xs text-muted-foreground mt-1">
                {unread} unread · {items.length} total
              </p>
            </div>
            {unread > 0 && (
              <Button variant="outline" size="sm" onClick={markAllRead} className="gap-2">
                <Check className="h-4 w-4" /> Mark all read
              </Button>
            )}
          </div>

          {targets.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-4">
              <Button
                variant={filter === "all" ? "default" : "outline"}
                size="sm"
                onClick={() => setFilter("all")}
              >
                All
              </Button>
              {targets.map((t) => (
                <Button
                  key={t}
                  variant={filter === t ? "default" : "outline"}
                  size="sm"
                  onClick={() => setFilter(t)}
                >
                  {t}
                </Button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="grid place-items-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : filtered.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <Bell className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
                <p className="text-sm text-muted-foreground">
                  No updates yet. Watch a target on its report page to get notified.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2">
              {filtered.map((n) => (
                <Card key={n.id} className={!n.read_at ? "border-primary/40" : ""}>
                  <CardContent className="py-3 px-4">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {!n.read_at && <div className="h-2 w-2 rounded-full bg-primary" />}
                          <div className="text-sm font-medium">{n.title}</div>
                          <Badge variant="secondary" className="text-[10px]">{n.source}</Badge>
                          <Badge variant="outline" className="text-[10px]">{n.target}</Badge>
                        </div>
                        {n.summary && <p className="text-xs text-muted-foreground mt-1.5">{n.summary}</p>}
                        <div className="text-[10px] text-muted-foreground mt-1.5">
                          {formatDistanceToNow(n.created_at)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {n.query_id && (
                          <Button asChild variant="ghost" size="sm" onClick={() => !n.read_at && markRead(n.id)}>
                            <Link to="/report/$id" params={{ id: n.query_id }}>Open</Link>
                          </Button>
                        )}
                        {!n.read_at && (
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => markRead(n.id)}>
                            <Check className="h-4 w-4" />
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => remove(n.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
