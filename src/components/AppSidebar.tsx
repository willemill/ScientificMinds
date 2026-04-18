import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/context/auth";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Plus, LogOut, History, Users, Lock } from "lucide-react";
import { Logo } from "@/components/Logo";
import { NotificationBell } from "@/components/NotificationBell";
import { formatDistanceToNow } from "@/lib/format-time";

const FORUM_URL = "https://discord.gg/scientificminds";

interface QueryRow {
  id: string;
  target: string;
  created_at: string;
}

export function AppSidebar({ activeId, onNew }: { activeId?: string; onNew?: () => void }) {
  const { user, signOut } = useAuth();
  const [queries, setQueries] = useState<QueryRow[]>([]);
  const [isSubscriber, setIsSubscriber] = useState(false);
  const location = useLocation();

  const load = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("queries")
      .select("id, target, created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (data) setQueries(data as QueryRow[]);
  };

  useEffect(() => {
    load();
  }, [user, location.pathname, activeId]);

  useEffect(() => {
    if (!user) {
      setIsSubscriber(false);
      return;
    }
    supabase
      .rpc("has_role", { _user_id: user.id, _role: "subscriber" })
      .then(({ data }) => setIsSubscriber(Boolean(data)));
  }, [user]);

  return (
    <aside className="w-64 shrink-0 border-r bg-sidebar text-sidebar-foreground flex flex-col h-screen sticky top-0">
      <div className="p-4 border-b">
        <Link to="/" className="flex items-center gap-2 group">
          <div className="h-8 w-8 grid place-items-center rounded-lg bg-primary text-primary-foreground">
            <Logo size={18} />
          </div>
          <div>
            <div className="font-semibold text-sm tracking-tight">ScientificMinds</div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Trial Intelligence</div>
          </div>
        </Link>
      </div>

      <div className="p-3 space-y-2">
        <Button asChild className="w-full justify-start gap-2" onClick={onNew}>
          <Link to="/">
            <Plus className="h-4 w-4" /> New query
          </Link>
        </Button>

        <NotificationBell />

        {isSubscriber ? (
          <Button
            asChild
            variant="outline"
            className="w-full justify-start gap-2"
          >
            <a href={FORUM_URL} target="_blank" rel="noopener noreferrer">
              <Users className="h-4 w-4" /> Community Forum
            </a>
          </Button>
        ) : (
          <TooltipProvider delayDuration={150}>
            <Tooltip>
              <TooltipTrigger asChild>
                <div
                  role="button"
                  aria-disabled="true"
                  className="w-full flex items-center gap-2 px-3 h-9 rounded-md border border-dashed text-xs text-muted-foreground cursor-not-allowed select-none"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span className="truncate">Community Forum</span>
                  <span className="ml-auto text-[10px] uppercase tracking-wider">Subs</span>
                </div>
              </TooltipTrigger>
              <TooltipContent>
                Subscribers only — upgrade to access the community forum.
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </div>

      <div className="px-3 pb-2 flex items-center gap-1.5 text-xs text-muted-foreground uppercase tracking-wider">
        <History className="h-3 w-3" /> History
      </div>
      <ScrollArea className="flex-1 px-2">
        <div className="space-y-0.5 pb-3">
          {queries.length === 0 && (
            <p className="px-2 py-3 text-xs text-muted-foreground">No queries yet. Run your first one.</p>
          )}
          {queries.map((q) => (
            <Link
              key={q.id}
              to="/report/$id"
              params={{ id: q.id }}
              className={`block px-2 py-2 rounded-md text-sm transition-colors hover:bg-sidebar-accent ${
                activeId === q.id ? "bg-sidebar-accent font-medium" : ""
              }`}
            >
              <div className="truncate">{q.target}</div>
              <div className="text-[10px] text-muted-foreground">{formatDistanceToNow(q.created_at)}</div>
            </Link>
          ))}
        </div>
      </ScrollArea>

      <div className="border-t p-3">
        <div className="text-xs text-muted-foreground truncate mb-2">{user?.email}</div>
        <Button variant="ghost" size="sm" className="w-full justify-start gap-2" onClick={signOut}>
          <LogOut className="h-4 w-4" /> Sign out
        </Button>
      </div>
    </aside>
  );
}
