export interface QOption { text: string; correct: boolean; image?: string }
export interface Question {
  num: number; variant: number; page: number; topic: string;
  type: "choice" | "matching" | "reveal";
  question: string; exhibit_text: string;
  options: QOption[];
  pairs: { description: string; answer: string }[];
  labels: string[]; descriptions: string[];
  explanation: string;
  images: { file: string; page: number; y: number }[];
}
export interface Hint { hint: string; simple: string; trap?: string }
export interface LessonCard { heading: string; body: string; example?: string; table?: unknown }
export interface Lesson {
  chapter: number; title: string; minutes: number; intro: string;
  cards: LessonCard[]; remember: string[]; questionKeys: string[];
}
export interface Lab {
  id: number; title: string; org: string; prefix: string;
  suggestedMinutes: number; totalMarks: number; parentNetwork: string;
  lan1Hosts: number; lan2Hosts: number;
  devices: Record<string, string>;
  links: { a: string; aPort: string; b: string; bPort: string }[];
  switchActivePorts: string[];
  security: Record<string, string | number>;
  parts: { n: number; title: string; marks: number }[];
  sourcePdf: string;
}
export interface LabGuideStep {
  title?: string; text?: string; body?: string; do?: string; why?: string;
  check?: string; command?: string; commands?: string[]; hints?: string[];
  [k: string]: unknown;
}
export interface LabGuidePart {
  n: number; title: string; marks: number; goal: string;
  concepts: { title: string; body: string }[];
  mistakes: string[]; steps: LabGuideStep[];
}
export interface LabGuide { labId: number; intro: string; parts: LabGuidePart[] }
export interface Command { command: string; category: string; mode: string; prompt: string; does: string; example: string; notes: string }
export interface Term { term: string; meaning: string }
export interface Subnetting {
  intro: string;
  method: { title: string; body: string }[];
  table: unknown; examples: unknown[]; remember: string[]; mistakes: string[];
}
export interface AppData {
  questions: Question[];
  hints: Record<string, Hint>;
  lessons: Lesson[];
  labs: Lab[];
  labGuides: LabGuide[];
  commands: Command[];
  terms: Term[];
  subnetting: Subnetting;
}
export interface QStat { seen: number; correct: number; last_correct: boolean | null }
export interface ExamRecord {
  taken_at: string; total: number; score: number; duration_s: number;
  breakdown: Record<string, { total: number; correct: number }>;
}
export interface Roadmap {
  dailyGoal: number; goalChosen: boolean;
  diagnosticDone: boolean; diagnosticScore: number | null;
  testedOut: number[]; checkpointBest: Record<string, number>;
  subnetMilestones: Record<string, number>; celebratedStages: number[];
  skippedAhead: string[]; mixedCount: number; lessonsRead: number[];
  [k: string]: unknown;
}
export const defaultRoadmap = (): Roadmap => ({
  dailyGoal: 20, goalChosen: false, diagnosticDone: false, diagnosticScore: null,
  testedOut: [], checkpointBest: {}, subnetMilestones: {}, celebratedStages: [],
  skippedAhead: [], mixedCount: 0, lessonsRead: [],
});
export interface LabProgress {
  bestScore: number; completed: boolean;
  state: Record<string, unknown>; updatedAt?: string;
}
export interface LeaderboardRow {
  username: string; best_mock_pct: number | null; best_mock_total: number | null;
  best_mock_at: string | null; exam_count: number; questions_answered: number;
  accuracy_pct: number | null; is_me: boolean;
}
export const CHAPTERS: Record<number, string> = {
  1: "Networking Today", 2: "Basic Switch and End Device Configuration",
  3: "Protocols and Models", 4: "Physical Layer", 5: "Number Systems",
  6: "Data Link Layer", 7: "Ethernet Switching", 8: "Network Layer",
  9: "Address Resolution", 10: "Basic Router Configuration", 11: "IPv4 Addressing",
  12: "IPv6 Addressing", 13: "ICMP", 14: "Transport Layer", 15: "Application Layer",
  16: "Network Security Fundamentals", 17: "Build a Small Network",
};
export const PASS_MARK = 70;
export const SECONDS_PER_QUESTION = 72;
export const qkey = (q: Question) => `${q.num}v${q.variant || 0}`;
export const chapterOf = (q: Question) => parseInt(String(q.topic || "0").split(".")[0], 10) || 0;
export const imgUrl = (file: string) =>
  `${import.meta.env.BASE_URL}${file.replace(/^\.?\//, "")}`;
