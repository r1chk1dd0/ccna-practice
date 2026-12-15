import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Bot, ClipboardList, Loader2, Network, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Segmented } from "@/components/shared";
import { useStore } from "@/lib/store";
import { normalizeUsername, validateUsername } from "@/lib/supabase";

export function AuthPage() {
  const { signIn, signUp } = useStore();
  const [view, setView] = useState<"signin" | "signup">("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = normalizeUsername(username);
    const v = validateUsername(name);
    if (v) { setError(v); return; }
    if (password.length < 6) { setError("Password must be at least 6 characters."); return; }
    if (view === "signup" && password !== password2) {
      setError("The two passwords are not the same."); return;
    }
    setBusy(true); setError("");
    const err = view === "signup" ? await signUp(name, password) : await signIn(name, password);
    setBusy(false);
    if (err) setError(err);
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="hero-mesh relative mb-5 overflow-hidden rounded-[2rem] p-6 text-center">
        <div aria-hidden className="pointer-events-none absolute -right-12 -top-16 size-44 rounded-full border-[14px] border-white/10" />
        <div aria-hidden className="pointer-events-none absolute -bottom-20 -left-10 size-40 rounded-full bg-white/10 blur-xl" />
        <div className="relative">
          <div className="floaty mx-auto mb-4 flex size-16 items-center justify-center rounded-[1.4rem] bg-white/15 backdrop-blur-sm">
            <Network className="size-8" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">CCNA Practice</h1>
          <p className="hero-dim mx-auto mt-1.5 max-w-xs font-medium">
            {view === "signup"
              ? "Pick a username and password — no email needed. Your progress is private to you."
              : "Sign in with your username to pick up your path, labs and exam history."}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2 text-xs font-extrabold">
            <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 backdrop-blur-sm"><ClipboardList className="size-3.5" /> 163 questions</span>
            <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 backdrop-blur-sm"><Bot className="size-3.5" /> AI tutor</span>
            <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 backdrop-blur-sm"><Trophy className="size-3.5" /> Leaderboard</span>
          </div>
        </div>
      </motion.div>
      <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}>
      <Card>
        <CardContent className="space-y-4 p-5">
          <Segmented value={view} onChange={(v) => { setView(v); setError(""); }}
            ariaLabel="Sign in or create account"
            options={[
              { value: "signin", label: "Sign in" },
              { value: "signup", label: "Create account" },
            ]} />
          <form onSubmit={submit} className="space-y-3.5">
            <div>
              <label htmlFor="username" className="mb-1.5 block text-sm font-bold">Username</label>
              <Input id="username" value={username} autoCapitalize="none" autoCorrect="off"
                autoComplete="username" placeholder="e.g. ana.maria"
                onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-bold">Password</label>
              <Input id="password" type="password" value={password}
                autoComplete={view === "signup" ? "new-password" : "current-password"}
                onChange={(e) => setPassword(e.target.value)} />
            </div>
            {view === "signup" && (
              <div>
                <label htmlFor="password2" className="mb-1.5 block text-sm font-bold">Confirm password</label>
                <Input id="password2" type="password" value={password2} autoComplete="new-password"
                  onChange={(e) => setPassword2(e.target.value)} />
              </div>
            )}
            {error && <p className="rounded-2xl bg-destructive-bg px-4 py-3 text-sm font-medium text-destructive" role="alert">{error}</p>}
            <Button type="submit" size="lg" variant="lime" className="group w-full rounded-full" disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : null}
              {view === "signup" ? "Create account" : "Sign in"}
              {!busy && <ArrowRight className="transition-transform group-hover:translate-x-1" />}
            </Button>
          </form>
          <p className="text-sm text-muted-foreground">
            Forgotten your password? Ask your class admin to reset it. There is no email
            reset, so keep your password somewhere safe.
          </p>
        </CardContent>
      </Card>
      </motion.div>
      <p className="mt-6 text-center text-sm font-medium text-muted-foreground">
        CCNA 1 v7.0 · 163 questions · 5 practical labs
      </p>
    </main>
  );
}
