import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase, SUPABASE_ON, usernameOf, usernameToEmail, normalizeUsername } from "./supabase";
import {
  type AppData, type ExamRecord, type LabProgress, type LeaderboardRow,
  type QStat, type Question, type Roadmap, defaultRoadmap, qkey,
} from "./types";

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

interface Store {
  ready: boolean;
  data: AppData | null;
  user: User | null;
  username: string;
  stats: Record<string, QStat>;
  exams: ExamRecord[];
  labProgress: Record<number, LabProgress>;
  roadmap: Roadmap;
  daily: Record<string, number>;
  toast: string;
  showToast: (m: string) => void;
  signIn: (u: string, p: string) => Promise<string>;
  signUp: (u: string, p: string) => Promise<string>;
  signOut: () => Promise<void>;
  recordAnswer: (q: Question, correct: boolean) => void;
  recordExam: (r: ExamRecord) => Promise<void>;
  saveRoadmap: (r: Roadmap) => void;
  saveLab: (labId: number, p: LabProgress) => void;
  fetchLeaderboard: () => Promise<LeaderboardRow[] | null>;
  callAi: (mode: string, context: unknown, messages: { role: string; content: string }[]) => Promise<string>;
  resetProgress: () => Promise<void>;
}
const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error("store missing");
  return s;
};

