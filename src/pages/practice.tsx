import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Shuffle, Target, Timer, Check, X, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { PageTitle, EmptyState, IconTile, SectionTitle, Ring, celebrate } from "@/components/shared";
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
      <div className="hero-mesh relative overflow-hidden rounded-[2rem] p-5 sm:p-6">
        <div aria-hidden className="pointer-events-none absolute -right-12 -top-16 size-44 rounded-full border-[14px] border-white/10" />
        <div className="relative space-y-4">
          <div className="flex items-center gap-3.5">
            <span className="flex size-13 shrink-0 items-center justify-center rounded-[1.1rem] bg-white/15 backdrop-blur-sm">
              <Shuffle className="size-6" />
            </span>
            <div>
              <p className="text-lg font-extrabold tracking-tight">Mixed practice</p>
              <p className="hero-dim text-sm font-medium">All chapters mixed together.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="How many questions">
            {[10, 20, 40].map((n) => (
              <button key={n} onClick={() => setCount(n)} aria-pressed={count === n}
                className={`min-h-12 flex-1 rounded-full px-4 font-extrabold tabular-nums transition-all active:scale-95 ${
                  count === n ? "bg-lime text-ink shadow-lg" : "bg-white/15 text-white hover:bg-white/25"}`}>
                {n} questions
              </button>
            ))}
          </div>
          <motion.div whileTap={{ scale: 0.98 }}>
            <Button size="lg" variant="lime" className="group w-full rounded-full" onClick={() => {
              saveRoadmap({ ...roadmap, mixedCount: (roadmap.mixedCount || 0) + count });
              nav({ name: "mixed", count });
            }}>
              Start practice <ArrowRight className="transition-transform group-hover:translate-x-1" />
            </Button>
          </motion.div>
        </div>
      </div>
      <motion.button whileTap={{ scale: 0.98 }} onClick={() => nav({ name: "mistakes" })}
        className="card-shadow flex w-full items-center gap-3.5 rounded-[1.75rem] border border-border/70 bg-card p-4 text-left">
        <IconTile icon={Target} tone="amber" />
        <span className="flex-1">
          <span className="block font-bold">My mistakes</span>
          <span className="block text-sm text-muted-foreground">
            {mistakes ? `${mistakes} question${mistakes === 1 ? "" : "s"} to fix` : "Nothing here. Well done."}
          </span>
        </span>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary">
          <ArrowRight className="size-5" />
        </span>
      </motion.button>
      <motion.button whileTap={{ scale: 0.98 }} onClick={() => nav({ name: "speed" })}
        className="card-shadow flex w-full items-center gap-3.5 rounded-[1.75rem] border border-border/70 bg-card p-4 text-left">
        <IconTile icon={Zap} tone="pink" />
        <span className="flex-1">
          <span className="block font-bold">Speed round</span>
          <span className="block text-sm text-muted-foreground">As many as you can in 60 seconds.</span>
        </span>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary">
          <ArrowRight className="size-5" />
        </span>
      </motion.button>
      <section className="space-y-3">
        <SectionTitle>Practice one chapter</SectionTitle>
        <div className="flex flex-wrap gap-2">
          {Object.keys(CHAPTERS).map((k) => (
            <button key={k} onClick={() => nav({ name: "chapterPractice", chapter: Number(k) })}
              className="min-h-12 rounded-full border-[1.5px] border-input bg-card px-4 font-bold tabular-nums transition-all hover:border-primary/50 hover:bg-accent/60 active:scale-95">
              Ch {k}
            </button>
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
          <Button className="rounded-full" onClick={() => nav(tabRoute("practice"))}>Go to practice</Button>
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
        if (s <= 1) { window.clearInterval(timer.current); setRunning(false); celebrate(); return 0; }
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
        <span className={`ml-auto rounded-full px-3.5 py-1.5 text-xl font-extrabold tabular-nums ${running && seconds <= 10 ? "bg-destructive-bg text-destructive" : "bg-secondary"}`}>{fmtTime(seconds)}</span>
      </div>
      <Progress value={(seconds / 60) * 100} tone={seconds <= 10 && running ? "amber" : "brand"} />
      {!running && seconds === 60 && (
        <div className="hero-mesh rounded-[2rem] p-6 text-center">
          <Zap className="floaty mx-auto size-10 text-lime" />
          <p className="mt-3 text-lg font-bold">Answer as many questions as you can in 60 seconds.</p>
          <Button size="lg" variant="lime" className="mt-4 w-full rounded-full" onClick={start}>Start</Button>
        </div>
      )}
      {!running && seconds === 0 && (
        <div className="space-y-4">
          <div className="hero-mesh flex flex-col items-center rounded-[2rem] p-6 text-center">
            <Ring value={answered ? (score / answered) * 100 : 0} label="Speed round score" sub="correct" size={140} tone="lime" />
            <p className="mt-4 text-xl font-extrabold tabular-nums">{score}/{answered}</p>
            <p className="hero-dim mt-1 font-semibold">Time is up. Good speed.</p>
          </div>
          <Button size="lg" variant="lime" className="w-full rounded-full" onClick={start}>Play again</Button>
          <Button variant="outline" className="w-full rounded-full" onClick={() => nav(tabRoute("practice"))}>
            Back to practice
          </Button>
        </div>
      )}
      {running && (
        <div className="space-y-4">
          <p className="flex gap-2 text-sm font-bold tabular-nums">
            <span className="rounded-full bg-success-bg px-3 py-1 text-success">Score {score}</span>
            <span className="rounded-full bg-secondary px-3 py-1 text-muted-foreground">Answered {answered}</span>
          </p>
          <h2 className="whitespace-pre-wrap text-[1.3rem] font-bold leading-snug tracking-tight">{q.question}</h2>
          <div className="space-y-2.5">
            {p.options.map((o, i) => (
              <motion.button key={i} onClick={() => pick(i)} whileTap={{ scale: 0.98 }}
                animate={picked === i && !o.correct ? { x: [0, -7, 7, -5, 5, 0] } : { x: 0 }}
                transition={{ duration: 0.35 }}
                className={`card-shadow flex min-h-16 w-full items-center gap-3 rounded-3xl border-2 bg-card px-4 py-4 text-left font-medium transition-colors ${
                  picked !== null && o.correct ? "border-success bg-success-bg"
                  : picked === i ? "border-destructive bg-destructive-bg" : "border-border/70 hover:border-primary/45"}`}>
                <span className="flex-1 leading-snug [overflow-wrap:anywhere]">{o.text}</span>
                {picked !== null && o.correct && <Check className="size-5 text-success" />}
                {picked === i && !o.correct && <X className="size-5 text-destructive" />}
              </motion.button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
