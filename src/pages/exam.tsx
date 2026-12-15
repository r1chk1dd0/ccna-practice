import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardList, Flag, Home, LayoutGrid, PartyPopper, Target, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { PageTitle, Ring, celebrate, SectionTitle, IconTile } from "@/components/shared";
import { QuestionBody } from "@/components/question";
import { Leaderboard } from "@/components/leaderboard";
import { ReviewItem } from "./practice-session";
import { useStore } from "@/lib/store";
import { prepare, scorePrepared, mockGate, type Prepared } from "@/lib/logic";
import { CHAPTERS, chapterOf, PASS_MARK, SECONDS_PER_QUESTION, type ExamRecord } from "@/lib/types";
import { shuffle, fmtTime, cn } from "@/lib/utils";
import { tabRoute, type Navigate } from "@/lib/nav";

export function ExamPage({ nav }: { nav: Navigate }) {
  const { data, exams } = useStore();
  const [count, setCount] = useState(40);
  if (!data) return null;
  const gate = mockGate(exams);
  return (
    <div className="space-y-6">
      <PageTitle title="Mock exam" sub="Timed like the real test. No help during the exam." />
      <div className="hero-mesh relative overflow-hidden rounded-[2rem] p-5 sm:p-6">
        <div aria-hidden className="pointer-events-none absolute -right-12 -top-16 size-44 rounded-full border-[14px] border-white/10" />
        <div className="relative space-y-4">
          <div className="flex items-center gap-3.5">
            <span className="flex size-13 shrink-0 items-center justify-center rounded-[1.1rem] bg-white/15 backdrop-blur-sm">
              <ClipboardList className="size-6" />
            </span>
            <div>
              <p className="text-lg font-extrabold tracking-tight">Choose your exam</p>
              <p className="hero-dim flex items-center gap-1.5 text-sm font-medium">
                <Timer className="size-4" />
                {fmtTime(count * SECONDS_PER_QUESTION)} · {SECONDS_PER_QUESTION}s per question · pass {PASS_MARK}%
              </p>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2" role="group" aria-label="Exam length">
            {[20, 40, 60, 100].map((n) => (
              <button key={n} onClick={() => setCount(n)} aria-pressed={count === n}
                className={`min-h-14 rounded-2xl px-1 py-2 transition-all active:scale-95 ${
                  count === n ? "bg-lime text-ink shadow-lg" : "bg-white/15 text-white hover:bg-white/25"}`}>
                <span className="block text-lg font-extrabold tabular-nums leading-none">{n}</span>
                <span className="mt-1 block text-[0.65rem] font-bold uppercase tracking-wide opacity-80">questions</span>
              </button>
            ))}
          </div>
          <motion.div whileTap={{ scale: 0.98 }}>
            <Button size="lg" variant="lime" className="group w-full rounded-full" onClick={() => nav({ name: "examRun", count })}>
              Start mock exam <ArrowRight className="transition-transform group-hover:translate-x-1" />
            </Button>
          </motion.div>
          <p className="hero-dim text-sm font-medium">
            {gate.passed
              ? "Exam gate passed. You are ready for the real exam."
              : `Exam gate: pass 2 mock exams with 85% or more. One must have 60 questions or more. You have ${gate.qualifying}/2${gate.has60 ? " and the 60-question exam is done." : "."}`}
          </p>
        </div>
      </div>
      <Leaderboard />
      <section className="space-y-3">
        <SectionTitle>Your past exams</SectionTitle>
        {exams.length === 0 ? (
          <p className="text-muted-foreground">No mock exams yet — your results will appear here.</p>
        ) : (
          <div className="card-shadow divide-y divide-border/60 rounded-3xl border border-border/70 bg-card px-4">
            {exams.slice(0, 15).map((e, i) => {
              const pct = Math.round((e.score / e.total) * 100);
              return (
                <div key={i} className="flex items-center gap-3 py-3.5">
                  <span className="flex-1">
                    <span className="block font-extrabold tabular-nums">{e.score}/{e.total} · {pct}%</span>
                    <span className="block text-sm text-muted-foreground">
                      {new Date(e.taken_at).toLocaleDateString(undefined,
                        { day: "numeric", month: "short" })} · {fmtTime(e.duration_s)}
                    </span>
                  </span>
                  <Badge variant={pct >= PASS_MARK ? "success" : "destructive"}>
                    {pct >= PASS_MARK ? "Pass" : "Below pass"}
                  </Badge>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

interface AnswerState { selected: Set<number>; assignments: Record<string, string>; flagged: boolean }

export function ExamRunPage({ count, nav }: { count: number; nav: Navigate }) {
  const { data, recordAnswer, recordExam } = useStore();
  const items = useMemo(
    () => shuffle((data?.questions || []).filter((q) => q.type !== "reveal"))
      .slice(0, count).map(prepare),
    [data, count]);
  const [answers, setAnswers] = useState<AnswerState[]>(
    () => items.map(() => ({ selected: new Set(), assignments: {}, flagged: false })));
  const [index, setIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(count * SECONDS_PER_QUESTION);
  const [showGrid, setShowGrid] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<{ record: ExamRecord; results: { p: Prepared; correct: boolean; selected: Set<number>; assignments: Record<string, string> }[] } | null>(null);
  const startedAt = useRef(Date.now());
  const submitted = useRef(false);

  const submit = () => {
    if (submitted.current || !items.length) return;
    submitted.current = true;
    const breakdown: ExamRecord["breakdown"] = {};
    let score = 0;
    const results = items.map((p, i) => {
      const correct = scorePrepared(p, answers[i].selected, answers[i].assignments);
      if (correct) score += 1;
      const ch = String(chapterOf(p.q));
      breakdown[ch] = breakdown[ch] || { total: 0, correct: 0 };
      breakdown[ch].total += 1;
      if (correct) breakdown[ch].correct += 1;
      recordAnswer(p.q, correct);
      return { p, correct, selected: answers[i].selected, assignments: answers[i].assignments };
    });
    const record: ExamRecord = {
      taken_at: new Date().toISOString(), total: items.length, score,
      duration_s: Math.round((Date.now() - startedAt.current) / 1000), breakdown,
    };
    void recordExam(record);
    if (items.length && score / items.length >= PASS_MARK / 100)
      setTimeout(() => celebrate(score === items.length), 350);
    setResult({ record, results });
    window.scrollTo({ top: 0 });
  };
  const submitRef = useRef(submit);
  submitRef.current = submit;

  useEffect(() => {
    if (result) return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) { window.clearInterval(id); submitRef.current(); return 0; }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [result]);

  if (!data || !items.length) return null;

  if (result) {
    const { record, results } = result;
    const pct = Math.round((record.score / record.total) * 100);
    const wrong = results.filter((r) => !r.correct);
    return (
      <div className="space-y-5">
        <div className="hero-mesh relative overflow-hidden rounded-[2rem] p-6 text-center">
          <div aria-hidden className="pointer-events-none absolute -left-10 -top-14 size-40 rounded-full border-[14px] border-white/10" />
          <div className="relative flex flex-col items-center">
            <Ring value={pct} label="Exam score" sub="score" size={152} tone={pct >= PASS_MARK ? "lime" : "amber"} />
            <p className="mt-4 flex items-center gap-2 text-xl font-extrabold tracking-tight">
              {pct >= PASS_MARK
                ? <><PartyPopper className="size-6 text-lime" /> PASS — well done</>
                : `Below the ${PASS_MARK}% pass mark`}
            </p>
            <p className="hero-dim mt-1 font-semibold tabular-nums">
              {record.score} of {record.total} correct · time {fmtTime(record.duration_s)} of {fmtTime(record.total * SECONDS_PER_QUESTION)}
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-2.5">
          {wrong.length > 0 && (
            <Button size="lg" className="rounded-full" onClick={() => nav({ name: "mistakes" })}>
              <Target /> Practise my {wrong.length} mistakes
            </Button>
          )}
          <Button size="lg" variant={wrong.length ? "outline" : "default"}
            className="rounded-full" onClick={() => nav(tabRoute("exam"))}>
            Take another mock
          </Button>
          <Button variant="outline" className="w-full rounded-full" onClick={() => nav(tabRoute("home"))}>
            <Home /> Home
          </Button>
        </div>
        <Card>
          <CardContent className="space-y-3 p-5">
            <h2 className="text-xl font-extrabold tracking-tight">Chapter breakdown</h2>
            {Object.keys(record.breakdown).sort((a, b) => Number(a) - Number(b)).map((ch) => {
              const b = record.breakdown[ch];
              const p = Math.round((b.correct / b.total) * 100);
              return (
                <div key={ch}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span>Ch {ch} · {CHAPTERS[Number(ch)]}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{b.correct}/{b.total} · {p}%</span>
                  </div>
                  <Progress value={p} className="mt-1.5" tone={p >= 80 ? "success" : p >= 60 ? "brand" : "amber"} />
                </div>
              );
            })}
          </CardContent>
        </Card>
        <section className="space-y-3">
          <SectionTitle>Review every question</SectionTitle>
          {results.map((r, i) => <ReviewItem key={i} r={r} />)}
        </section>
        <Button variant="outline" className="w-full rounded-full" onClick={() => nav(tabRoute("exam"))}>
          Back to exams
        </Button>
      </div>
    );
  }

  const p = items[index];
  const a = answers[index];
  const answered = (x: AnswerState, item: Prepared) =>
    item.q.type === "choice" ? x.selected.size > 0
    : Object.keys(x.assignments).length === item.descriptions.length;
  const answeredCount = answers.filter((x, i) => answered(x, items[i])).length;
  const unanswered = items.length - answeredCount;
  const flaggedCount = answers.filter((x) => x.flagged).length;

  const update = (patch: Partial<AnswerState>) =>
    setAnswers((prev) => prev.map((x, i) => i === index ? { ...x, ...patch } : x));

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Button variant="secondary" size="sm" className="rounded-full" onClick={() => {
          if (window.confirm("Leave the exam? Your answers in this attempt will be lost."))
            nav(tabRoute("exam"));
        }}>
          <ArrowLeft /> Exit
        </Button>
        <span className="flex-1 text-center text-sm font-bold tabular-nums text-muted-foreground">
          Question {index + 1} of {items.length} · {answeredCount} answered
        </span>
        <motion.span
          animate={secondsLeft <= 60 ? { scale: [1, 1.08, 1] } : { scale: 1 }}
          transition={{ repeat: secondsLeft <= 60 ? Infinity : 0, duration: 1 }}
          className={cn("flex items-center gap-1.5 rounded-full px-3.5 py-2 font-extrabold tabular-nums",
            secondsLeft <= 300 ? "bg-destructive text-white shadow-lg" : "bg-ink text-lime")}>
          <Timer className="size-4" /> {fmtTime(secondsLeft)}
        </motion.span>
      </div>
      <Progress value={(answeredCount / items.length) * 100} />

      <AnimatePresence mode="wait">
        <motion.div key={index} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.18 }} className="space-y-5">
          <QuestionBody p={p} selected={a.selected}
            onSelect={(i) => {
              const nextSet = new Set(a.selected);
              if (p.need === 1) { update({ selected: new Set([i]) }); return; }
              if (nextSet.has(i)) nextSet.delete(i);
              else if (nextSet.size < p.need) nextSet.add(i);
              update({ selected: nextSet });
            }}
            assignments={a.assignments}
            onAssign={(d, ans) => update({ assignments: { ...a.assignments, [d]: ans } })}
            revealed={false} showAnswer={false} selfMark={null} onSelfMark={() => {}} />
        </motion.div>
      </AnimatePresence>

      <div className="flex flex-wrap gap-2.5">
        <Button variant="outline" className="flex-1 rounded-full" disabled={index === 0}
          onClick={() => setIndex(index - 1)}>
          <ArrowLeft /> Previous
        </Button>
        <Button variant={a.flagged ? "default" : "outline"} className="flex-1 rounded-full"
          onClick={() => update({ flagged: !a.flagged })}>
          <Flag /> {a.flagged ? "Flagged" : "Flag"}
        </Button>
        <Button variant="outline" className="flex-1 rounded-full" disabled={index === items.length - 1}
          onClick={() => setIndex(index + 1)}>
          Next <ArrowRight />
        </Button>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Button variant="secondary" className="flex-1 rounded-full" onClick={() => setShowGrid(!showGrid)}>
          <LayoutGrid /> {showGrid ? "Hide" : "Show"} question grid
        </Button>
        <Button className="flex-1 rounded-full" onClick={() => setConfirming(true)}>
          <CheckCircle2 /> Submit exam
        </Button>
      </div>
      {showGrid && (
        <Card><CardContent className="space-y-3 p-4">
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">
            {items.map((item, i) => (
              <motion.button key={i} onClick={() => setIndex(i)} whileTap={{ scale: 0.92 }}
                className={cn("relative min-h-12 rounded-2xl border-2 text-sm font-extrabold tabular-nums transition-colors",
                  answered(answers[i], item)
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-secondary/60 text-muted-foreground",
                  i === index && "ring-4 ring-primary/30")}>
                {i + 1}
                {answers[i].flagged && (
                  <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-amber text-ink">
                    <Flag className="size-2.5" strokeWidth={3} />
                  </span>
                )}
              </motion.button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">Filled = answered · dot = flagged for review.</p>
        </CardContent></Card>
      )}
      {confirming && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
          onClick={() => setConfirming(false)}>
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
            className="pop-shadow w-full max-w-md rounded-[2rem] bg-card p-6" onClick={(e) => e.stopPropagation()}
            role="dialog" aria-label="Submit exam">
            <h2 className="text-xl font-extrabold tracking-tight">Submit exam?</h2>
            <p className="mt-1 text-muted-foreground">
              {unanswered ? `${unanswered} question${unanswered === 1 ? " is" : "s are"} unanswered. ` : "All questions answered. "}
              {flaggedCount ? `${flaggedCount} flagged for review. ` : ""}
              You can't change answers after submitting.
            </p>
            <div className="mt-4 flex gap-2.5">
              <Button variant="outline" className="flex-1 rounded-full" onClick={() => setConfirming(false)}>
                Keep going
              </Button>
              <Button className="flex-1 rounded-full" onClick={submit}>Submit</Button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
