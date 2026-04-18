import { useEffect, useRef, useState, type FormEvent } from "react";
import ReactMarkdown from "react-markdown";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Bot, User, Loader2, Send, Sparkles, MessageCircle } from "lucide-react";
import { toast } from "sonner";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const STARTERS = [
  "What's the most promising preclinical direction to pursue?",
  "Outline a Phase 1 trial design — population, dosing, endpoints, biomarkers.",
  "What are the dominant failure patterns and how would we mitigate them?",
  "Where is the white space — indications or modalities not yet explored?",
];

export function ChatView({ queryId, target }: { queryId: string | null; target: string }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!queryId) return;
    let cancelled = false;
    (async () => {
      setLoadingHistory(true);
      const { data, error } = await supabase
        .from("chat_messages")
        .select("role, content")
        .eq("query_id", queryId)
        .order("created_at", { ascending: true });
      if (cancelled) return;
      if (error) {
        toast.error("Failed to load conversation");
      } else {
        setMessages((data ?? []).map((m) => ({ role: m.role as "user" | "assistant", content: m.content })));
      }
      setLoadingHistory(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [queryId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, streaming]);

  const send = async (text: string) => {
    if (!queryId || !text.trim() || streaming) return;
    const userMsg: ChatMessage = { role: "user", content: text.trim() };
    setMessages((m) => [...m, userMsg, { role: "assistant", content: "" }]);
    setInput("");
    setStreaming(true);

    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) throw new Error("Not signed in");

      const resp = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ queryId, message: text.trim() }),
      });

      if (resp.status === 429) {
        toast.error("Rate limit reached. Please wait a moment.");
        setMessages((m) => m.slice(0, -1));
        return;
      }
      if (resp.status === 402) {
        toast.error("AI credits exhausted. Add funds in workspace settings.");
        setMessages((m) => m.slice(0, -1));
        return;
      }
      if (!resp.ok || !resp.body) {
        toast.error("Assistant unavailable");
        setMessages((m) => m.slice(0, -1));
        return;
      }

      const reader = resp.body.getReader();
      const dec = new TextDecoder();
      let buffer = "";
      let acc = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += dec.decode(value, { stream: true });

        let nl: number;
        while ((nl = buffer.indexOf("\n")) !== -1) {
          let line = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (line.startsWith(":") || line.trim() === "") continue;
          if (!line.startsWith("data: ")) continue;
          const json = line.slice(6).trim();
          try {
            const parsed = JSON.parse(json) as { type: string; content?: string; error?: string };
            if (parsed.type === "delta" && parsed.content) {
              acc += parsed.content;
              setMessages((m) => {
                const copy = m.slice();
                copy[copy.length - 1] = { role: "assistant", content: acc };
                return copy;
              });
            } else if (parsed.type === "error") {
              toast.error(parsed.error ?? "Stream error");
            }
          } catch {
            buffer = line + "\n" + buffer;
            break;
          }
        }
      }
    } catch (e) {
      console.error(e);
      toast.error("Failed to reach assistant");
      setMessages((m) => m.slice(0, -1));
    } finally {
      setStreaming(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send(input);
  };

  if (!queryId) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <MessageCircle className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
          <h3 className="font-semibold mb-1">Save the report to start a conversation</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            The assistant grounds its answers in your saved report context. Once this query is saved, open it from the sidebar to chat.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-12rem)] min-h-[500px]">
      <div className="flex items-center gap-2 mb-3 text-xs text-muted-foreground">
        <Sparkles className="h-3 w-3" />
        <span>Scoped to {target}. Conversation deletes with the report.</span>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto rounded-lg border bg-card/30 p-4 space-y-4">
        {loadingHistory && (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        )}

        {!loadingHistory && messages.length === 0 && (
          <div className="text-center py-8">
            <Bot className="h-10 w-10 mx-auto text-primary mb-3" />
            <h3 className="font-semibold mb-2">Ask anything about {target}</h3>
            <p className="text-sm text-muted-foreground mb-6 max-w-md mx-auto">
              Grounded in your report's synopsis, clinical, preclinical, and funding data.
            </p>
            <div className="grid gap-2 max-w-xl mx-auto sm:grid-cols-2">
              {STARTERS.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  disabled={streaming}
                  className="text-left text-xs p-3 rounded-md border bg-background hover:border-primary hover:bg-accent transition-colors disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={`flex gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            {m.role === "assistant" && (
              <div className="h-8 w-8 rounded-full bg-primary/10 grid place-items-center shrink-0">
                <Bot className="h-4 w-4 text-primary" />
              </div>
            )}
            <div
              className={`max-w-[85%] rounded-lg px-4 py-2.5 text-sm ${
                m.role === "user"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted"
              }`}
            >
              {m.role === "assistant" ? (
                <div className="prose prose-sm dark:prose-invert max-w-none prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-headings:mt-3 prose-headings:mb-1">
                  {m.content ? (
                    <ReactMarkdown>{m.content}</ReactMarkdown>
                  ) : (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                </div>
              ) : (
                <div className="whitespace-pre-wrap">{m.content}</div>
              )}
            </div>
            {m.role === "user" && (
              <div className="h-8 w-8 rounded-full bg-muted grid place-items-center shrink-0">
                <User className="h-4 w-4" />
              </div>
            )}
          </div>
        ))}
      </div>

      <form onSubmit={onSubmit} className="mt-3 flex gap-2 items-end">
        <Textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
          placeholder={`Ask about ${target}…`}
          rows={2}
          disabled={streaming}
          className="resize-none"
        />
        <Button type="submit" disabled={streaming || !input.trim()} size="icon" className="h-[60px] w-12 shrink-0">
          {streaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </Button>
      </form>
    </div>
  );
}
