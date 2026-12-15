import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, Flag, Home, Target, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { PageTitle } from "@/components/shared";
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
      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Exam length">
            {[20, 40, 60, 100].map((n) => (
              <Button key={n} variant={count === n ? "default" : "outline"}
                onClick={() => setCount(n)} className="flex-1">{n} questions</Button>
            ))}
          </div>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Timer className="size-4" />
            {fmtTime(count * SECONDS_PER_QUESTION)} total · {SECONDS_PER_QUESTION} seconds per question · pass mark {PASS_MARK}%
          </p>
          <Button size="lg" className="w-full" onClick={() => nav({ name: "examRun", count })}>
            Start mock exam <ArrowRight />
          </Button>
          <p className="text-sm text-muted-foreground">
            {gate.passed
              ? "Exam gate passed. You are ready for the real exam."
              : `Exam gate: pass 2 mock exams with 85% or more. One must have 60 questions or more. You have ${gate.qualifying}/2${gate.has60 ? " and the 60-question exam is done." : "."}`}
          </p>
        </CardContent>
      </Card>
      <Leaderboard />
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Your past exams</h2>
        {exams.length === 0 ? (
          <p className="text-muted-foreground">No mock exams yet — your results will appear here.</p>
        ) : (
          <div className="divide-y rounded-lg border bg-card px-4">
            {exams.slice(0, 15).map((e, i) => {
              const pct = Math.round((e.score / e.total) * 100);
              return (
                <div key={i} className="flex items-center gap-3 py-3.5">
                  <span className="flex-1">
                    <span className="block font-medium">{e.score}/{e.total} · {pct}%</span>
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
        <div className="rounded-lg border bg-card p-6 text-center">
          <p className="text-5xl font-semibold tabular-nums">{record.score}/{record.total}</p>
          <p className={`mt-1 font-medium ${pct >= PASS_MARK ? "text-success" : "text-destructive"}`}>
            {pct}% — {pct >= PASS_MARK ? "PASS" : `below the ${PASS_MARK}% pass mark`}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Time used {fmtTime(record.duration_s)} of {fmtTime(record.total * SECONDS_PER_QUESTION)}
          </p>
        </div>
        <div className="flex flex-col gap-2.5">
          {wrong.length > 0 && (
            <Button size="lg" onClick={() => nav({ name: "mistakes" })}>
              <Target /> Practise my {wrong.length} mistakes
            </Button>
          )}
          <Button size="lg" variant={wrong.length ? "outline" : "default"}
            onClick={() => nav(tabRoute("exam"))}>
            Take another mock
          </Button>
          <Button variant="outline" className="w-full" onClick={() => nav(tabRoute("home"))}>
            <Home /> Home
          </Button>
        </div>
        <Card>
          <CardContent className="space-y-3 p-5">
            <h2 className="text-lg font-semibold">Chapter breakdown</h2>
            {Object.keys(record.breakdown).sort((a, b) => Number(a) - Number(b)).map((ch) => {
              const b = record.breakdown[ch];
              const p = Math.round((b.correct / b.total) * 100);
              return (
                <div key={ch}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span>Ch {ch} · {CHAPTERS[Number(ch)]}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{b.correct}/{b.total} · {p}%</span>
                  </div>
                  <Progress value={p} className="mt-1.5" />
                </div>
              );
            })}
          </CardContent>
        </Card>
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Review every question</h2>
          {results.map((r, i) => <ReviewItem key={i} r={r} />)}
        </section>
        <Button variant="outline" className="w-full" onClick={() => nav(tabRoute("exam"))}>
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
        <Button variant="ghost" size="sm" onClick={() => {
          if (window.confirm("Leave the exam? Your answers in this attempt will be lost."))
            nav(tabRoute("exam"));
        }}>
          <ArrowLeft /> Exit
        </Button>
        <span className="flex-1 text-center text-sm text-muted-foreground">
          Question {index + 1} of {items.length}
        </span>
        <span className={cn("rounded-full px-3 py-1 font-semibold tabular-nums",
          secondsLeft <= 300 ? "bg-destructive-bg text-destructive" : "bg-secondary")}>
          {fmtTime(secondsLeft)}
        </span>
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
        <Button variant="outline" className="flex-1" disabled={index === 0}
          onClick={() => setIndex(index - 1)}>
          <ArrowLeft /> Previous
        </Button>
        <Button variant={a.flagged ? "default" : "outline"} className="flex-1"
          onClick={() => update({ flagged: !a.flagged })}>
          <Flag /> {a.flagged ? "Flagged" : "Flag"}
        </Button>
        <Button variant="outline" className="flex-1" disabled={index === items.length - 1}
          onClick={() => setIndex(index + 1)}>
          Next <ArrowRight />
        </Button>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Button variant="secondary" className="flex-1" onClick={() => setShowGrid(!showGrid)}>
          {showGrid ? "Hide" : "Show"} question grid
        </Button>
        <Button className="flex-1" onClick={() => setConfirming(true)}>Submit exam</Button>
      </div>
      {showGrid && (
        <Card><CardContent className="space-y-3 p-4">
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">
            {items.map((item, i) => (
              <button key={i} onClick={() => setIndex(i)}
                className={cn("relative min-h-11 rounded-md border text-sm font-medium",
                  answered(answers[i], item) && "border-primary bg-accent",
                  i === index && "ring-2 ring-primary")}>
                {i + 1}
                {answers[i].flagged && (
                  <span className="absolute right-1 top-1 size-2 rounded-full bg-destructive" />
                )}
              </button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">Filled = answered · dot = flagged for review.</p>
        </CardContent></Card>
      )}
      {confirming && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
          onClick={() => setConfirming(false)}>
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-md rounded-lg bg-card p-5" onClick={(e) => e.stopPropagation()}
            role="dialog" aria-label="Submit exam">
            <h2 className="text-lg font-semibold">Submit exam?</h2>
            <p className="mt-1 text-muted-foreground">
              {unanswered ? `${unanswered} question${unanswered === 1 ? " is" : "s are"} unanswered. ` : "All questions answered. "}
              {flaggedCount ? `${flaggedCount} flagged for review. ` : ""}
              You can't change answers after submitting.
            </p>
            <div className="mt-4 flex gap-2.5">
              <Button variant="outline" className="flex-1" onClick={() => setConfirming(false)}>
                Keep going
              </Button>
              <Button className="flex-1" onClick={submit}>Submit</Button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
