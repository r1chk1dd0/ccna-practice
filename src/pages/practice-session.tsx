import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Home, PartyPopper, RotateCcw, Target, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { QuestionBody, Feedback, HintButton } from "@/components/question";
import { AiBox } from "@/components/ai-box";
import { Exhibit, RichText, Ring, celebrate } from "@/components/shared";
import { useStore } from "@/lib/store";
import {
  prepare, scorePrepared, correctAnswerText, yourAnswerText, type Prepared,
} from "@/lib/logic";
import { CHAPTERS, chapterOf, qkey, PASS_MARK, type Question } from "@/lib/types";
import { shuffle } from "@/lib/utils";

interface Result { p: Prepared; correct: boolean; selected: Set<number>; assignments: Record<string, string> }

export function PracticeSession({ title, questions, onExit, onDone, exitLabel = "Exit" }: {
  title: string;
  questions: Question[];
  onExit: () => void;
  onDone?: (score: number, total: number) => void;
  exitLabel?: string;
}) {
  const { recordAnswer, data } = useStore();
  const items = useMemo(() => questions.map(prepare), [questions]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const [selfMark, setSelfMark] = useState<boolean | null>(null);
  const [hintShown, setHintShown] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [finished, setFinished] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  const p = items[index];
  const last = index === items.length - 1;
  const answeredCount = results.length;
  const scoreSoFar = results.filter((r) => r.correct).length;

  const canCheck = p && (p.q.type === "choice" ? selected.size === p.need
    : p.q.type === "matching" ? Object.keys(assignments).length === p.descriptions.length
    : selfMark !== null);
  const currentCorrect = p
    ? p.q.type === "reveal" ? selfMark === true : scorePrepared(p, selected, assignments)
    : false;

  const reset = () => {
    setSelected(new Set()); setAssignments({}); setRevealed(false);
    setShowAnswer(false); setSelfMark(null); setHintShown(false);
  };
  const check = () => {
    if (!p || revealed) return;
    setRevealed(true);
    recordAnswer(p.q, currentCorrect);
    setResults((r) => [...r, { p, correct: currentCorrect, selected: new Set(selected), assignments: { ...assignments } }]);
  };
  const next = () => {
    if (last) {
      setFinished(true);
      onDone?.(scoreSoFar, items.length);
      window.scrollTo({ top: 0 });
    } else {
      setIndex(index + 1); reset();
      topRef.current?.scrollIntoView({ block: "start" });
      window.scrollTo({ top: 0 });
    }
  };

  if (!items.length)
    return (
      <div className="space-y-4">
        <p className="text-muted-foreground">No questions here yet.</p>
        <Button variant="outline" onClick={onExit}><ArrowLeft /> {exitLabel}</Button>
      </div>
    );

  useEffect(() => {
    if (finished && items.length && scoreSoFar / items.length >= PASS_MARK / 100)
      celebrate(scoreSoFar === items.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  if (finished) {
    const wrong = results.filter((r) => !r.correct);
    const pct = Math.round((scoreSoFar / items.length) * 100);
    return (
      <div className="space-y-5">
        <div className="hero-mesh relative overflow-hidden rounded-[2rem] p-6 text-center">
          <div aria-hidden className="pointer-events-none absolute -left-10 -top-14 size-40 rounded-full border-[14px] border-white/10" />
          <div className="relative flex flex-col items-center">
            <Ring value={pct} label="Score" sub="score" size={148} tone={pct >= PASS_MARK ? "lime" : "amber"} />
            <p className="mt-4 flex items-center gap-2 text-xl font-extrabold tracking-tight">
              {pct === 100 ? <><PartyPopper className="size-6 text-lime" /> Perfect score</>
                : pct >= PASS_MARK ? "Great work" : "Good effort"}
            </p>
            <p className="hero-dim mt-1 font-semibold tabular-nums">
              {scoreSoFar} of {items.length} correct · {title} complete
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-2.5">
          {wrong.length > 0 && (
            <RetryButton wrong={wrong.map((r) => r.p.q)} title={title} onExit={onExit} />
          )}
          <Button size="lg" variant={wrong.length ? "outline" : "default"} className="rounded-full" onClick={onExit}>
            <CheckCircle2 /> Continue
          </Button>
        </div>
        {wrong.length > 0 ? (
          <section className="space-y-3">
            <h2 className="text-xl font-extrabold tracking-tight">Review your mistakes</h2>
            {wrong.map((r, i) => <ReviewItem key={i} r={r} />)}
          </section>
        ) : (
          <p className="card-shadow flex items-center justify-center gap-2 rounded-3xl border border-success/40 bg-success-bg px-5 py-8 text-center font-bold text-success">
            <CheckCircle2 className="size-6" /> No mistakes in this session. Excellent work.
          </p>
        )}
        <Button variant="outline" className="w-full rounded-full" onClick={onExit}><Home /> Back</Button>
      </div>
    );
  }

  const aiContext = (answered: boolean) => ({
    chapter: `Chapter ${chapterOf(p.q)} · ${CHAPTERS[chapterOf(p.q)] || ""}`,
    topic: p.q.topic || "",
    question: p.q.question || "",
    options: p.q.type === "choice" ? p.q.options.map((o) => o.text) : [],
    ...(answered ? {
      correctAnswer: correctAnswerText(p),
      yourAnswer: yourAnswerText(p, selected, assignments),
      explanation: p.q.explanation || "",
    } : {}),
  });

  return (
    <div ref={topRef} className="space-y-5">
      <div className="flex items-center gap-3">
        <Button variant="secondary" size="icon" onClick={onExit} aria-label={exitLabel}>
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-extrabold tracking-tight">{title}</p>
          <p className="text-sm font-medium tabular-nums text-muted-foreground">
            Question {index + 1} of {items.length}
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-success-bg px-3 py-1.5 text-sm font-extrabold tabular-nums text-success">
          <Check className="size-4" strokeWidth={3} /> {scoreSoFar}/{answeredCount}
        </span>
      </div>
      <Progress value={((index + (revealed ? 1 : 0)) / items.length) * 100} />

      <AnimatePresence mode="wait">
        <motion.div key={index} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.18 }} className="space-y-5">
          <QuestionBody p={p} selected={selected}
            onSelect={(i) => setSelected((prev) => {
              const nextSet = new Set(prev);
              if (p.need === 1) return new Set([i]);
              if (nextSet.has(i)) nextSet.delete(i);
              else if (nextSet.size < p.need) nextSet.add(i);
              return nextSet;
            })}
            assignments={assignments}
            onAssign={(d, a) => setAssignments((prev) => ({ ...prev, [d]: a }))}
            revealed={revealed} showAnswer={showAnswer} selfMark={selfMark}
            onSelfMark={setSelfMark} />

          {!revealed && p.q.type === "reveal" && !showAnswer && (
            <Button size="lg" className="w-full rounded-full" onClick={() => setShowAnswer(true)}>
              Show answer
            </Button>
          )}
          {!revealed && <HintButton q={p.q} shown={hintShown} onShow={() => setHintShown(true)} />}
          {!revealed && <AiBox mode="hint" context={aiContext(false)} />}

          {!revealed ? (
            <motion.div whileTap={canCheck ? { scale: 0.98 } : undefined}>
              <Button size="lg" className="w-full rounded-full" disabled={!canCheck} onClick={check}>
                Check answer
              </Button>
            </motion.div>
          ) : (
            <div className="space-y-4">
              <Feedback p={p} correct={currentCorrect} />
              <AiBox mode="explain" context={aiContext(true)}
                explainLabel={currentCorrect ? "Explain more simply" : "Why is my answer wrong?"}
                cacheKey={`${qkey(p.q)}|${yourAnswerText(p, selected, assignments)}`} />
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.12 }} whileTap={{ scale: 0.98 }}>
                <Button size="lg" variant="lime" className="group w-full rounded-full" onClick={next}>
                  {last ? "See summary" : "Next question"}
                  <ArrowRight className="transition-transform group-hover:translate-x-1" />
                </Button>
              </motion.div>
            </div>
          )}
          {data && <span className="hidden">{data.questions.length}</span>}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function RetryButton({ wrong, title, onExit }: { wrong: Question[]; title: string; onExit: () => void }) {
  const [retry, setRetry] = useState(false);
  if (retry)
    return (
      <div className="fixed inset-0 z-40 overflow-y-auto bg-background">
        <div className="mx-auto w-full max-w-2xl px-4 py-6 pb-16">
          <PracticeSession title="My mistakes" questions={shuffle(wrong)} onExit={onExit} />
        </div>
      </div>
    );
  return (
    <Button size="lg" className="rounded-full" onClick={() => setRetry(true)}>
      <Target /> Practise these {wrong.length} again
    </Button>
  );
}

export function ReviewItem({ r }: { r: Result }) {
  const { data } = useStore();
  const hint = data?.hints[qkey(r.p.q)];
  return (
    <article className="card-shadow space-y-3 rounded-3xl border border-border/70 bg-card p-5">
      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-muted-foreground">
        <span>Q{r.p.q.num} · Chapter {chapterOf(r.p.q)}</span>
        <span className={`ml-auto flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold ${
          r.correct ? "bg-success-bg text-success" : "bg-destructive-bg text-destructive"}`}>
          {r.correct ? <Check className="size-3.5" strokeWidth={3} /> : <X className="size-3.5" strokeWidth={3} />}
          {r.correct ? "Correct" : "Wrong"}
        </span>
      </p>
      <p className="whitespace-pre-wrap font-bold leading-snug">{r.p.q.question}</p>
      <Exhibit q={r.p.q} />
      <p className="whitespace-pre-wrap text-sm">
        <span className="font-medium">Your answer:</span>{" "}
        {yourAnswerText(r.p, r.selected, r.assignments) || "(no answer)"}
      </p>
      {!r.correct && (
        <p className="whitespace-pre-wrap text-sm">
          <span className="font-medium">Correct answer:</span> {correctAnswerText(r.p)}
        </p>
      )}
      {hint?.simple && <RichText text={hint.simple} className="text-sm" />}
    </article>
  );
}
export { RotateCcw };
