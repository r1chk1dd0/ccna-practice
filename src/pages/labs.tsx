import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Building2, Check, ChevronRight, Clock3, FlaskConical, HeartPulse, Landmark, LibraryBig, Network, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { PageTitle, RichText, Segmented, IconTile, Ring, celebrate } from "@/components/shared";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { tabRoute, type Navigate } from "@/lib/nav";

export function LabsPage({ nav }: { nav: Navigate }) {
  const { data, labProgress } = useStore();
  if (!data) return null;
  return (
    <div className="space-y-6">
      <PageTitle title="Practical labs"
        sub="Build each network in Packet Tracer. Follow the guide, tick steps off as you go." />
      <div className="space-y-2.5">
        {data.labs.map((lab, li) => {
          const p = labProgress[lab.id];
          const icons = [Landmark, HeartPulse, Truck, LibraryBig, Building2];
          const tones = ["sky", "pink", "amber", "lime", "violet"] as const;
          const Icon = icons[li % icons.length];
          return (
            <motion.button key={lab.id} onClick={() => nav({ name: "lab", labId: lab.id })}
              initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: li * 0.06 }} whileTap={{ scale: 0.985 }}
              className="card-shadow flex w-full items-center gap-3.5 rounded-[1.75rem] border border-border/70 bg-card p-4 text-left">
              <span className="relative shrink-0">
                <IconTile icon={p?.completed ? Check : Icon} tone={p?.completed ? "success" : tones[li % tones.length]}
                  className="size-13 rounded-[1.1rem]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-extrabold uppercase tracking-wide text-muted-foreground">Lab {lab.id}</span>
                <span className="block truncate text-[1.05rem] font-bold tracking-tight">{lab.org}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
                  {p?.completed ? <span className="font-bold text-success">Completed · best {Math.round(p.bestScore)}/100</span>
                    : p ? <span className="font-semibold text-primary">In progress · best {Math.round(p.bestScore || 0)}/100</span>
                    : <span className="flex items-center gap-1"><Clock3 className="size-4" /> {lab.suggestedMinutes} min · {lab.totalMarks} marks</span>}
                </span>
                {p && !p.completed && (
                  <Progress value={Math.min(100, p.bestScore || 0)} className="mt-2" tone="lime" />
                )}
              </span>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary">
                <ChevronRight className="size-5" />
              </span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

export function LabPage({ labId, nav }: { labId: number; nav: Navigate }) {
  const { data, labProgress, saveLab } = useStore();
  const [mode, setMode] = useState<"guide" | "exam">("guide");
  const lab = data?.labs.find((l) => l.id === labId);
  const guide = data?.labGuides.find((g) => g.labId === labId);
  const progress = labProgress[labId];
  const checked = useMemo(
    () => ((progress?.state?.checked as Record<string, boolean>) || {}),
    [progress]);

  if (!data || !lab) return null;

  const totalSteps = guide?.parts.reduce((a, p) => a + p.steps.length, 0) || 0;
  const doneSteps = Object.values(checked).filter(Boolean).length;
  const score = guide && totalSteps
    ? Math.round(guide.parts.reduce((a, part) => {
        const done = part.steps.filter((_, i) => checked[`${part.n}-${i}`]).length;
        return a + (part.steps.length ? (done / part.steps.length) * part.marks : 0);
      }, 0))
    : 0;

  const toggle = (key: string) => {
    const next = { ...checked, [key]: !checked[key] };
    const done = Object.values(next).filter(Boolean).length;
    const completed = totalSteps > 0 && done === totalSteps;
    const nextScore = guide
      ? Math.round(guide.parts.reduce((a, part) => {
          const d = part.steps.filter((_, i) => next[`${part.n}-${i}`]).length;
          return a + (part.steps.length ? (d / part.steps.length) * part.marks : 0);
        }, 0))
      : 0;
    if (completed && !progress?.completed) celebrate(true);
    saveLab(labId, {
      bestScore: Math.max(progress?.bestScore || 0, nextScore),
      completed: Boolean(progress?.completed || completed),
      state: { ...(progress?.state || {}), checked: next, mode },
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => nav(tabRoute("labs"))}>
          <ArrowLeft /> Labs
        </Button>
        <div className="hero-mesh relative mt-3 overflow-hidden rounded-[2rem] p-5 sm:p-6">
          <div aria-hidden className="pointer-events-none absolute -right-12 -top-16 size-44 rounded-full border-[14px] border-white/10" />
          <div className="relative flex flex-wrap items-center gap-5">
            <Ring value={score} label="Lab score" sub="marks" size={112} tone="lime" />
            <div className="min-w-44 flex-1">
              <p className="hero-dim flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider">
                <FlaskConical className="size-4" /> Lab {lab.id}
              </p>
              <h1 className="mt-1 text-2xl font-extrabold leading-tight tracking-tight">{lab.org}</h1>
              <p className="hero-dim mt-1.5 flex flex-wrap items-center gap-x-3 font-medium">
                <span className="flex items-center gap-1"><Clock3 className="size-4" /> {lab.suggestedMinutes} min</span>
                <span>{lab.totalMarks} marks</span>
                <span className="font-mono text-sm">{lab.parentNetwork}</span>
              </p>
              <p className="hero-dim mt-1 text-sm font-semibold tabular-nums">
                {doneSteps}/{totalSteps} steps done
              </p>
              {progress?.completed && (
                <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-lime px-2.5 py-1 text-xs font-extrabold text-ink">
                  <Check className="size-3.5" strokeWidth={3} /> Completed
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <Segmented value={mode} onChange={setMode} ariaLabel="Lab mode"
        options={[
          { value: "guide", label: "Guide mode" },
          { value: "exam", label: "Exam mode" },
        ]} />
      <p className="text-sm text-muted-foreground">
        {mode === "guide"
          ? "Step by step, with commands and checks. Best for learning."
          : "Checklist only, like the real practical. Best for testing yourself."}
        {" "}You build the network in Packet Tracer — this app guides and tracks you.
      </p>

      {guide && mode === "guide" && <RichText text={guide.intro} className="text-lg" />}

      <Card>
        <CardContent className="space-y-2 p-5">
          <h2 className="flex items-center gap-2 font-extrabold tracking-tight"><Network className="size-5 text-primary" /> Devices and cables</h2>
          <ul className="space-y-1 text-muted-foreground">
            {lab.links.map((l, i) => (
              <li key={i} className="[overflow-wrap:anywhere]">
                {l.a} ({l.aPort}) — {l.b} ({l.bPort})
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">
            LAN 1 needs {lab.lan1Hosts} hosts · LAN 2 needs {lab.lan2Hosts} hosts ·
            switch active ports {lab.switchActivePorts.join(", ")}
          </p>
        </CardContent>
      </Card>

      {(guide?.parts || lab.parts.map((p) => ({ ...p, goal: "", concepts: [], mistakes: [], steps: [] })))
        .map((part) => (
          <section key={part.n} className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="hero-mesh flex size-10 shrink-0 items-center justify-center rounded-2xl text-base font-extrabold tabular-nums">
                {part.n}
              </span>
              <h2 className="flex-1 text-lg font-extrabold tracking-tight">{part.title}</h2>
              <Badge variant="amber">{part.marks} marks</Badge>
            </div>
            {mode === "guide" && part.goal && <RichText text={part.goal} />}
            {mode === "guide" && part.concepts?.map((c, i) => (
              <Card key={i}><CardContent className="space-y-2 p-4">
                <h3 className="font-extrabold tracking-tight">{c.title}</h3>
                <RichText text={c.body} />
              </CardContent></Card>
            ))}
            <div className="space-y-2">
              {part.steps.map((step, i) => {
                const key = `${part.n}-${i}`;
                const done = Boolean(checked[key]);
                const title = (step.title as string) || (step.do as string) || `Step ${i + 1}`;
                const body = (step.do as string) || (step.body as string) || (step.text as string) || "";
                const command = (step.command as string) ||
                  (Array.isArray(step.commands) ? (step.commands as string[]).join("\n") : "");
                return (
                  <motion.div key={key} layout
                    animate={done ? { scale: [1, 1.012, 1] } : { scale: 1 }}
                    transition={{ duration: 0.25 }}
                    className={cn("card-shadow rounded-3xl border-2 bg-card p-4 transition-colors",
                      done ? "border-success/50 bg-success-bg/60" : "border-border/70")}>
                    <label className="flex min-h-12 cursor-pointer items-center gap-3">
                      <input type="checkbox" checked={done} onChange={() => toggle(key)} className="sr-only" />
                      <motion.span aria-hidden
                        animate={done ? { scale: [0.6, 1.25, 1] } : { scale: 1 }}
                        transition={{ type: "spring", stiffness: 500, damping: 16 }}
                        className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl border-2 transition-colors",
                          done ? "border-success bg-success text-white" : "border-input bg-card text-transparent")}>
                        <Check className="size-5" strokeWidth={3.5} />
                      </motion.span>
                      <span className={cn("font-bold leading-snug", done && "text-muted-foreground line-through decoration-2")}>{title}</span>
                    </label>
                    {mode === "guide" && body && <RichText text={body} className="mt-2 pl-12" />}
                    {mode === "guide" && command && (
                      <pre className="ml-12 mt-2 overflow-x-auto rounded-2xl bg-ink p-3.5 font-mono text-sm leading-relaxed text-lime">{command}</pre>
                    )}
                    {mode === "guide" && typeof step.why === "string" && (
                      <p className="mt-2 pl-12 text-sm text-muted-foreground">Why: {step.why}</p>
                    )}
                    {mode === "guide" && typeof step.success === "string" && (
                      <p className="mt-1 pl-12 text-sm font-medium text-success">You should see: {step.success as string}</p>
                    )}
                    {mode === "guide" && Array.isArray(step.hints) && (step.hints as string[]).length > 0 && (
                      <details className="mt-2 pl-12">
                        <summary className="cursor-pointer text-sm font-medium text-muted-foreground">I need help</summary>
                        <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                          {(step.hints as string[]).map((h, hi) => <li key={hi}>{h}</li>)}
                        </ol>
                      </details>
                    )}
                  </motion.div>
                );
              })}
            </div>
            {mode === "guide" && part.mistakes?.length > 0 && (
              <div className="rounded-3xl border border-amber/40 bg-amber/10 p-5">
                <p className="font-extrabold tracking-tight">Common mistakes</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-muted-foreground">
                  {part.mistakes.map((m, i) => <li key={i}>{m}</li>)}
                </ul>
              </div>
            )}
          </section>
        ))}

      <Button size="lg" variant="lime" className="w-full rounded-full" onClick={() => nav(tabRoute("labs"))}>
        Save and back to labs
      </Button>
    </div>
  );
}
