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
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      <span>Chapter {ch} · {CHAPTERS[ch]}</span>
      <span aria-hidden>·</span>
      <span>Q{q.num}{q.variant ? " (alt)" : ""}</span>
      {right && <span className="ml-auto font-medium text-foreground">{right}</span>}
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
        <h2 className="mt-2 whitespace-pre-wrap text-lg font-medium leading-relaxed">{q.question}</h2>
        {q.type === "choice" && p.need > 1 && (
          <Badge variant="outline" className="mt-2">Choose {p.need} answers</Badge>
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
                onClick={() => onSelect(i)} whileTap={{ scale: 0.995 }}
                aria-pressed={isSel}
                className={cn(
                  "flex w-full items-start gap-3 rounded-lg border bg-card px-4 py-3.5 text-left transition-colors",
                  "min-h-14",
                  state === "idle" && "hover:border-primary/50",
                  state === "selected" && "border-primary bg-accent ring-1 ring-primary",
                  state === "correct" && "border-success bg-success-bg",
                  state === "wrong" && "border-destructive bg-destructive-bg",
                  state === "dim" && "opacity-60")}>
                <span className={cn(
                  "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border text-sm font-semibold",
                  state === "selected" && "border-primary bg-primary text-primary-foreground",
                  state === "correct" && "border-success bg-success text-white",
                  state === "wrong" && "border-destructive bg-destructive text-white")}>
                  {state === "correct" ? <Check className="size-4" />
                    : state === "wrong" ? <X className="size-4" /> : LETTERS[i]}
                </span>
                <span className="min-w-0 flex-1">
                  {o.image && <img src={imgUrl(o.image)} alt="" className="mb-2 max-h-40 rounded border bg-white" />}
                  <span className="[overflow-wrap:anywhere]">{o.text}</span>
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
                <Button variant={selfMark === true ? "default" : "outline"} className="flex-1"
                  onClick={() => onSelfMark(true)} disabled={revealed}>
                  <Check /> I got it right
                </Button>
                <Button variant={selfMark === false ? "destructive" : "outline"} className="flex-1"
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
          <div key={desc} className={cn("rounded-lg border bg-card p-4",
            ok && "border-success bg-success-bg", bad && "border-destructive bg-destructive-bg")}>
            <p className="font-medium">{desc}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {p.answers.map((a) => (
                <button key={a} type="button" disabled={disabled || revealed}
                  onClick={() => onAssign(desc, a)} aria-pressed={chosen === a}
                  className={cn(
                    "min-h-11 rounded-full border px-4 py-2 text-sm font-medium transition-colors",
                    chosen === a
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card hover:border-primary/50",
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
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
      className={cn("rounded-lg border p-4",
        correct ? "border-success/40 bg-success-bg" : "border-destructive/40 bg-destructive-bg")}>
      <p className="flex items-center gap-2 font-semibold">
        {correct ? <Check className="size-5 text-success" /> : <X className="size-5 text-destructive" />}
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
      <Button variant="outline" onClick={onShow} className="w-full sm:w-auto">
        <Lightbulb /> I need a hint
      </Button>
    );
  return (
    <div className="rounded-lg bg-secondary p-4">
      <p className="flex items-center gap-2 font-medium"><Lightbulb className="size-5" /> Hint</p>
      <RichText text={hint.hint} className="mt-1" />
    </div>
  );
}

export { Flag };
