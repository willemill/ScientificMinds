import { useEffect, useState } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/context/auth";
import { toast } from "sonner";

export function WatchToggle({ target, queryId }: { target: string; queryId?: string | null }) {
  const { user } = useAuth();
  const [watching, setWatching] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    (async () => {
      setLoading(true);
      const { data } = await supabase
        .from("watched_targets")
        .select("id")
        .eq("user_id", user.id)
        .eq("target", target)
        .maybeSingle();
      setWatching(Boolean(data));
      setLoading(false);
    })();
  }, [user, target]);

  const toggle = async () => {
    if (!user || busy) return;
    setBusy(true);
    if (watching) {
      const { error } = await supabase
        .from("watched_targets")
        .delete()
        .eq("user_id", user.id)
        .eq("target", target);
      if (error) toast.error("Failed to unwatch");
      else {
        setWatching(false);
        toast.success(`Stopped watching ${target}`);
      }
    } else {
      const { error } = await supabase
        .from("watched_targets")
        .insert({ user_id: user.id, target, query_id: queryId ?? null });
      if (error) toast.error("Failed to watch");
      else {
        setWatching(true);
        toast.success(`Watching ${target} for updates`);
      }
    }
    setBusy(false);
  };

  if (loading) {
    return (
      <Button variant="outline" size="sm" disabled className="gap-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Watch
      </Button>
    );
  }

  return (
    <Button
      variant={watching ? "default" : "outline"}
      size="sm"
      onClick={toggle}
      disabled={busy}
      className="gap-2"
    >
      {watching ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
      {watching ? "Watching" : "Watch"}
    </Button>
  );
}
