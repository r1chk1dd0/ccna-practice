import { ArrowRight, BookOpen, ClipboardList, FlaskConical, Target, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Leaderboard } from "@/components/leaderboard";
import { useStore, todayKey } from "@/lib/store";
import { readiness, nextStep, mistakesPool } from "@/lib/logic";
import { tabRoute, type Navigate } from "@/lib/nav";

export function HomePage({ nav }: { nav: Navigate }) {
  const { data, stats, exams, labProgress, roadmap, daily, username } = useStore();
  if (!data) return null;
  const r = readiness(data, stats, exams, labProgress, roadmap);
  const step = nextStep(data, stats, exams, labProgress, roadmap);
  const today = daily[todayKey()] || 0;
  const goal = roadmap.dailyGoal || 20;
  const mistakes = mistakesPool(data, stats).length;

  const goStep = () => {
    if (step.kind === "lesson") nav({ name: "lesson", chapter: step.chapter });
    else if (step.kind === "chapter") nav({ name: "chapter", chapter: step.chapter });
    else if (step.kind === "mistakes") nav({ name: "mistakes" });
    else nav({ name: "examRun", count: step.count });
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">
          {username ? `Hello, ${username}` : "Hello"}
        </h1>
        <p className="mt-1 text-muted-foreground">One small step today is enough.</p>
      </header>

      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-muted-foreground">Exam readiness</p>
              <p className="text-4xl font-semibold tabular-nums">{r.pct}%</p>
            </div>
            <p className="text-right text-sm text-muted-foreground">
              Chapters {r.chaptersMastered}/17<br />
              Labs {r.labsDone}/5<br />
              Best mock {r.bestMock === null ? "—" : `${Math.round(r.bestMock)}%`}
            </p>
          </div>
          <Progress value={r.pct} />
          <div>
            <p className="text-sm font-medium text-muted-foreground">Today</p>
            <p className="mt-0.5">
              {today} of {goal} questions
              {today >= goal ? " — goal done. Well done." : ""}
            </p>
            <Progress value={(today / goal) * 100} className="mt-2" />
          </div>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Next step</h2>
        <Card>
          <CardContent className="space-y-3 p-5">
            <div>
              <p className="font-medium">{step.title}</p>
              <p className="text-sm text-muted-foreground">{step.sub}</p>
            </div>
            <Button size="lg" className="w-full" onClick={goStep}>
              Continue <ArrowRight />
            </Button>
          </CardContent>
        </Card>
      </section>

      {mistakes > 0 && (
        <button onClick={() => nav({ name: "mistakes" })}
          className="flex w-full items-center gap-3 rounded-lg border bg-card p-4 text-left hover:border-primary/50">
          <Target className="size-6 shrink-0 text-primary" />
          <span className="flex-1">
            <span className="block font-medium">My mistakes</span>
            <span className="block text-sm text-muted-foreground">
              {mistakes} question{mistakes === 1 ? "" : "s"} to fix
            </span>
          </span>
          <ArrowRight className="size-5 text-muted-foreground" />
        </button>
      )}

      <section className="grid grid-cols-2 gap-3">
        {[
          { icon: BookOpen, label: "Learn", sub: "Lessons and chapters", tab: "learn" as const },
          { icon: Target, label: "Practice", sub: "Mixed questions", tab: "practice" as const },
          { icon: FlaskConical, label: "Labs", sub: "Packet Tracer work", tab: "labs" as const },
          { icon: ClipboardList, label: "Mock exam", sub: "Timed, like the real test", tab: "exam" as const },
        ].map((x) => (
          <button key={x.label} onClick={() => nav(tabRoute(x.tab))}
            className="rounded-lg border bg-card p-4 text-left hover:border-primary/50">
            <x.icon className="size-6 text-primary" />
            <span className="mt-2.5 block font-medium">{x.label}</span>
            <span className="block text-sm text-muted-foreground">{x.sub}</span>
          </button>
        ))}
      </section>

      <Leaderboard compact />
      <button onClick={() => nav({ name: "leaderboard" })}
        className="flex w-full items-center justify-center gap-2 py-1 text-sm font-medium text-primary">
        <Trophy className="size-4" /> See the full leaderboard
      </button>
    </div>
  );
}
