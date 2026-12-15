import { useState } from "react";
import { Bot, Send, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RichText } from "./shared";
import { useStore } from "@/lib/store";

export function aiErrorMessage(code: string): string {
  if (code === "not_configured" || code === "not_deployed")
    return "The AI tutor is not switched on yet. Ask your class admin to switch it on. The normal explanations still work.";
  if (code === "quota_exhausted" || code === "rate_limited")
    return "The AI tutor is busy right now (the class free limit). Please try again later.";
  if (code === "unauthorized") return "Please sign in again to use the AI tutor.";
  if (code === "offline") return "No connection. Check your internet and try again.";
  return "The AI tutor could not answer. Please try again in a moment.";
}

interface Msg { role: "user" | "assistant"; content: string }

/** AI tutor: optional one-tap explanation + small chat.
    mode "hint" = before answering (no correct answer is sent). */
export function AiBox({ mode, context, explainLabel, cacheKey }: {
  mode: "hint" | "explain" | "chat";
  context: unknown;
  explainLabel?: string;
  cacheKey?: string;
}) {
  const { callAi, user } = useStore();
  const [thread, setThread] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const ask = async (messages: Msg[], cache = false) => {
    if (cache && cacheKey) {
      try {
        const hit = JSON.parse(localStorage.getItem("ccna-ai-cache-v1") || "{}")[cacheKey];
        if (hit) { setThread((t) => [...t, { role: "assistant", content: hit }]); return; }
      } catch { /* cache optional */ }
    }
    setBusy(true); setError("");
    try {
      const reply = await callAi(mode, context, messages.slice(-12));
      setThread((t) => [...t, { role: "assistant", content: reply }]);
      if (cache && cacheKey) {
        try {
          const all = JSON.parse(localStorage.getItem("ccna-ai-cache-v1") || "{}");
          all[cacheKey] = reply;
          const entries = Object.entries(all).slice(-50);
          localStorage.setItem("ccna-ai-cache-v1", JSON.stringify(Object.fromEntries(entries)));
        } catch { /* ignore */ }
      }
    } catch (e) {
      setError(aiErrorMessage((e as { code?: string })?.code || ""));
    } finally { setBusy(false); }
  };

  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="flex items-center gap-2 font-medium">
        <Bot className="size-5 text-primary" /> AI tutor
        <span className="text-sm font-normal text-muted-foreground">· simple English</span>
      </div>
      {mode === "hint" && (
        <p className="mt-1 text-sm text-muted-foreground">
          Ask for a hint. Before you answer, the AI gives hints only — not the answer.
        </p>
      )}
      {!user ? (
        <>
          {explainLabel && <Button className="mt-3 w-full" disabled>{explainLabel}</Button>}
          <p className="mt-2 text-sm text-muted-foreground">
            Sign in with your account to use the AI tutor.
          </p>
        </>
      ) : (
        <>
          {explainLabel && (
            <Button className="mt-3 w-full" size="lg" disabled={busy}
              onClick={() => ask([{ role: "user", content: explainLabel }], true)}>
              {busy ? <Loader2 className="animate-spin" /> : <Bot />} {explainLabel}
            </Button>
          )}
          {thread.length > 0 && (
            <div className="mt-4 space-y-3" aria-live="polite">
              {thread.map((m, i) => (
                <div key={i} className={m.role === "user"
                  ? "ml-8 rounded-lg bg-accent px-3.5 py-2.5 text-accent-foreground"
                  : "mr-2 rounded-lg bg-secondary px-3.5 py-2.5"}>
                  <RichText text={m.content} />
                </div>
              ))}
            </div>
          )}
          {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
          <form className="mt-3 flex gap-2" onSubmit={(e) => {
            e.preventDefault();
            const text = input.trim();
            if (!text || busy) return;
            const msg: Msg = { role: "user", content: text };
            setThread((t) => [...t, msg]);
            setInput("");
            void ask([...thread, msg]);
          }}>
            <Input value={input} onChange={(e) => setInput(e.target.value)}
              placeholder={mode === "hint" ? "Ask for a hint…" : "Ask about this…"}
              aria-label="Ask the AI tutor" />
            <Button type="submit" size="icon" className="min-h-12 min-w-12 shrink-0"
              disabled={busy || !input.trim()} aria-label="Send">
              {busy ? <Loader2 className="animate-spin" /> : <Send />}
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
