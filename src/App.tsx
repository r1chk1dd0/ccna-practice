import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  BookOpen, ClipboardList, FlaskConical, Home, LogOut, Network, Target,
} from "lucide-react";
import { StoreProvider, useStore, SUPABASE_ON } from "@/lib/store";
import { tabRoute, type Navigate, type Route, type Tab } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { AuthPage } from "@/pages/auth";
import { HomePage } from "@/pages/home";
import { LearnPage, ChapterPage, LessonPage, FlashcardsPage, ChapterPracticePage, ToolPage } from "@/pages/learn";
import { PracticePage, MixedPage, MistakesPage, SpeedPage } from "@/pages/practice";
import { ExamPage, ExamRunPage } from "@/pages/exam";
import { LabsPage, LabPage } from "@/pages/labs";
import { Leaderboard } from "@/components/leaderboard";
import { PageTitle } from "@/components/shared";
import { Button } from "@/components/ui/button";

const TABS: { tab: Tab; label: string; icon: typeof Home }[] = [
  { tab: "home", label: "Home", icon: Home },
  { tab: "learn", label: "Learn", icon: BookOpen },
  { tab: "practice", label: "Practice", icon: Target },
  { tab: "labs", label: "Labs", icon: FlaskConical },
  { tab: "exam", label: "Exam", icon: ClipboardList },
];

function activeTab(route: Route): Tab {
  if (route.name === "tab") return route.tab;
  if (["chapter", "lesson", "flashcards", "checkpoint", "chapterPractice", "tool"].includes(route.name))
    return "learn";
  if (["mixed", "mistakes", "speed"].includes(route.name)) return "practice";
  if (route.name === "lab") return "labs";
  if (route.name === "examRun" || route.name === "leaderboard") return "exam";
  return "home";
}

function Shell() {
  const { ready, data, user, username, signOut, toast, resetProgress } = useStore();
  const [route, setRoute] = useState<Route>(tabRoute("home"));
  const nav: Navigate = (r) => { setRoute(r); window.scrollTo({ top: 0 }); };
  const tab = activeTab(route);
  const inSession = ["mixed", "mistakes", "speed", "checkpoint", "chapterPractice", "examRun"]
    .includes(route.name);

  useEffect(() => { document.title = "CCNA Practice"; }, []);

  if (!ready || !data)
    return (
      <main className="flex min-h-dvh items-center justify-center px-5">
        <div className="text-center">
          <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <Network className="size-7" />
          </div>
          <p className="text-muted-foreground">{ready ? "Could not load the questions. Check your connection and refresh." : "Loading…"}</p>
        </div>
      </main>
    );

  if (SUPABASE_ON && !user) return <AuthPage />;

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-2xl items-center gap-2.5 px-4">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Network className="size-4.5" />
          </span>
          <span className="font-semibold tracking-tight">CCNA Practice</span>
          <span className="ml-auto flex items-center gap-1">
            {username && <span className="hidden max-w-32 truncate text-sm text-muted-foreground sm:block">{username}</span>}
            {user && (
              <Button variant="ghost" size="icon" aria-label="Sign out"
                onClick={() => { if (window.confirm("Sign out?")) void signOut(); }}>
                <LogOut className="size-5" />
              </Button>
            )}
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl px-4 pb-28 pt-6">
        <AnimatePresence mode="wait">
          <motion.div key={JSON.stringify(route)}
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
            {route.name === "tab" && route.tab === "home" && <HomePage nav={nav} />}
            {route.name === "tab" && route.tab === "learn" && <LearnPage nav={nav} />}
            {route.name === "tab" && route.tab === "practice" && <PracticePage nav={nav} />}
            {route.name === "tab" && route.tab === "labs" && <LabsPage nav={nav} />}
            {route.name === "tab" && route.tab === "exam" && <ExamPage nav={nav} />}
            {route.name === "chapter" && <ChapterPage chapter={route.chapter} nav={nav} />}
            {route.name === "lesson" && <LessonPage chapter={route.chapter} nav={nav} />}
            {route.name === "flashcards" && <FlashcardsPage chapter={route.chapter} nav={nav} />}
            {route.name === "checkpoint" && <ChapterPracticePage chapter={route.chapter} nav={nav} checkpoint />}
            {route.name === "chapterPractice" && <ChapterPracticePage chapter={route.chapter} nav={nav} />}
            {route.name === "tool" && <ToolPage tool={route.tool} nav={nav} />}
            {route.name === "mixed" && <MixedPage count={route.count} nav={nav} />}
            {route.name === "mistakes" && <MistakesPage nav={nav} />}
            {route.name === "speed" && <SpeedPage nav={nav} />}
            {route.name === "lab" && <LabPage labId={route.labId} nav={nav} />}
            {route.name === "examRun" && <ExamRunPage count={route.count} nav={nav} />}
            {route.name === "leaderboard" && (
              <div className="space-y-5">
                <PageTitle title="Class leaderboard" sub="Friendly competition. Everyone can climb." />
                <Leaderboard />
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {route.name === "tab" && route.tab === "home" && user && (
          <div className="mt-10 border-t pt-5 text-center">
            <button className="text-sm text-muted-foreground underline-offset-4 hover:underline"
              onClick={() => {
                if (window.confirm("Delete all your progress? This can't be undone."))
                  void resetProgress();
              }}>
              Reset my progress
            </button>
          </div>
        )}
      </main>

      {!inSession && (
        <nav aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto grid w-full max-w-2xl grid-cols-5">
            {TABS.map(({ tab: t, label, icon: Icon }) => {
              const active = tab === t;
              return (
                <button key={t} onClick={() => nav(tabRoute(t))}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex min-h-16 flex-col items-center justify-center gap-1 px-1 py-2 text-xs font-medium transition-colors",
                    active ? "text-primary" : "text-muted-foreground hover:text-foreground")}>
                  {active && (
                    <motion.span layoutId="tab-pill"
                      className="absolute inset-x-2 inset-y-1.5 rounded-lg bg-accent"
                      transition={{ type: "spring", stiffness: 500, damping: 40 }} />
                  )}
                  <Icon className="relative size-6" />
                  <span className="relative">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <AnimatePresence>
        {toast && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}
            className="fixed inset-x-4 bottom-24 z-50 mx-auto max-w-md rounded-lg bg-foreground px-4 py-3 text-center text-sm text-background shadow-lg"
            role="status">
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
