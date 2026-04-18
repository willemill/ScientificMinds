import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, Check, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/context/auth";
import { formatDistanceToNow } from "@/lib/format-time";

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

export function NotificationBell() {
  const { user } = useAuth();
  const [items, setItems] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);

  const load = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("notifications")
      .select("id, target, source, title, summary, query_id, read_at, created_at")
      .order("created_at", { ascending: false })
      .limit(20);
    if (data) setItems(data as Notification[]);
  };

  useEffect(() => {
    if (!user) return;
    load();
    const channel = supabase
      .channel("notifications-bell")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` },
        () => load(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const unread = items.filter((i) => !i.read_at).length;

  const markRead = async (id: string) => {
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, read_at: new Date().toISOString() } : i)));
  };

  const markAllRead = async () => {
    if (!user) return;
    const now = new Date().toISOString();
    await supabase.from("notifications").update({ read_at: now }).is("read_at", null).eq("user_id", user.id);
    setItems((prev) => prev.map((i) => (i.read_at ? i : { ...i, read_at: now })));
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="w-full justify-start gap-2 relative">
          <Bell className="h-4 w-4" />
          <span>Notifications</span>
          {unread > 0 && (
            <Badge variant="default" className="ml-auto h-5 px-1.5 text-[10px]">
              {unread}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent side="right" align="start" className="w-96 p-0">
        <div className="flex items-center justify-between px-3 py-2 border-b">
          <div className="text-sm font-semibold">Updates</div>
          <div className="flex items-center gap-1">
            {unread > 0 && (
              <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={markAllRead}>
                <Check className="h-3 w-3" /> Mark all read
              </Button>
            )}
            <Button asChild variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => setOpen(false)}>
              <Link to="/notifications">
                All <ExternalLink className="h-3 w-3" />
              </Link>
            </Button>
          </div>
        </div>
        <ScrollArea className="max-h-96">
          {items.length === 0 ? (
            <p className="px-3 py-6 text-xs text-muted-foreground text-center">
              No updates yet. Watch a target to get notified about new trials, papers, and signals.
            </p>
          ) : (
            <div className="divide-y">
              {items.map((n) => {
                const inner = (
                  <div className={`px-3 py-2.5 hover:bg-accent/40 transition-colors ${!n.read_at ? "bg-accent/20" : ""}`}>
                    <div className="flex items-start gap-2">
                      {!n.read_at && <div className="h-2 w-2 rounded-full bg-primary mt-1.5 shrink-0" />}
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate">{n.title}</div>
                        {n.summary && (
                          <div className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{n.summary}</div>
                        )}
                        <div className="text-[10px] text-muted-foreground mt-1 uppercase tracking-wider">
                          {n.target} · {n.source} · {formatDistanceToNow(n.created_at)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
                return n.query_id ? (
                  <Link
                    key={n.id}
                    to="/report/$id"
                    params={{ id: n.query_id }}
                    onClick={() => {
                      setOpen(false);
                      if (!n.read_at) markRead(n.id);
                    }}
                    className="block"
                  >
                    {inner}
                  </Link>
                ) : (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => !n.read_at && markRead(n.id)}
                    className="block w-full text-left"
                  >
                    {inner}
                  </button>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
