import { motion } from "framer-motion";
import {
  ArrowRight, BookOpen, CheckCircle2, ClipboardList, Crosshair, FlaskConical,
  Flame, Sparkles, Target, Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Leaderboard } from "@/components/leaderboard";
import { IconTile, Ring, SectionTitle } from "@/components/shared";
import { useStore, todayKey } from "@/lib/store";
import { readiness, nextStep, mistakesPool } from "@/lib/logic";
import { tabRoute, type Navigate } from "@/lib/nav";
import { cn } from "@/lib/utils";

const fadeUp = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
};

export function HomePage({ nav }: { nav: Navigate }) {
  const { data, stats, exams, labProgress, roadmap, daily, username } = useStore();
  if (!data) return null;
  const r = readiness(data, stats, exams, labProgress, roadmap);
  const step = nextStep(data, stats, exams, labProgress, roadmap);
  const today = daily[todayKey()] || 0;
  const goal = roadmap.dailyGoal || 20;
  const mistakes = mistakesPool(data, stats).length;

  // streak: consecutive days (ending today or yesterday) with any activity
  let streak = 0;
  const day = new Date();
  if (!daily[todayKey()]) day.setDate(day.getDate() - 1);
  for (;;) {
    const k = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    if ((daily[k] || 0) > 0) { streak += 1; day.setDate(day.getDate() - 1); }
    else break;
  }

  const goStep = () => {
    if (step.kind === "lesson") nav({ name: "lesson", chapter: step.chapter });
    else if (step.kind === "chapter") nav({ name: "chapter", chapter: step.chapter });
    else if (step.kind === "mistakes") nav({ name: "mistakes" });
    else nav({ name: "examRun", count: step.count });
  };

  const heroStats = [
    { label: "Chapters", value: `${r.chaptersMastered}/17` },
    { label: "Labs", value: `${r.labsDone}/5` },
    { label: "Best mock", value: r.bestMock === null ? "—" : `${Math.round(r.bestMock)}%` },
  ];

  return (
    <div className="space-y-7">
      <motion.header {...fadeUp} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
        <p className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-primary">
          <Sparkles className="size-4" /> Keep going
        </p>
        <h1 className="mt-1 text-[2rem] font-extrabold leading-tight tracking-tight">
          {username ? <>Hello, <span className="text-gradient">{username}</span></> : "Hello"}
        </h1>
        <p className="mt-1 text-muted-foreground">One small step today is enough.</p>
      </motion.header>

      {/* ── readiness hero ─────────────────────────────────────────── */}
      <motion.section {...fadeUp} transition={{ duration: 0.4, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
        className="hero-mesh relative overflow-hidden rounded-[2rem] p-5 sm:p-6">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-14 size-44 rounded-full border-[14px] border-white/10" />
        <div aria-hidden className="pointer-events-none absolute -bottom-16 right-24 size-32 rounded-full bg-white/10 blur-xl" />
        <div className="relative flex flex-wrap items-center gap-5">
          <Ring value={r.pct} label="Exam readiness" sub="ready" size={136} />
          <div className="min-w-44 flex-1">
            <p className="hero-dim text-sm font-bold uppercase tracking-wider">Exam readiness</p>
            <p className="mt-1 text-lg font-bold leading-snug">
              {r.pct >= 100 ? "You are exam ready."
                : r.pct >= 70 ? "Nearly there. Keep pushing."
                : r.pct >= 35 ? "Good progress. Stay with it."
                : "Every expert started here."}
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {heroStats.map((s) => (
                <div key={s.label} className="rounded-2xl bg-white/12 px-2.5 py-2 text-center backdrop-blur-sm">
                  <p className="text-base font-extrabold tabular-nums">{s.value}</p>
                  <p className="hero-dim text-[0.68rem] font-semibold uppercase tracking-wide">{s.label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="relative mt-5 rounded-3xl bg-white/12 p-4 backdrop-blur-sm">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <p className="flex items-center gap-1.5 font-bold">
              <Flame className={cn("size-5", streak > 0 ? "text-amber" : "hero-dim")} />
              {streak > 0 ? `${streak} day streak` : "Start a streak today"}
            </p>
            <p className="hero-dim ml-auto text-sm font-semibold tabular-nums">
              Today {today}/{goal} questions
            </p>
          </div>
          <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-black/25">
            <motion.div className="h-full rounded-full bg-lime"
              initial={{ width: 0 }}
              animate={{ width: `${Math.min(100, (today / goal) * 100)}%` }}
              transition={{ type: "spring", stiffness: 80, damping: 20, delay: 0.25 }} />
          </div>
          {today >= goal && (
            <p className="mt-2 flex items-center gap-1.5 text-sm font-bold text-lime">
              <CheckCircle2 className="size-4" /> Daily goal done. Well done.
            </p>
          )}
        </div>
      </motion.section>

      {/* ── next step ──────────────────────────────────────────────── */}
      <motion.section {...fadeUp} transition={{ duration: 0.4, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
        className="space-y-3">
        <SectionTitle>Your next step</SectionTitle>
        <div className="card-shadow rounded-[2rem] border border-border/70 bg-card p-5">
          <div className="flex items-start gap-3.5">
            <IconTile icon={Crosshair} tone="violet" className="size-13 rounded-[1.1rem]" />
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-lg font-bold leading-snug tracking-tight">{step.title}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{step.sub}</p>
            </div>
          </div>
          <motion.div whileTap={{ scale: 0.98 }} className="mt-4">
            <Button size="lg" className="group w-full rounded-full" onClick={goStep}>
              Continue
              <ArrowRight className="transition-transform group-hover:translate-x-1" />
            </Button>
          </motion.div>
        </div>
      </motion.section>

      {mistakes > 0 && (
        <motion.button {...fadeUp} transition={{ duration: 0.4, delay: 0.16 }}
          whileTap={{ scale: 0.98 }} onClick={() => nav({ name: "mistakes" })}
          className="card-shadow flex w-full items-center gap-3.5 rounded-[2rem] border border-amber/40 bg-amber/10 p-4 text-left">
          <IconTile icon={Target} tone="amber" />
          <span className="flex-1">
            <span className="block font-bold">My mistakes</span>
            <span className="block text-sm text-muted-foreground">
              {mistakes} question{mistakes === 1 ? "" : "s"} to fix — fixing these is the fastest way up.
            </span>
          </span>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-card">
            <ArrowRight className="size-5" />
          </span>
        </motion.button>
      )}

      {/* ── explore tiles ──────────────────────────────────────────── */}
      <motion.section {...fadeUp} transition={{ duration: 0.4, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="space-y-3">
        <SectionTitle>Explore</SectionTitle>
        <div className="grid grid-cols-2 gap-3">
          {[
            { icon: BookOpen, label: "Learn", sub: "Lessons and chapters", tab: "learn" as const, tone: "sky" as const },
            { icon: Target, label: "Practice", sub: "Mixed questions", tab: "practice" as const, tone: "violet" as const },
            { icon: FlaskConical, label: "Labs", sub: "Packet Tracer work", tab: "labs" as const, tone: "lime" as const },
            { icon: ClipboardList, label: "Mock exam", sub: "Timed, like the real test", tab: "exam" as const, tone: "pink" as const },
          ].map((x, i) => (
            <motion.button key={x.label} onClick={() => nav(tabRoute(x.tab))}
              initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.22 + i * 0.06, ease: [0.22, 1, 0.36, 1] }}
              whileHover={{ y: -3 }} whileTap={{ scale: 0.97 }}
              className="card-shadow rounded-[1.75rem] border border-border/70 bg-card p-4 text-left">
              <IconTile icon={x.icon} tone={x.tone} className="size-13 rounded-[1.1rem]" />
              <span className="mt-3 block text-[1.05rem] font-bold tracking-tight">{x.label}</span>
              <span className="block text-sm text-muted-foreground">{x.sub}</span>
            </motion.button>
          ))}
        </div>
      </motion.section>

      <motion.div {...fadeUp} transition={{ duration: 0.4, delay: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="space-y-3">
        <Leaderboard compact />
        <button onClick={() => nav({ name: "leaderboard" })}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full font-bold text-primary active:scale-[0.98]">
          <Trophy className="size-5 text-amber-ink" /> See the full leaderboard
        </button>
      </motion.div>
    </div>
  );
}