async function loadData(): Promise<AppData> {
  const base = import.meta.env.BASE_URL;
  const get = async (f: string) => {
    const r = await fetch(`${base}data/${f}`);
    if (!r.ok) throw new Error(f);
    return r.json();
  };
  const [questions, hints, lessons, labs, guides, commands, glossary, subnetting] =
    await Promise.all([
      get("questions.json"), get("hints.json"), get("lessons.json"), get("labs.json"),
      get("lab-guides.json"), get("commands.json"), get("glossary.json"), get("subnetting.json"),
    ]);
  return {
    questions, hints: hints.hints || {}, lessons: lessons.lessons || [],
    labs, labGuides: guides.labs || [], commands: commands.commands || [],
    terms: glossary.terms || [], subnetting,
  };
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<AppData | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [stats, setStats] = useState<Record<string, QStat>>({});
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [labProgress, setLabProgress] = useState<Record<number, LabProgress>>({});
  const [roadmap, setRoadmap] = useState<Roadmap>(defaultRoadmap());
  const [daily, setDaily] = useState<Record<string, number>>({});
  const [toast, setToast] = useState("");
  const toastTimer = useRef<number>();
  const dailyTimer = useRef<number>();
  const stateRef = useRef({ stats, daily, roadmap });
  stateRef.current = { stats, daily, roadmap };

  const showToast = useCallback((m: string) => {
    setToast(m);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3200);
  }, []);

  const user = session?.user ?? null;
  const username = usernameOf(user);

  const loadProgress = useCallback(async (uid: string) => {
    if (!supabase) return;
    try {
      const [qs, ex, lp, rm, da] = await Promise.all([
        supabase.from("question_stats").select("qkey,seen,correct,last_correct").eq("user_id", uid),
        supabase.from("exam_attempts").select("taken_at,total,score,duration_s,breakdown")
          .eq("user_id", uid).order("taken_at", { ascending: false }).limit(30),
        supabase.from("lab_progress").select("lab_id,best_score,state,updated_at").eq("user_id", uid),
        supabase.from("roadmap_state").select("state").eq("user_id", uid),
        supabase.from("daily_activity").select("day,count").eq("user_id", uid),
      ]);
      if (qs.data) {
        const s: Record<string, QStat> = {};
        for (const r of qs.data) s[r.qkey] = { seen: r.seen, correct: r.correct, last_correct: r.last_correct };
        setStats(s);
      }
      if (ex.data) setExams(ex.data as ExamRecord[]);
      if (lp.data) {
        const l: Record<number, LabProgress> = {};
        for (const r of lp.data)
          l[r.lab_id] = {
            bestScore: r.best_score,
            completed: Boolean(r.state && (r.state as Record<string, unknown>).completed),
            state: (r.state as Record<string, unknown>) || {},
            updatedAt: r.updated_at,
          };
        setLabProgress(l);
      }
      if (rm.data?.[0]?.state) setRoadmap({ ...defaultRoadmap(), ...(rm.data[0].state as Roadmap) });
      if (da.data) {
        const d: Record<string, number> = {};
        for (const r of da.data) d[r.day] = r.count;
        setDaily(d);
      }
    } catch {
      showToast("Couldn't load your progress. Check your connection.");
    }
  }, [showToast]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try { const d = await loadData(); if (alive) setData(d); } catch { /* shown as loading error */ }
      if (supabase) {
        const { data: s } = await supabase.auth.getSession();
        if (alive && s.session) { setSession(s.session); await loadProgress(s.session.user.id); }
        supabase.auth.onAuthStateChange((_e, sess) => { if (alive) setSession(sess); });
      }
      if (alive) setReady(true);
    })();
    return () => { alive = false; };
  }, [loadProgress]);

  const signIn = useCallback(async (u: string, p: string) => {
    if (!supabase) return "Accounts are not switched on yet.";
    const { data: s, error } = await supabase.auth.signInWithPassword({
      email: usernameToEmail(u), password: p,
    });
    if (error) return /invalid/i.test(error.message)
      ? "Wrong username or password. Check both and try again." : error.message;
    setSession(s.session);
    if (s.user) await loadProgress(s.user.id);
    return "";
  }, [loadProgress]);

  const signUp = useCallback(async (u: string, p: string) => {
    if (!supabase) return "Accounts are not switched on yet.";
    const name = normalizeUsername(u);
    const { data: s, error } = await supabase.auth.signUp({
      email: usernameToEmail(name), password: p,
      options: { data: { username: name, display_name: name } },
    });
    if (error) return /already|registered/i.test(error.message)
      ? "That username is taken. Choose another one, or sign in." : error.message;
    if (!s.session) return "Account created, but sign-in is blocked. Ask your class admin to check the email confirmation setting.";
    setSession(s.session);
    return "";
  }, []);

  const signOut = useCallback(async () => {
    await supabase?.auth.signOut();
    setSession(null); setStats({}); setExams([]); setLabProgress({});
    setRoadmap(defaultRoadmap()); setDaily({});
  }, []);

  const persistDaily = useCallback(() => {
    if (!supabase || !user) return;
    const day = todayKey();
    void supabase.from("daily_activity").upsert(
      { user_id: user.id, profile: username, day, count: stateRef.current.daily[day] || 0 },
      { onConflict: "user_id,day" });
  }, [user, username]);

  const recordAnswer = useCallback((q: Question, correct: boolean) => {
    const k = qkey(q);
    setStats((prev) => {
      const s = prev[k] || { seen: 0, correct: 0, last_correct: null };
      const next = { seen: s.seen + 1, correct: s.correct + (correct ? 1 : 0), last_correct: correct };
      if (supabase && user) {
        void supabase.from("question_stats").upsert(
          { user_id: user.id, profile: username, qkey: k, ...next, updated_at: new Date().toISOString() },
          { onConflict: "user_id,qkey" });
      }
      return { ...prev, [k]: next };
    });
    setDaily((prev) => ({ ...prev, [todayKey()]: (prev[todayKey()] || 0) + 1 }));
    window.clearTimeout(dailyTimer.current);
    dailyTimer.current = window.setTimeout(persistDaily, 800);
  }, [user, username, persistDaily]);

  const recordExam = useCallback(async (r: ExamRecord) => {
    setExams((prev) => [r, ...prev]);
    if (supabase && user) {
      const { error } = await supabase.from("exam_attempts")
        .insert({ user_id: user.id, profile: username, ...r });
      if (error) showToast("Couldn't save the exam to your account.");
    }
  }, [user, username, showToast]);

  const saveRoadmap = useCallback((r: Roadmap) => {
    setRoadmap(r);
    if (supabase && user) {
      void supabase.from("roadmap_state").upsert(
        { user_id: user.id, profile: username, state: r, updated_at: new Date().toISOString() },
        { onConflict: "user_id" });
    }
  }, [user, username]);

  const saveLab = useCallback((labId: number, p: LabProgress) => {
    setLabProgress((prev) => ({ ...prev, [labId]: p }));
    if (supabase && user) {
      void supabase.from("lab_progress").upsert(
        {
          user_id: user.id, profile: username, lab_id: labId,
          best_score: Math.round(p.bestScore || 0),
          state: { ...p.state, completed: Boolean(p.completed), bestScore: p.bestScore },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,lab_id" });
    }
  }, [user, username]);

  const fetchLeaderboard = useCallback(async (): Promise<LeaderboardRow[] | null> => {
    if (!supabase || !user) return null;
    const { data: rows, error } = await supabase.rpc("leaderboard");
    if (error || !Array.isArray(rows)) return null;
    return rows as LeaderboardRow[];
  }, [user]);

  const callAi = useCallback(async (mode: string, context: unknown,
    messages: { role: string; content: string }[]) => {
    if (!supabase || !session) throw { code: "unauthorized" };
    const { data: res, error } = await supabase.functions.invoke("ai-tutor", {
      body: { mode, context, messages },
    });
    if (error) {
      let code = "upstream_error";
      try {
        const body = await (error as { context?: Response }).context?.json();
        if (body?.error) code = body.error;
        else if ((error as { context?: Response }).context?.status === 404) code = "not_deployed";
      } catch { /* keep default */ }
      throw { code };
    }
    if (!res?.reply) throw { code: "empty_reply" };
    return res.reply as string;
  }, [session]);

  const resetProgress = useCallback(async () => {
    if (supabase && user) {
      await Promise.all([
        supabase.from("question_stats").delete().eq("user_id", user.id),
        supabase.from("exam_attempts").delete().eq("user_id", user.id),
        supabase.from("lab_progress").delete().eq("user_id", user.id),
        supabase.from("roadmap_state").delete().eq("user_id", user.id),
        supabase.from("daily_activity").delete().eq("user_id", user.id),
      ]);
    }
    setStats({}); setExams([]); setLabProgress({}); setRoadmap(defaultRoadmap()); setDaily({});
  }, [user]);

  const value = useMemo<Store>(() => ({
    ready, data, user, username, stats, exams, labProgress, roadmap, daily,
    toast, showToast, signIn, signUp, signOut, recordAnswer, recordExam,
    saveRoadmap, saveLab, fetchLeaderboard, callAi, resetProgress,
  }), [ready, data, user, username, stats, exams, labProgress, roadmap, daily, toast,
    showToast, signIn, signUp, signOut, recordAnswer, recordExam, saveRoadmap,
    saveLab, fetchLeaderboard, callAi, resetProgress]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export { SUPABASE_ON, todayKey };
