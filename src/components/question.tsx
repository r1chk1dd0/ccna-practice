import { motion } from "framer-motion";
import { Check, X, Flag, Lightbulb } from "lucide-react";
import { cn } from "@/lib/utils";
import { CHAPTERS, chapterOf, imgUrl, qkey, type Question } from "@/lib/types";
import type { Prepared } from "@/lib/logic";
import { Exhibit, RichText } from "./shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/store";

const LETTERS = "ABCDEFGH";

export function QuestionHead({ q, right }: { q: Question; right?: string }) {
  const ch = chapterOf(q);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="secondary">Chapter {ch} · {CHAPTERS[ch]}</Badge>
      <Badge variant="outline">Q{q.num}{q.variant ? " (alt)" : ""}</Badge>
      {right && <span className="ml-auto text-sm font-bold tabular-nums">{right}</span>}
    </div>
  );
}

export function QuestionBody({ p, selected, onSelect, assignments, onAssign,
  revealed, showAnswer, selfMark, onSelfMark, disabled }: {
  p: Prepared;
  selected: Set<number>;
  onSelect: (i: number) => void;
  assignments: Record<string, string>;
  onAssign: (desc: string, answer: string) => void;
  revealed: boolean;          // practice: feedback shown
  showAnswer: boolean;        // reveal type: answer shown
  selfMark: boolean | null;
  onSelfMark: (ok: boolean) => void;
  disabled?: boolean;
}) {
  const q = p.q;
  return (
    <div className="space-y-5">
      <div>
        <QuestionHead q={q} />
        <h2 className="mt-3.5 whitespace-pre-wrap text-[1.3rem] font-bold leading-snug tracking-tight">{q.question}</h2>
        {q.type === "choice" && p.need > 1 && (
          <Badge variant="amber" className="mt-3">Choose {p.need} answers</Badge>
        )}
      </div>
      {q.type !== "reveal" && <Exhibit q={q} />}

      {q.type === "choice" && (
        <div className="space-y-2.5" role="group" aria-label="Answers">
          {p.options.map((o, i) => {
            const isSel = selected.has(i);
            const state = revealed
              ? o.correct ? "correct" : isSel ? "wrong" : "dim"
              : isSel ? "selected" : "idle";
            return (
              <motion.button key={i} type="button" disabled={disabled || revealed}
                onClick={() => onSelect(i)}
                whileTap={revealed ? undefined : { scale: 0.98 }}
                animate={state === "wrong"
                  ? { x: [0, -7, 7, -5, 5, 0], scale: 1 }
                  : { x: 0, scale: state === "selected" ? 1.012 : 1 }}
                transition={state === "wrong"
                  ? { duration: 0.4 }
                  : { type: "spring", stiffness: 420, damping: 26 }}
                aria-pressed={isSel}
                className={cn(
                  "card-shadow flex w-full items-start gap-3.5 rounded-3xl border-2 bg-card px-4 py-4 text-left transition-colors duration-150",
                  "min-h-16",
                  state === "idle" && "border-border/70 hover:border-primary/45",
                  state === "selected" && "border-primary bg-accent/70 ring-4 ring-primary/15",
                  state === "correct" && "border-success bg-success-bg ring-4 ring-success/15",
                  state === "wrong" && "border-destructive bg-destructive-bg",
                  state === "dim" && "border-border/50 opacity-55")}>
                <motion.span
                  animate={state === "correct" ? { scale: [0.6, 1.25, 1] } : { scale: 1 }}
                  transition={{ type: "spring", stiffness: 420, damping: 16 }}
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold transition-colors",
                    state === "idle" && "bg-secondary text-muted-foreground",
                    state === "dim" && "bg-secondary text-muted-foreground",
                    state === "selected" && "bg-primary text-primary-foreground",
                    state === "correct" && "bg-success text-white",
                    state === "wrong" && "bg-destructive text-white")}>
                  {state === "correct" ? <Check className="size-5" strokeWidth={3} />
                    : state === "wrong" ? <X className="size-5" strokeWidth={3} /> : LETTERS[i]}
                </motion.span>
                <span className="min-w-0 flex-1">
                  {o.image && <img src={imgUrl(o.image)} alt="" className="mb-2 max-h-40 rounded border bg-white" />}
                  <span className="pt-1 font-medium leading-snug [overflow-wrap:anywhere]">{o.text}</span>
                </span>
              </motion.button>
            );
          })}
        </div>
      )}

      {q.type === "matching" && (
        <MatchingBody p={p} assignments={assignments} onAssign={onAssign}
          revealed={revealed} disabled={disabled} />
      )}

      {q.type === "reveal" && (
        <div className="space-y-4">
          <Exhibit q={q} files={showAnswer ? undefined : (q.images || []).slice(0, 1).map((i) => i.file)} />
          {q.descriptions?.length > 0 && (
            <ul className="list-disc space-y-1 pl-5">
              {q.descriptions.map((d, i) => <li key={i}>{d}</li>)}
            </ul>
          )}
          {!showAnswer ? (
            <p className="text-muted-foreground">Think of your answer first. Then show the answer and mark yourself honestly.</p>
          ) : (
            <div className="space-y-3">
              <p className="font-medium">Did you get it right?</p>
              <div className="flex flex-wrap gap-2.5">
                <Button variant={selfMark === true ? "default" : "outline"} className="flex-1 rounded-full"
                  onClick={() => onSelfMark(true)} disabled={revealed}>
                  <Check /> I got it right
                </Button>
                <Button variant={selfMark === false ? "destructive" : "outline"} className="flex-1 rounded-full"
                  onClick={() => onSelfMark(false)} disabled={revealed}>
                  <X /> I got it wrong
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function MatchingBody({ p, assignments, onAssign, revealed, disabled }: {
  p: Prepared; assignments: Record<string, string>;
  onAssign: (d: string, a: string) => void; revealed: boolean; disabled?: boolean;
}) {
  const correctFor = (desc: string) => p.q.pairs.find((x) => x.description === desc)?.answer;
  return (
    <div className="space-y-4">
      {p.descriptions.map((desc) => {
        const chosen = assignments[desc];
        const ok = revealed && chosen === correctFor(desc);
        const bad = revealed && chosen && chosen !== correctFor(desc);
        return (
          <div key={desc} className={cn("card-shadow rounded-3xl border-2 bg-card p-4",
            ok && "border-success bg-success-bg", bad && "border-destructive bg-destructive-bg",
            !ok && !bad && "border-border/70")}>
            <p className="font-bold leading-snug">{desc}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {p.answers.map((a) => (
                <button key={a} type="button" disabled={disabled || revealed}
                  onClick={() => onAssign(desc, a)} aria-pressed={chosen === a}
                  className={cn(
                    "min-h-12 rounded-full border-2 px-4 py-2 text-sm font-bold transition-all active:scale-95",
                    chosen === a
                      ? "btn-primary-shadow border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card hover:border-primary/45",
                    revealed && a === correctFor(desc) && "border-success bg-success text-white")}>
                  {a}
                </button>
              ))}
            </div>
            {bad && <p className="mt-2 text-sm">Correct answer: <strong>{correctFor(desc)}</strong></p>}
          </div>
        );
      })}
    </div>
  );
}

export function Feedback({ p, correct }: { p: Prepared; correct: boolean }) {
  const { data } = useStore();
  const hint = data?.hints[qkey(p.q)];
  return (
    <motion.div initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 300, damping: 26 }}
      className={cn("card-shadow rounded-3xl border-2 p-5",
        correct ? "border-success/50 bg-success-bg" : "border-destructive/40 bg-destructive-bg")}>
      <p className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight">
        <motion.span initial={{ scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 420, damping: 15, delay: 0.05 }}
          className={cn("flex size-9 items-center justify-center rounded-full text-white",
            correct ? "bg-success" : "bg-destructive")}>
          {correct ? <Check className="size-5" strokeWidth={3} /> : <X className="size-5" strokeWidth={3} />}
        </motion.span>
        {correct ? "Correct. Well done." : "Not quite."}
      </p>
      {hint?.simple && <RichText text={hint.simple} className="mt-2" />}
      {p.q.explanation && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-medium text-muted-foreground">
            Full explanation (exam words)
          </summary>
          <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{p.q.explanation}</p>
        </details>
      )}
    </motion.div>
  );
}

export function HintButton({ q, shown, onShow }: { q: Question; shown: boolean; onShow: () => void }) {
  const { data } = useStore();
  const hint = data?.hints[qkey(q)];
  if (!hint?.hint) return null;
  if (!shown)
    return (
      <Button variant="outline" onClick={onShow} className="w-full rounded-full sm:w-auto">
        <Lightbulb className="text-amber-ink" /> I need a hint
      </Button>
    );
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      className="rounded-3xl border border-amber/40 bg-amber/10 p-5">
      <p className="flex items-center gap-2 font-bold"><Lightbulb className="size-5 text-amber-ink" /> Hint</p>
      <RichText text={hint.hint} className="mt-1" />
    </motion.div>
  );
}

export { Flag };
