import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Bot, Send, Loader2, Sparkles } from "lucide-react";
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
    <div className="card-shadow relative overflow-hidden rounded-3xl border border-primary/25 bg-card p-5">
      <div aria-hidden className="pointer-events-none absolute -right-12 -top-16 size-36 rounded-full bg-violet/15 blur-2xl" />
      <div className="relative flex items-center gap-3">
        <span className="hero-mesh flex size-11 shrink-0 items-center justify-center rounded-2xl">
          <Bot className="size-6" />
        </span>
        <div>
          <p className="flex items-center gap-1.5 font-extrabold tracking-tight">
            AI tutor <Sparkles className="size-4 text-amber-ink" />
          </p>
          <p className="text-sm text-muted-foreground">Simple English, step by step</p>
        </div>
      </div>
      {mode === "hint" && (
        <p className="relative mt-3 text-sm text-muted-foreground">
          Ask for a hint. Before you answer, the AI gives hints only — not the answer.
        </p>
      )}
      {!user ? (
        <>
          {explainLabel && <Button className="relative mt-4 w-full rounded-full" disabled>{explainLabel}</Button>}
          <p className="relative mt-2 text-sm text-muted-foreground">
            Sign in with your account to use the AI tutor.
          </p>
        </>
      ) : (
        <>
          {explainLabel && (
            <Button className="relative mt-4 w-full rounded-full" size="lg" disabled={busy}
              onClick={() => ask([{ role: "user", content: explainLabel }], true)}>
              {busy ? <Loader2 className="animate-spin" /> : <Bot />} {explainLabel}
            </Button>
          )}
          {thread.length > 0 && (
            <div className="relative mt-4 space-y-3" aria-live="polite">
              <AnimatePresence initial={false}>
              {thread.map((m, i) => (
                <motion.div key={i}
                  initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ type: "spring", stiffness: 320, damping: 26 }}
                  className={m.role === "user"
                    ? "ml-10 rounded-3xl rounded-br-lg bg-primary px-4 py-3 font-medium text-primary-foreground"
                    : "mr-4 rounded-3xl rounded-bl-lg bg-secondary px-4 py-3"}>
                  <RichText text={m.content} />
                </motion.div>
              ))}
              </AnimatePresence>
              {busy && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                  className="mr-4 flex items-center gap-2 rounded-3xl rounded-bl-lg bg-secondary px-4 py-3 text-sm font-semibold text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Thinking…
                </motion.div>
              )}
            </div>
          )}
          {error && <p className="relative mt-3 rounded-2xl bg-destructive-bg px-4 py-3 text-sm font-medium text-destructive">{error}</p>}
          <form className="relative mt-4 flex gap-2" onSubmit={(e) => {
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
              className="rounded-full"
              aria-label="Ask the AI tutor" />
            <Button type="submit" size="icon" className="min-h-13 min-w-13 shrink-0 rounded-full"
              disabled={busy || !input.trim()} aria-label="Send">
              {busy ? <Loader2 className="animate-spin" /> : <Send />}
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
