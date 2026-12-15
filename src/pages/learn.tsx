import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft, ArrowRight, BookOpen, Check, ChevronRight, Layers, Lightbulb,
  ListChecks, Search, Terminal, Calculator, RotateCcw, Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PageTitle, RichText, EmptyState, IconTile, Ring, SectionTitle, celebrate } from "@/components/shared";
import { AiBox } from "@/components/ai-box";
import { PracticeSession } from "./practice-session";
import { useStore } from "@/lib/store";
import { chapterMastery, prepare, correctAnswerText } from "@/lib/logic";
import { CHAPTERS, chapterOf, type Question } from "@/lib/types";
import { shuffle } from "@/lib/utils";
import { tabRoute, type Navigate } from "@/lib/nav";

export function LearnPage({ nav }: { nav: Navigate }) {
  const { data, stats, roadmap } = useStore();
  if (!data) return null;
  return (
    <div className="space-y-6">
      <PageTitle title="Learn" sub="Follow the chapters in order. Lesson first, then practice." />
      <section className="space-y-2.5">
        {Object.keys(CHAPTERS).map((k) => {
          const ch = Number(k);
          const m = chapterMastery(ch, data, stats, roadmap);
          return (
            <motion.button key={ch} onClick={() => nav({ name: "chapter", chapter: ch })}
              initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: Math.min(ch, 10) * 0.03 }}
              whileTap={{ scale: 0.985 }}
              className="card-shadow flex w-full items-center gap-3.5 rounded-[1.75rem] border border-border/70 bg-card p-4 text-left">
              <span className="relative shrink-0 [&>div>div]:hidden">
                <Ring value={m.progress * 100} size={54} stroke={6} label={`Chapter ${ch} progress`}
                  tone={m.complete ? "success" : "brand"} trackClassName="stroke-secondary" />
                <span className="absolute inset-0 flex items-center justify-center text-sm font-extrabold tabular-nums">
                  {m.complete ? <Check className="size-5 text-success" strokeWidth={3} /> : ch}
                </span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold leading-snug">{CHAPTERS[ch]}</span>
                <span className="block text-sm text-muted-foreground">
                  {m.complete ? "Mastered — well done"
                    : m.seenUnique === 0 ? `${m.total} questions · start with the lesson`
                    : `${m.seenUnique}/${m.total} seen${m.accuracy !== null ? ` · ${Math.round(m.accuracy)}% correct` : ""}`}
                </span>
              </span>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary">
                <ChevronRight className="size-5" />
              </span>
            </motion.button>
          );
        })}
      </section>
      <section className="space-y-3">
        <SectionTitle>Tools</SectionTitle>
        <div className="space-y-2.5">
          {[
            { icon: BookOpen, label: "Key words", sub: "137 networking words in simple English", tool: "glossary" as const },
            { icon: Terminal, label: "Commands", sub: "IOS command cheat sheet", tool: "commands" as const },
            { icon: Calculator, label: "Subnetting tutor", sub: "The method, step by step", tool: "subnetting" as const },
          ].map((x) => (
            <motion.button key={x.tool} onClick={() => nav({ name: "tool", tool: x.tool })}
              whileTap={{ scale: 0.985 }}
              className="card-shadow flex w-full items-center gap-3.5 rounded-[1.75rem] border border-border/70 bg-card p-4 text-left">
              <IconTile icon={x.icon} tone={x.tool === "glossary" ? "sky" : x.tool === "commands" ? "lime" : "amber"} />
              <span className="flex-1">
                <span className="block font-bold">{x.label}</span>
                <span className="block text-sm text-muted-foreground">{x.sub}</span>
              </span>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary">
                <ChevronRight className="size-5" />
              </span>
            </motion.button>
          ))}
        </div>
      </section>
    </div>
  );
}

