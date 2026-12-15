import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Shuffle, Target, Timer, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { PageTitle, EmptyState } from "@/components/shared";
import { PracticeSession } from "./practice-session";
import { useStore } from "@/lib/store";
import { mistakesPool, prepare } from "@/lib/logic";
import { CHAPTERS } from "@/lib/types";
import { shuffle, fmtTime } from "@/lib/utils";
import { tabRoute, type Navigate } from "@/lib/nav";

export function PracticePage({ nav }: { nav: Navigate }) {
  const { data, stats, roadmap, saveRoadmap } = useStore();
  const [count, setCount] = useState(20);
  if (!data) return null;
  const mistakes = mistakesPool(data, stats).length;
  const seen = Object.values(stats).reduce((a, s) => a + s.seen, 0);
  const correct = Object.values(stats).reduce((a, s) => a + s.correct, 0);
  return (
    <div className="space-y-6">
      <PageTitle title="Practice"
        sub={seen ? `${seen} questions answered · ${Math.round((correct / seen) * 100)}% correct overall`
          : "Questions from all 17 chapters, with help after every answer."} />
      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex items-center gap-3">
            <Shuffle className="size-6 text-primary" />
            <div>
              <p className="font-medium">Mixed practice</p>
              <p className="text-sm text-muted-foreground">All chapters mixed together.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="How many questions">
            {[10, 20, 40].map((n) => (
              <Button key={n} variant={count === n ? "default" : "outline"}
                onClick={() => setCount(n)} className="flex-1">{n} questions</Button>
            ))}
          </div>
          <Button size="lg" className="w-full" onClick={() => {
            saveRoadmap({ ...roadmap, mixedCount: (roadmap.mixedCount || 0) + count });
            nav({ name: "mixed", count });
          }}>
            Start practice <ArrowRight />
          </Button>
        </CardContent>
      </Card>
      <button onClick={() => nav({ name: "mistakes" })}
        className="flex w-full items-center gap-3.5 rounded-lg border bg-card p-4 text-left hover:border-primary/50">
        <Target className="size-6 shrink-0 text-primary" />
        <span className="flex-1">
          <span className="block font-medium">My mistakes</span>
          <span className="block text-sm text-muted-foreground">
            {mistakes ? `${mistakes} question${mistakes === 1 ? "" : "s"} to fix` : "Nothing here. Well done."}
          </span>
        </span>
        <ArrowRight className="size-5 text-muted-foreground" />
      </button>
      <button onClick={() => nav({ name: "speed" })}
        className="flex w-full items-center gap-3.5 rounded-lg border bg-card p-4 text-left hover:border-primary/50">
        <Timer className="size-6 shrink-0 text-primary" />
        <span className="flex-1">
          <span className="block font-medium">Speed round</span>
          <span className="block text-sm text-muted-foreground">As many as you can in 60 seconds.</span>
        </span>
        <ArrowRight className="size-5 text-muted-foreground" />
      </button>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Practice one chapter</h2>
        <div className="flex flex-wrap gap-2">
          {Object.keys(CHAPTERS).map((k) => (
            <Button key={k} variant="outline" className="min-h-11"
              onClick={() => nav({ name: "chapterPractice", chapter: Number(k) })}>
              Ch {k}
            </Button>
          ))}
        </div>
      </section>
    </div>
  );
}

export function MixedPage({ count, nav }: { count: number; nav: Navigate }) {
  const { data } = useStore();
  const questions = useMemo(() => shuffle(data?.questions || []).slice(0, count), [data, count]);
  if (!data) return null;
  return <PracticeSession title="Mixed practice" questions={questions}
    onExit={() => nav(tabRoute("practice"))} />;
}

export function MistakesPage({ nav }: { nav: Navigate }) {
  const { data, stats } = useStore();
  const questions = useMemo(() => shuffle(mistakesPool(data!, stats)), [data]); // eslint-disable-line
  if (!data) return null;
  if (!questions.length)
    return (
      <div className="space-y-4">
        <PageTitle title="My mistakes" />
        <EmptyState title="No mistakes to fix"
          sub="Questions you answer wrong will wait for you here.">
          <Button onClick={() => nav(tabRoute("practice"))}>Go to practice</Button>
        </EmptyState>
      </div>
    );
  return <PracticeSession title="My mistakes" questions={questions}
    onExit={() => nav(tabRoute("practice"))} />;
}

export function SpeedPage({ nav }: { nav: Navigate }) {
  const { data, recordAnswer } = useStore();
  const pool = useMemo(
    () => shuffle((data?.questions || []).filter((q) => q.type === "choice" &&
      q.options.filter((o) => o.correct).length === 1)),
    [data]);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [seconds, setSeconds] = useState(60);
  const [running, setRunning] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const timer = useRef<number>();

  useEffect(() => () => window.clearInterval(timer.current), []);
  if (!data) return null;
  const q = pool[index % pool.length];
  const p = prepare(q);

  const start = () => {
    setIndex(0); setScore(0); setAnswered(0); setSeconds(60); setPicked(null); setRunning(true);
    window.clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      setSeconds((s) => {
        if (s <= 1) { window.clearInterval(timer.current); setRunning(false); return 0; }
        return s - 1;
      });
    }, 1000);
  };
  const pick = (i: number) => {
    if (!running || picked !== null) return;
    const ok = p.options[i].correct;
    setPicked(i);
    recordAnswer(q, ok);
    setAnswered(answered + 1);
    if (ok) setScore(score + 1);
    window.setTimeout(() => { setPicked(null); setIndex(index + 1); }, 450);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => nav(tabRoute("practice"))} aria-label="Back">
          <ArrowLeft />
        </Button>
        <div>
          <p className="font-medium">Speed round</p>
          <p className="text-sm text-muted-foreground">60 seconds · one correct answer each</p>
        </div>
        <span className="ml-auto text-2xl font-semibold tabular-nums">{fmtTime(seconds)}</span>
      </div>
      <Progress value={(seconds / 60) * 100} />
      {!running && seconds === 60 && (
        <Card><CardContent className="space-y-4 p-5 text-center">
          <p className="text-muted-foreground">Answer as many questions as you can in 60 seconds.</p>
          <Button size="lg" className="w-full" onClick={start}>Start</Button>
        </CardContent></Card>
      )}
      {!running && seconds === 0 && (
        <div className="space-y-4">
          <div className="rounded-lg border bg-card p-6 text-center">
            <p className="text-5xl font-semibold tabular-nums">{score}/{answered}</p>
            <p className="mt-1 text-muted-foreground">Time is up. Good speed.</p>
          </div>
          <Button size="lg" className="w-full" onClick={start}>Play again</Button>
          <Button variant="outline" className="w-full" onClick={() => nav(tabRoute("practice"))}>
            Back to practice
          </Button>
        </div>
      )}
      {running && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Score {score} · Answered {answered}</p>
          <h2 className="whitespace-pre-wrap text-lg font-medium leading-relaxed">{q.question}</h2>
          <div className="space-y-2.5">
            {p.options.map((o, i) => (
              <button key={i} onClick={() => pick(i)}
                className={`flex min-h-14 w-full items-center gap-3 rounded-lg border bg-card px-4 py-3.5 text-left transition-colors ${
                  picked !== null && o.correct ? "border-success bg-success-bg"
                  : picked === i ? "border-destructive bg-destructive-bg" : "hover:border-primary/50"}`}>
                <span className="flex-1 [overflow-wrap:anywhere]">{o.text}</span>
                {picked !== null && o.correct && <Check className="size-5 text-success" />}
                {picked === i && !o.correct && <X className="size-5 text-destructive" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
