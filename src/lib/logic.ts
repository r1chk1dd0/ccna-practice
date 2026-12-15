import {
  CHAPTERS, chapterOf, qkey,
  type AppData, type ExamRecord, type LabProgress, type QStat, type Question, type Roadmap,
} from "./types";
import { shuffle } from "./utils";

export interface Prepared {
  q: Question;
  options: { text: string; correct: boolean; image?: string }[];
  need: number;
  descriptions: string[];
  answers: string[];
}
export function prepare(q: Question): Prepared {
  const options = shuffle(q.options || []);
  const need = (q.options || []).filter((o) => o.correct).length;
  const descriptions = shuffle((q.pairs || []).map((p) => p.description));
  const answers = shuffle([...new Set((q.pairs || []).map((p) => p.answer))]);
  return { q, options, need, descriptions, answers };
}
export function correctAnswerText(p: Prepared): string {
  const q = p.q;
  if (q.type === "choice") return q.options.filter((o) => o.correct).map((o) => o.text).join("\n");
  if (q.type === "matching") return q.pairs.map((x) => `${x.description} → ${x.answer}`).join("\n");
  return "See the answer image and explanation.";
}
export function yourAnswerText(p: Prepared, selected: Set<number>, assignments: Record<string, string>): string {
  const q = p.q;
  if (q.type === "choice") {
    const picked = [...selected].map((i) => p.options[i]?.text).filter(Boolean);
    return picked.length ? picked.join("\n") : "(no answer)";
  }
  if (q.type === "matching")
    return p.descriptions.map((d) => `${d} → ${assignments[d] || "(no answer)"}`).join("\n");
  return "";
}
export function scorePrepared(p: Prepared, selected: Set<number>, assignments: Record<string, string>): boolean {
  const q = p.q;
  if (q.type === "choice") {
    if (selected.size !== p.need) return false;
    return [...selected].every((i) => p.options[i]?.correct);
  }
  if (q.type === "matching")
    return q.pairs.every((pair) => assignments[pair.description] === pair.answer);
  return false;
}

export interface Mastery {
  ch: number; total: number; seenUnique: number; attempts: number;
  accuracy: number | null; checkpointBest: number; testedOut: boolean;
  complete: boolean; progress: number;
}
export function chapterMastery(
  ch: number, data: AppData, stats: Record<string, QStat>, roadmap: Roadmap
): Mastery {
  const qs = data.questions.filter((q) => chapterOf(q) === ch);
  let seenUnique = 0, attempts = 0, correct = 0;
  for (const q of qs) {
    const s = stats[qkey(q)];
    if (s) { seenUnique += 1; attempts += s.seen; correct += s.correct; }
  }
  const accuracy = attempts ? (correct / attempts) * 100 : null;
  const checkpointBest = roadmap.checkpointBest[ch] || 0;
  const testedOut = roadmap.testedOut.includes(ch);
  const complete = testedOut ||
    (qs.length > 0 && seenUnique === qs.length && (accuracy ?? 0) >= 80 && checkpointBest >= 80);
  const progress = complete ? 1
    : 0.5 * (qs.length ? seenUnique / qs.length : 0)
      + 0.25 * Math.min((accuracy || 0) / 80, 1)
      + 0.25 * Math.min(checkpointBest / 80, 1);
  return { ch, total: qs.length, seenUnique, attempts, accuracy, checkpointBest, testedOut, complete, progress };
}
export function mockGate(exams: ExamRecord[]) {
  const pcts = exams.map((e) => ({ pct: (e.score / e.total) * 100, total: e.total }));
  const bestMock = pcts.length ? Math.max(...pcts.map((e) => e.pct)) : null;
  const qualifying = pcts.filter((e) => e.pct >= 85);
  const has60 = qualifying.some((e) => e.total >= 60);
  return { bestMock, qualifying: qualifying.length, has60, passed: qualifying.length >= 2 && has60 };
}
export function mistakesPool(data: AppData, stats: Record<string, QStat>): Question[] {
  return data.questions.filter((q) => stats[qkey(q)]?.last_correct === false);
}
export function readiness(data: AppData, stats: Record<string, QStat>, exams: ExamRecord[],
  labProgress: Record<number, LabProgress>, roadmap: Roadmap) {
  const chapters = Object.keys(CHAPTERS).map((ch) => chapterMastery(Number(ch), data, stats, roadmap));
  const chaptersMastered = chapters.filter((c) => c.complete).length;
  const chapterPoints = chapters.reduce((a, c) => a + c.progress, 0) / 17 * 60;
  const labsDone = data.labs.filter((l) => labProgress[l.id]?.completed).length;
  const labPoints = data.labs.reduce((a, l) =>
    a + Math.min(labProgress[l.id]?.bestScore || 0, 100) / 100, 0) / 5 * 15;
  const gate = mockGate(exams);
  const gatePoints = gate.passed ? 25
    : 25 * (0.6 * Math.min((gate.bestMock || 0) / 85, 1) + 0.4 * Math.min(gate.qualifying, 2) / 2);
  const mistakes = mistakesPool(data, stats).length;
  let pct = Math.round(chapterPoints + labPoints + gatePoints);
  if (!(chaptersMastered === 17 && gate.passed && mistakes === 0)) pct = Math.min(pct, 99);
  pct = Math.max(0, Math.min(100, pct));
  return { pct, chaptersMastered, labsDone, bestMock: gate.bestMock, mistakes, gate };
}

export type NextStep =
  | { kind: "lesson"; chapter: number; title: string; sub: string }
  | { kind: "chapter"; chapter: number; title: string; sub: string }
  | { kind: "mistakes"; title: string; sub: string }
  | { kind: "mock"; count: number; title: string; sub: string };

export function nextStep(data: AppData, stats: Record<string, QStat>, exams: ExamRecord[],
  labProgress: Record<number, LabProgress>, roadmap: Roadmap): NextStep {
  for (let ch = 1; ch <= 17; ch++) {
    const m = chapterMastery(ch, data, stats, roadmap);
    if (m.complete) continue;
    if (!m.seenUnique && !roadmap.lessonsRead.includes(ch))
      return { kind: "lesson", chapter: ch, title: `Chapter ${ch}: ${CHAPTERS[ch]}`,
        sub: "Start with the short lesson, then practise." };
    return { kind: "chapter", chapter: ch, title: `Chapter ${ch}: ${CHAPTERS[ch]}`,
      sub: `${m.seenUnique}/${m.total} questions seen${m.accuracy !== null ? ` · ${Math.round(m.accuracy)}% correct` : ""}` };
  }
  const mistakes = mistakesPool(data, stats).length;
  if (mistakes > 0)
    return { kind: "mistakes", title: "Clear your mistakes",
      sub: `${mistakes} question${mistakes === 1 ? "" : "s"} still to fix.` };
  const gate = mockGate(exams);
  if (!gate.passed)
    return { kind: "mock", count: gate.has60 ? 40 : 60, title: "Take a mock exam",
      sub: "Pass two mocks at 85% or more. One must have 60 questions or more." };
  return { kind: "mock", count: 100, title: "You are exam ready",
    sub: "Keep sharp with a full 100-question mock." };
}
export { CHAPTERS };