export function ChapterPage({ chapter, nav }: { chapter: number; nav: Navigate }) {
  const { data, stats, roadmap } = useStore();
  if (!data) return null;
  const m = chapterMastery(chapter, data, stats, roadmap);
  const lesson = data.lessons.find((l) => l.chapter === chapter);
  const steps = [
    { icon: BookOpen, label: "Lesson", sub: lesson ? `${lesson.minutes} minutes · simple English` : "Read the lesson",
      done: roadmap.lessonsRead.includes(chapter), go: () => nav({ name: "lesson", chapter }) },
    { icon: Layers, label: "Flashcards", sub: "See the question, say the answer, flip",
      done: m.seenUnique === m.total && m.total > 0, go: () => nav({ name: "flashcards", chapter }) },
    { icon: ListChecks, label: "Practice", sub: `${m.total} questions with help and explanations`,
      done: m.seenUnique === m.total && m.total > 0, go: () => nav({ name: "chapterPractice", chapter }) },
    { icon: Check, label: "Checkpoint", sub: m.checkpointBest
        ? `Best ${m.checkpointBest}% · 80% masters the chapter` : "Short test · 80% masters the chapter",
      done: m.checkpointBest >= 80, go: () => nav({ name: "checkpoint", chapter }) },
  ];
  return (
    <div className="space-y-6">
      <div>
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => nav(tabRoute("learn"))}>
          <ArrowLeft /> Learn
        </Button>
        <div className="hero-mesh relative mt-3 overflow-hidden rounded-[2rem] p-5 sm:p-6">
          <div aria-hidden className="pointer-events-none absolute -right-12 -top-16 size-44 rounded-full border-[14px] border-white/10" />
          <div className="relative flex flex-wrap items-center gap-5">
            <Ring value={m.progress * 100} label="Chapter progress" sub="done" size={112}
              tone={m.complete ? "lime" : "brand"} />
            <div className="min-w-44 flex-1">
              <p className="hero-dim text-sm font-bold uppercase tracking-wider">Chapter {chapter}</p>
              <h1 className="mt-1 text-2xl font-extrabold leading-tight tracking-tight">{CHAPTERS[chapter]}</h1>
              <p className="hero-dim mt-1.5 font-medium">
                {m.complete ? "Mastered. Well done."
                  : `${m.seenUnique}/${m.total} questions seen${m.accuracy !== null ? ` · ${Math.round(m.accuracy)}% correct` : ""}`}
              </p>
            </div>
          </div>
        </div>
      </div>
      <div className="space-y-2.5">
        {steps.map((s, i) => (
          <motion.button key={s.label} onClick={s.go}
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: i * 0.06 }} whileTap={{ scale: 0.985 }}
            className="card-shadow relative flex w-full items-center gap-3.5 rounded-[1.75rem] border border-border/70 bg-card p-4 text-left">
            {i < steps.length - 1 && (
              <span aria-hidden className="absolute left-[2.35rem] top-full h-2.5 w-0.5 -translate-x-1/2 bg-border" />
            )}
            <span className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${
              s.done ? "bg-success text-white" : "bg-accent text-primary"}`}>
              {s.done ? <Check className="size-6" strokeWidth={3} /> : <s.icon className="size-6" />}
            </span>
            <span className="flex-1">
              <span className="block font-bold">{i + 1}. {s.label}</span>
              <span className="block text-sm text-muted-foreground">{s.sub}</span>
            </span>
            {s.done
              ? <Badge variant="success">Done</Badge>
              : <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary"><ChevronRight className="size-5" /></span>}
          </motion.button>
        ))}
      </div>
      {chapter < 17 && (
        <Button variant="outline" className="w-full rounded-full"
          onClick={() => nav({ name: "chapter", chapter: chapter + 1 })}>
          Next chapter <ArrowRight />
        </Button>
      )}
    </div>
  );
}

export function LessonPage({ chapter, nav }: { chapter: number; nav: Navigate }) {
  const { data, roadmap, saveRoadmap } = useStore();
  if (!data) return null;
  const lesson = data.lessons.find((l) => l.chapter === chapter);
  if (!lesson) return <EmptyState title="No lesson for this chapter yet" />;
  const read = roadmap.lessonsRead.includes(chapter);
  const markRead = () => {
    if (!read) saveRoadmap({ ...roadmap, lessonsRead: [...roadmap.lessonsRead, chapter] });
    nav({ name: "flashcards", chapter });
  };
  return (
    <div className="space-y-6">
      <div>
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => nav({ name: "chapter", chapter })}>
          <ArrowLeft /> Chapter {chapter}
        </Button>
        <h1 className="mt-2 text-[1.9rem] font-extrabold leading-tight tracking-tight">{lesson.title}</h1>
        <p className="mt-1 text-muted-foreground">{lesson.minutes} minutes</p>
      </div>
      <RichText text={lesson.intro} className="text-lg leading-relaxed" />
      {lesson.cards.map((card, i) => (
        <motion.div key={i} initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-40px" }} transition={{ duration: 0.35 }}>
        <Card>
          <CardContent className="space-y-3 p-5 sm:p-6">
            <h2 className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-accent text-sm font-extrabold tabular-nums text-primary">{i + 1}</span>
              {card.heading}
            </h2>
            <RichText text={card.body} />
            {card.example && (
              <div className="rounded-2xl border border-sky/30 bg-sky/10 p-4">
                <p className="flex items-center gap-1.5 text-sm font-extrabold uppercase tracking-wide text-sky">
                  <Lightbulb className="size-4" /> Example
                </p>
                <RichText text={card.example} className="mt-1" />
              </div>
            )}
          </CardContent>
        </Card>
        </motion.div>
      ))}
      {lesson.remember?.length > 0 && (
        <div className="hero-mesh relative overflow-hidden rounded-[2rem] p-5 sm:p-6">
          <h2 className="relative flex items-center gap-2 text-lg font-extrabold tracking-tight">
            <Sparkles className="size-5 text-lime" /> Remember
          </h2>
          <ul className="relative mt-3 space-y-2.5">
            {lesson.remember.map((r, i) => (
              <li key={i} className="flex gap-2.5 font-medium">
                <Check className="mt-0.5 size-5 shrink-0 text-lime" strokeWidth={3} />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <AiBox mode="chat"
        context={{ chapter: `Chapter ${chapter} · ${CHAPTERS[chapter]}`, topic: lesson.title, question: "", options: [] }} />
      <Button size="lg" variant="lime" className="w-full rounded-full" onClick={markRead}>
        {read ? "Next: flashcards" : "I read it — next: flashcards"} <ArrowRight />
      </Button>
    </div>
  );
}

export function FlashcardsPage({ chapter, nav }: { chapter: number; nav: Navigate }) {
  const { data, recordAnswer } = useStore();
  const questions = useMemo(
    () => shuffle((data?.questions || []).filter((q) => chapterOf(q) === chapter)),
    [data, chapter]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const [done, setDone] = useState(false);
  if (!data) return null;
  if (!questions.length) return <EmptyState title="No flashcards for this chapter" />;
  const q: Question = questions[index];
  const p = prepare(q);

  const mark = (ok: boolean) => {
    recordAnswer(q, ok);
    if (ok) setKnown(known + 1);
    if (index === questions.length - 1) setDone(true);
    else { setIndex(index + 1); setFlipped(false); window.scrollTo({ top: 0 }); }
  };

  if (done)
    return (
      <div className="space-y-5">
        <div className="hero-mesh flex flex-col items-center rounded-[2rem] p-6 text-center">
          <Ring value={(known / questions.length) * 100} label="Flashcards known" sub="known" size={140} tone="lime" />
          <p className="mt-4 text-xl font-extrabold tabular-nums">{known}/{questions.length}</p>
          <p className="hero-dim mt-1 font-semibold">You knew these. Flashcards complete.</p>
        </div>
        <Button size="lg" variant="lime" className="w-full rounded-full" onClick={() => nav({ name: "chapterPractice", chapter })}>
          Next: practice <ArrowRight />
        </Button>
        <Button variant="outline" className="w-full rounded-full" onClick={() => nav({ name: "chapter", chapter })}>
          Back to chapter
        </Button>
      </div>
    );

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => nav({ name: "chapter", chapter })} aria-label="Back">
          <ArrowLeft />
        </Button>
        <div>
          <p className="font-medium">Flashcards · Chapter {chapter}</p>
          <p className="text-sm text-muted-foreground">Card {index + 1} of {questions.length} · Known {known}</p>
        </div>
      </div>
      <Progress value={(index / questions.length) * 100} />
      <AnimatePresence mode="wait">
        <motion.div key={index} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.22 }} className="perspective-1000">
          <motion.div animate={{ rotateY: flipped ? 180 : 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="preserve-3d relative">
          <Card className="backface-hidden">
            <CardContent className="space-y-4 p-5 sm:p-6">
              {!flipped ? (
                <>
                  <p className="text-sm font-extrabold uppercase tracking-wider text-primary">Question</p>
                  <p className="whitespace-pre-wrap text-[1.3rem] font-bold leading-snug tracking-tight">{q.question}</p>
                  {q.type === "choice" && (
                    <ul className="space-y-1.5 text-muted-foreground">
                      {p.options.map((o, i) => <li key={i}>{"ABCDEFGH"[i]}. {o.text}</li>)}
                    </ul>
                  )}
                  {q.type === "matching" && (
                    <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                      {q.pairs.map((x, i) => <li key={i}>{x.description}</li>)}
                    </ul>
                  )}
                  <Button size="lg" className="w-full rounded-full" onClick={() => setFlipped(true)}>
                    <RotateCcw /> Flip card
                  </Button>
                </>
              ) : (
                <div className="rotate-y-180">
                  <p className="text-sm font-extrabold uppercase tracking-wider text-success">Answer</p>
                  <p className="mt-2 whitespace-pre-wrap text-[1.3rem] font-bold leading-snug tracking-tight">{correctAnswerText(p)}</p>
                  {data.hints[`${q.num}v${q.variant || 0}`]?.simple && (
                    <RichText text={data.hints[`${q.num}v${q.variant || 0}`].simple} />
                  )}
                  <div className="mt-4 flex flex-wrap gap-2.5">
                    <Button variant="outline" className="flex-1 rounded-full" onClick={() => mark(false)}>
                      I did not know
                    </Button>
                    <Button variant="lime" className="flex-1 rounded-full" onClick={() => mark(true)}>
                      <Check /> I knew it
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
          </motion.div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export function ChapterPracticePage({ chapter, nav, checkpoint = false }: {
  chapter: number; nav: Navigate; checkpoint?: boolean;
}) {
  const { data, roadmap, saveRoadmap } = useStore();
  const questions = useMemo(() => {
    const all = (data?.questions || []).filter((q) => chapterOf(q) === chapter);
    return shuffle(checkpoint ? all.slice(0, 10) : all);
  }, [data, chapter, checkpoint]);
  if (!data) return null;
  return (
    <PracticeSession
      title={checkpoint ? `Checkpoint · Chapter ${chapter}` : `Chapter ${chapter} practice`}
      questions={questions}
      onExit={() => nav({ name: "chapter", chapter })}
      onDone={(score, total) => {
        if (checkpoint && total > 0) {
          const pct = Math.round((score / total) * 100);
          const prev = roadmap.checkpointBest[chapter] || 0;
          if (pct > prev)
            saveRoadmap({ ...roadmap, checkpointBest: { ...roadmap.checkpointBest, [chapter]: pct } });
        }
      }} />
  );
}

export function ToolPage({ tool, nav }: { tool: "glossary" | "commands" | "subnetting"; nav: Navigate }) {
  const { data } = useStore();
  const [query, setQuery] = useState("");
  if (!data) return null;
  const q = query.trim().toLowerCase();
  return (
    <div className="space-y-5">
      <div>
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => nav(tabRoute("learn"))}>
          <ArrowLeft /> Learn
        </Button>
        <h1 className="mt-2 text-[1.9rem] font-extrabold leading-tight tracking-tight">
          {tool === "glossary" ? "Key words" : tool === "commands" ? "Commands" : "Subnetting tutor"}
        </h1>
      </div>
      {tool !== "subnetting" && (
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Search…" className="rounded-full pl-11" aria-label="Search" />
        </div>
      )}
      {tool === "glossary" && (
        <div className="card-shadow divide-y divide-border/60 rounded-3xl border border-border/70 bg-card px-5">
          {data.terms.filter((t) => !q || t.term.toLowerCase().includes(q) || t.meaning.toLowerCase().includes(q))
            .map((t) => (
              <div key={t.term} className="py-3.5">
                <p className="font-extrabold tracking-tight">{t.term}</p>
                <p className="text-muted-foreground">{t.meaning}</p>
              </div>
            ))}
        </div>
      )}
      {tool === "commands" && (
        <div className="space-y-2.5">
          {data.commands.filter((c) => !q || c.command.toLowerCase().includes(q) || c.does.toLowerCase().includes(q))
            .map((c) => (
              <Card key={c.command + c.mode}>
                <CardContent className="space-y-1.5 p-4">
                  <p className="flex flex-wrap items-center gap-2">
                    <code className="rounded-xl bg-ink px-2.5 py-1 font-mono font-semibold text-lime [overflow-wrap:anywhere]">{c.command}</code>
                    <Badge variant="outline">{c.category}</Badge>
                    <Badge variant="outline">{c.mode}</Badge>
                  </p>
                  <p>{c.does}</p>
                  {c.example && <p className="font-mono text-sm text-muted-foreground [overflow-wrap:anywhere]">{c.prompt} {c.example}</p>}
                  {c.notes && <p className="text-sm text-muted-foreground">{c.notes}</p>}
                </CardContent>
              </Card>
            ))}
        </div>
      )}
      {tool === "subnetting" && (
        <div className="space-y-4">
          <RichText text={data.subnetting.intro} className="text-lg" />
          {data.subnetting.method.map((s, i) => (
            <Card key={i}><CardContent className="space-y-2 p-5">
              <h2 className="flex items-center gap-2.5 font-extrabold tracking-tight"><span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-accent text-sm font-extrabold tabular-nums text-primary">{i + 1}</span>{s.title}</h2>
              <RichText text={s.body} />
            </CardContent></Card>
          ))}
          <Card><CardContent className="space-y-2 p-5">
            <h2 className="flex items-center gap-2 font-extrabold tracking-tight"><Sparkles className="size-5 text-amber-ink" /> Remember</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              {data.subnetting.remember.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          </CardContent></Card>
          <Card><CardContent className="space-y-2 p-5">
            <h2 className="font-extrabold tracking-tight">Common mistakes</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              {data.subnetting.mistakes.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          </CardContent></Card>
        </div>
      )}
    </div>
  );
}
