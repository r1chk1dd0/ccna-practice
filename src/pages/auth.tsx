import { useState } from "react";
import { Network, Loader2 } from "lucide-react";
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
      <div className="mb-8 text-center">
        <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
          <Network className="size-7" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">CCNA Practice</h1>
        <p className="mt-1 text-muted-foreground">
          {view === "signup"
            ? "Pick a username and password — no email needed. Your progress is private to you."
            : "Sign in with your username to pick up your path, labs and exam history."}
        </p>
      </div>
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
              <label htmlFor="username" className="mb-1.5 block text-sm font-medium">Username</label>
              <Input id="username" value={username} autoCapitalize="none" autoCorrect="off"
                autoComplete="username" placeholder="e.g. ana.maria"
                onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium">Password</label>
              <Input id="password" type="password" value={password}
                autoComplete={view === "signup" ? "new-password" : "current-password"}
                onChange={(e) => setPassword(e.target.value)} />
            </div>
            {view === "signup" && (
              <div>
                <label htmlFor="password2" className="mb-1.5 block text-sm font-medium">Confirm password</label>
                <Input id="password2" type="password" value={password2} autoComplete="new-password"
                  onChange={(e) => setPassword2(e.target.value)} />
              </div>
            )}
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              {view === "signup" ? "Create account" : "Sign in"}
            </Button>
          </form>
          <p className="text-sm text-muted-foreground">
            Forgotten your password? Ask your class admin to reset it. There is no email
            reset, so keep your password somewhere safe.
          </p>
        </CardContent>
      </Card>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        CCNA 1 v7.0 · 163 questions · 5 practical labs
      </p>
    </main>
  );
}
