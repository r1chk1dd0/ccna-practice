export type Tab = "home" | "learn" | "practice" | "labs" | "exam";
export type Route =
  | { name: "tab"; tab: Tab }
  | { name: "chapter"; chapter: number }
  | { name: "lesson"; chapter: number }
  | { name: "flashcards"; chapter: number }
  | { name: "checkpoint"; chapter: number }
  | { name: "chapterPractice"; chapter: number }
  | { name: "mixed"; count: number }
  | { name: "mistakes" }
  | { name: "speed" }
  | { name: "tool"; tool: "glossary" | "commands" | "subnetting" }
  | { name: "lab"; labId: number }
  | { name: "examRun"; count: number }
  | { name: "leaderboard" };
export type Navigate = (r: Route) => void;
export const tabRoute = (tab: Tab): Route => ({ name: "tab", tab });
