import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft, ArrowRight, BookOpen, Check, ChevronRight, Layers,
  ListChecks, Search, Terminal, Calculator, RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PageTitle, RichText, EmptyState } from "@/components/shared";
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
            <button key={ch} onClick={() => nav({ name: "chapter", chapter: ch })}
              className="flex w-full items-center gap-3.5 rounded-lg border bg-card p-4 text-left hover:border-primary/50">
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                m.complete ? "bg-success text-white" : "bg-secondary"}`}>
                {m.complete ? <Check className="size-5" /> : ch}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{CHAPTERS[ch]}</span>
                <span className="block text-sm text-muted-foreground">
                  {m.complete ? "Mastered"
                    : m.seenUnique === 0 ? `${m.total} questions · start with the lesson`
                    : `${m.seenUnique}/${m.total} seen${m.accuracy !== null ? ` · ${Math.round(m.accuracy)}% correct` : ""}`}
                </span>
                {!m.complete && m.progress > 0 && <Progress value={m.progress * 100} className="mt-2" />}
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
            </button>
          );
        })}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Tools</h2>
        <div className="space-y-2.5">
          {[
            { icon: BookOpen, label: "Key words", sub: "137 networking words in simple English", tool: "glossary" as const },
            { icon: Terminal, label: "Commands", sub: "IOS command cheat sheet", tool: "commands" as const },
            { icon: Calculator, label: "Subnetting tutor", sub: "The method, step by step", tool: "subnetting" as const },
          ].map((x) => (
            <button key={x.tool} onClick={() => nav({ name: "tool", tool: x.tool })}
              className="flex w-full items-center gap-3.5 rounded-lg border bg-card p-4 text-left hover:border-primary/50">
              <x.icon className="size-6 shrink-0 text-primary" />
              <span className="flex-1">
                <span className="block font-medium">{x.label}</span>
                <span className="block text-sm text-muted-foreground">{x.sub}</span>
              </span>
              <ChevronRight className="size-5 text-muted-foreground" />
            </button>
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
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Chapter {chapter}: {CHAPTERS[chapter]}
        </h1>
        <p className="mt-1 text-muted-foreground">
          {m.complete ? "Mastered. Well done."
            : `${m.seenUnique}/${m.total} questions seen${m.accuracy !== null ? ` · ${Math.round(m.accuracy)}% correct` : ""}`}
        </p>
        <Progress value={m.progress * 100} className="mt-3" />
      </div>
      <div className="space-y-2.5">
        {steps.map((s, i) => (
          <button key={s.label} onClick={s.go}
            className="flex w-full items-center gap-3.5 rounded-lg border bg-card p-4 text-left hover:border-primary/50">
            <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
              s.done ? "bg-success text-white" : "bg-secondary"}`}>
              {s.done ? <Check className="size-5" /> : <s.icon className="size-5" />}
            </span>
            <span className="flex-1">
              <span className="block font-medium">{i + 1}. {s.label}</span>
              <span className="block text-sm text-muted-foreground">{s.sub}</span>
            </span>
            <ChevronRight className="size-5 text-muted-foreground" />
          </button>
        ))}
      </div>
      {chapter < 17 && (
        <Button variant="outline" className="w-full"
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
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{lesson.title}</h1>
        <p className="mt-1 text-muted-foreground">{lesson.minutes} minutes</p>
      </div>
      <RichText text={lesson.intro} className="text-lg" />
      {lesson.cards.map((card, i) => (
        <Card key={i}>
          <CardContent className="space-y-3 p-5">
            <h2 className="text-lg font-semibold">{card.heading}</h2>
            <RichText text={card.body} />
            {card.example && (
              <div className="rounded-md bg-secondary p-3.5">
                <p className="text-sm font-medium text-muted-foreground">Example</p>
                <RichText text={card.example} className="mt-1" />
              </div>
            )}
          </CardContent>
        </Card>
      ))}
      {lesson.remember?.length > 0 && (
        <Card>
          <CardContent className="space-y-2 p-5">
            <h2 className="text-lg font-semibold">Remember</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              {lesson.remember.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          </CardContent>
        </Card>
      )}
      <AiBox mode="chat"
        context={{ chapter: `Chapter ${chapter} · ${CHAPTERS[chapter]}`, topic: lesson.title, question: "", options: [] }} />
      <Button size="lg" className="w-full" onClick={markRead}>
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
        <div className="rounded-lg border bg-card p-6 text-center">
          <p className="text-5xl font-semibold tabular-nums">{known}/{questions.length}</p>
          <p className="mt-1 text-muted-foreground">You knew these. Flashcards complete.</p>
        </div>
        <Button size="lg" className="w-full" onClick={() => nav({ name: "chapterPractice", chapter })}>
          Next: practice <ArrowRight />
        </Button>
        <Button variant="outline" className="w-full" onClick={() => nav({ name: "chapter", chapter })}>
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
        <motion.div key={index + String(flipped)} initial={{ opacity: 0, rotateX: flipped ? -8 : 8 }}
          animate={{ opacity: 1, rotateX: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          <Card>
            <CardContent className="space-y-4 p-5">
              {!flipped ? (
                <>
                  <p className="whitespace-pre-wrap text-lg font-medium leading-relaxed">{q.question}</p>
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
                  <Button size="lg" className="w-full" onClick={() => setFlipped(true)}>
                    <RotateCcw /> Flip card
                  </Button>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-muted-foreground">Answer</p>
                  <p className="whitespace-pre-wrap text-lg font-medium">{correctAnswerText(p)}</p>
                  {data.hints[`${q.num}v${q.variant || 0}`]?.simple && (
                    <RichText text={data.hints[`${q.num}v${q.variant || 0}`].simple} />
                  )}
                  <div className="flex flex-wrap gap-2.5">
                    <Button variant="outline" className="flex-1" onClick={() => mark(false)}>
                      I did not know
                    </Button>
                    <Button className="flex-1" onClick={() => mark(true)}>
                      <Check /> I knew it
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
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
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          {tool === "glossary" ? "Key words" : tool === "commands" ? "Commands" : "Subnetting tutor"}
        </h1>
      </div>
      {tool !== "subnetting" && (
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Search…" className="pl-11" aria-label="Search" />
        </div>
      )}
      {tool === "glossary" && (
        <div className="divide-y rounded-lg border bg-card px-4">
          {data.terms.filter((t) => !q || t.term.toLowerCase().includes(q) || t.meaning.toLowerCase().includes(q))
            .map((t) => (
              <div key={t.term} className="py-3.5">
                <p className="font-medium">{t.term}</p>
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
                    <code className="rounded bg-secondary px-2 py-0.5 font-mono font-medium [overflow-wrap:anywhere]">{c.command}</code>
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
              <h2 className="font-semibold">{s.title}</h2>
              <RichText text={s.body} />
            </CardContent></Card>
          ))}
          <Card><CardContent className="space-y-2 p-5">
            <h2 className="font-semibold">Remember</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              {data.subnetting.remember.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          </CardContent></Card>
          <Card><CardContent className="space-y-2 p-5">
            <h2 className="font-semibold">Common mistakes</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              {data.subnetting.mistakes.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          </CardContent></Card>
        </div>
      )}
    </div>
  );
}
