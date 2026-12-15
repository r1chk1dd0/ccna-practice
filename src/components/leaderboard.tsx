import { useEffect, useState } from "react";
import { Trophy } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Segmented, EmptyState } from "./shared";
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

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Trophy className="size-5 text-primary" /> Class leaderboard
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <Segmented<View> value={view} onChange={setView} ariaLabel="Leaderboard view"
          options={[
            { value: "mock", label: "Best mock score" },
            { value: "active", label: "Most active" },
          ]} />
        {state === "loading" && <p className="text-muted-foreground">Loading the leaderboard…</p>}
        {state === "off" && (
          <EmptyState title="The leaderboard is not switched on yet"
            sub="Ask your class admin to switch it on. Your own results are saved either way." />
        )}
        {state === "ready" && sorted.length === 0 && (
          <EmptyState title="No scores yet"
            sub="Answer some questions or take a mock exam, and you will be first on the board." />
        )}
        {state === "ready" && shown.length > 0 && (
          <ol className="divide-y">
            {shown.map((r, i) => (
              <li key={r.username + i}
                className={cn("flex items-center gap-3 py-3", r.is_me && "-mx-2 rounded-md bg-accent px-2")}>
                <span className="w-8 shrink-0 text-center text-lg" aria-label={`Rank ${i + 1}`}>
                  {MEDALS[i] || <span className="text-base font-medium text-muted-foreground">{i + 1}</span>}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-medium">
                    <span className="truncate">{r.username}</span>
                    {r.is_me && <Badge>You</Badge>}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {view === "mock"
                      ? r.best_mock_pct !== null
                        ? `${r.exam_count} mock${r.exam_count === 1 ? "" : "s"} · best on ${r.best_mock_total} questions`
                        : "No mock exam yet"
                      : `${r.accuracy_pct !== null ? `${Math.round(r.accuracy_pct)}% correct` : "—"}`}
                  </span>
                </span>
                <span className="shrink-0 text-lg font-semibold tabular-nums">
                  {view === "mock"
                    ? r.best_mock_pct !== null ? `${Math.round(r.best_mock_pct)}%` : "—"
                    : r.questions_answered}
                </span>
              </li>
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
