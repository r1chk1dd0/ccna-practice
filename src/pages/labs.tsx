import { useMemo, useState } from "react";
import { ArrowLeft, Check, ChevronRight, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { PageTitle, RichText, Segmented } from "@/components/shared";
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
        {data.labs.map((lab) => {
          const p = labProgress[lab.id];
          return (
            <button key={lab.id} onClick={() => nav({ name: "lab", labId: lab.id })}
              className="flex w-full items-center gap-3.5 rounded-lg border bg-card p-4 text-left hover:border-primary/50">
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
                p?.completed ? "bg-success text-white" : "bg-secondary"}`}>
                {p?.completed ? <Check className="size-5" /> : <FlaskConical className="size-5" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">Lab {lab.id} · {lab.org}</span>
                <span className="block text-sm text-muted-foreground">
                  {p?.completed ? `Completed · best ${Math.round(p.bestScore)}/100`
                    : p ? `In progress · best ${Math.round(p.bestScore || 0)}/100`
                    : `${lab.suggestedMinutes} minutes · ${lab.totalMarks} marks`}
                </span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
            </button>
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
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Lab {lab.id} · {lab.org}</h1>
        <p className="mt-1 text-muted-foreground">
          {lab.suggestedMinutes} minutes · {lab.totalMarks} marks · network {lab.parentNetwork}
        </p>
        <div className="mt-3 flex items-center gap-3">
          <Progress value={totalSteps ? (doneSteps / totalSteps) * 100 : 0} className="flex-1" />
          <span className="text-sm font-medium tabular-nums">{score}/100</span>
        </div>
        {progress?.completed && <Badge variant="success" className="mt-2">Completed</Badge>}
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
          <h2 className="font-semibold">Devices and cables</h2>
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
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-semibold">Part {part.n}: {part.title}</h2>
              <span className="shrink-0 text-sm text-muted-foreground">{part.marks} marks</span>
            </div>
            {mode === "guide" && part.goal && <RichText text={part.goal} />}
            {mode === "guide" && part.concepts?.map((c, i) => (
              <Card key={i}><CardContent className="space-y-2 p-4">
                <h3 className="font-medium">{c.title}</h3>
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
                  <div key={key} className={cn("rounded-lg border bg-card p-4", done && "opacity-75")}>
                    <label className="flex cursor-pointer items-start gap-3">
                      <input type="checkbox" checked={done} onChange={() => toggle(key)}
                        className="mt-1 size-5 shrink-0 accent-[var(--primary)]" />
                      <span className={cn("font-medium", done && "line-through")}>{title}</span>
                    </label>
                    {mode === "guide" && body && <RichText text={body} className="mt-2 pl-8" />}
                    {mode === "guide" && command && (
                      <pre className="ml-8 mt-2 overflow-x-auto rounded-md bg-secondary p-3 font-mono text-sm">{command}</pre>
                    )}
                    {mode === "guide" && typeof step.why === "string" && (
                      <p className="mt-2 pl-8 text-sm text-muted-foreground">Why: {step.why}</p>
                    )}
                    {mode === "guide" && typeof step.success === "string" && (
                      <p className="mt-1 pl-8 text-sm text-muted-foreground">You should see: {step.success as string}</p>
                    )}
                    {mode === "guide" && Array.isArray(step.hints) && (step.hints as string[]).length > 0 && (
                      <details className="mt-2 pl-8">
                        <summary className="cursor-pointer text-sm font-medium text-muted-foreground">I need help</summary>
                        <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                          {(step.hints as string[]).map((h, hi) => <li key={hi}>{h}</li>)}
                        </ol>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
            {mode === "guide" && part.mistakes?.length > 0 && (
              <div className="rounded-lg bg-secondary p-4">
                <p className="font-medium">Common mistakes</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-muted-foreground">
                  {part.mistakes.map((m, i) => <li key={i}>{m}</li>)}
                </ul>
              </div>
            )}
          </section>
        ))}

      <Button variant="outline" className="w-full" onClick={() => nav(tabRoute("labs"))}>
        Save and back to labs
      </Button>
    </div>
  );
}
