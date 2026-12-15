import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Crown, Trophy } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Segmented, EmptyState, Avatar, SkeletonRows } from "./shared";
import { useStore } from "@/lib/store";
import type { LeaderboardRow } from "@/lib/types";
import { cn } from "@/lib/utils";

type View = "mock" | "active";
const MEDALS = ["🥇", "🥈", "🥉"];

export function sortLeaderboard(rows: LeaderboardRow[], view: View): LeaderboardRow[] {
  const copy = rows.slice();
  if (view === "mock") {
    copy.sort((a, b) =>
      (b.best_mock_pct ?? -1) - (a.best_mock_pct ?? -1) ||
      (b.best_mock_total ?? 0) - (a.best_mock_total ?? 0) ||
      String(a.best_mock_at || "").localeCompare(String(b.best_mock_at || "")));
  } else {
    copy.sort((a, b) => b.questions_answered - a.questions_answered ||
      (b.accuracy_pct ?? 0) - (a.accuracy_pct ?? 0));
  }
  return copy;
}

function scoreOf(r: LeaderboardRow, view: View): string {
  return view === "mock"
    ? r.best_mock_pct !== null ? `${Math.round(r.best_mock_pct)}%` : "—"
    : String(r.questions_answered);
}
function subOf(r: LeaderboardRow, view: View): string {
  return view === "mock"
    ? r.best_mock_pct !== null
      ? `${r.exam_count} mock${r.exam_count === 1 ? "" : "s"} · best on ${r.best_mock_total} questions`
      : "No mock exam yet"
    : r.accuracy_pct !== null ? `${Math.round(r.accuracy_pct)}% correct` : "—";
}

export function Leaderboard({ compact = false }: { compact?: boolean }) {
  const { fetchLeaderboard } = useStore();
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "off">("loading");
  const [view, setView] = useState<View>("mock");

  useEffect(() => {
    let alive = true;
    fetchLeaderboard().then((r) => {
      if (!alive) return;
      if (r === null) setState("off");
      else { setRows(r); setState("ready"); }
    });
    return () => { alive = false; };
  }, [fetchLeaderboard]);

  const sorted = sortLeaderboard(rows || [], view);
  const shown = compact ? sorted.slice(0, 5) : sorted;
  const podium = shown.slice(0, 3);
  const rest = shown.slice(3);
  // visual order: 2nd, 1st, 3rd
  const podiumOrder = [podium[1], podium[0], podium[2]].filter(Boolean) as LeaderboardRow[];
  const podiumRank = (r: LeaderboardRow) => podium.indexOf(r);

  return (
    <Card className="overflow-hidden">
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <span className="flex size-10 items-center justify-center rounded-2xl bg-amber/25 text-amber-ink">
            <Trophy className="size-5" />
          </span>
          Class leaderboard
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <Segmented<View> value={view} onChange={setView} ariaLabel="Leaderboard view"
          options={[
            { value: "mock", label: "Best mock score" },
            { value: "active", label: "Most active" },
          ]} />
        {state === "loading" && <SkeletonRows rows={3} />}
        {state === "off" && (
          <EmptyState title="The leaderboard is not switched on yet"
            sub="Ask your class admin to switch it on. Your own results are saved either way." />
        )}
        {state === "ready" && sorted.length === 0 && (
          <EmptyState title="No scores yet"
            sub="Answer some questions or take a mock exam, and you will be first on the board." />
        )}

        {state === "ready" && podium.length > 0 && (
          <div key={view} className="flex items-end justify-center gap-2.5 pt-2 sm:gap-4">
            {podiumOrder.map((r) => {
              const rank = podiumRank(r);
              const heights = ["h-24", "h-16", "h-12"];
              const tints = [
                "from-amber/50 to-amber/15 text-amber-ink",
                "from-slate-400/40 to-slate-400/10 text-muted-foreground",
                "from-orange-400/40 to-orange-400/10 text-amber-ink",
              ];
              return (
                <motion.div key={r.username + rank}
                  initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.08 * rank, type: "spring", stiffness: 220, damping: 24 }}
                  className="flex w-full max-w-28 flex-col items-center">
                  {rank === 0 && <Crown className="floaty mb-1 size-6 text-amber-ink" aria-hidden />}
                  <div className={cn("relative", r.is_me && "rounded-full ring-2 ring-primary ring-offset-2 ring-offset-card")}>
                    <Avatar name={r.username} className={rank === 0 ? "size-14 text-base" : "size-11"} />
                    <span className="absolute -bottom-1.5 -right-1.5 text-base leading-none" aria-label={`Rank ${rank + 1}`}>
                      {MEDALS[rank]}
                    </span>
                  </div>
                  <p className="mt-2.5 max-w-full truncate text-sm font-bold">{r.username}</p>
                  {r.is_me && <Badge className="mt-0.5">You</Badge>}
                  <p className="text-lg font-extrabold tabular-nums tracking-tight">{scoreOf(r, view)}</p>
                  <div className={cn("mt-2 flex w-full items-start justify-center rounded-t-3xl bg-gradient-to-b pt-2", heights[rank], tints[rank])}>
                    <span className="text-xl font-extrabold tabular-nums">{rank + 1}</span>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {state === "ready" && rest.length > 0 && (
          <ol key={`${view}-rest`} className="space-y-1.5">
            {rest.map((r, i) => (
              <motion.li key={r.username + i}
                initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                transition={{ delay: Math.min(i, 8) * 0.04, duration: 0.25 }}
                className={cn("flex items-center gap-3 rounded-2xl px-3 py-2.5",
                  r.is_me ? "bg-accent ring-1 ring-primary/40" : "hover:bg-secondary/70")}>
                <span className="w-7 shrink-0 text-center font-extrabold tabular-nums text-muted-foreground">
                  {i + 4}
                </span>
                <Avatar name={r.username} className="size-9 text-xs" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-bold">
                    <span className="truncate">{r.username}</span>
                    {r.is_me && <Badge>You</Badge>}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">{subOf(r, view)}</span>
                </span>
                <span className="shrink-0 text-lg font-extrabold tabular-nums tracking-tight">
                  {scoreOf(r, view)}
                </span>
              </motion.li>
            ))}
          </ol>
        )}
        {compact && sorted.length > 5 && (
          <p className="text-sm text-muted-foreground">Top 5 shown. Open the Exam tab for the full board.</p>
        )}
      </CardContent>
    </Card>
  );
}
