"use strict";
/* CCNA Practice Test — CCNA 1 v7.0
   Five tabs: Home (Continue + Today), Learn (tools + the 0%-to-exam-ready
   path, one page per chapter), Practice (mixed / my mistakes / speed),
   Labs (Guide or Exam per lab), Exam (mock setup, history, exam gate).
   Learning layer: chapter lessons in clear English, question hints and
   "explain simply", lab guide mode with hint ladders, IOS command
   cheat sheet and a subnetting tutor (data/*.json, all optional).
   Accounts + progress: Supabase Auth/Postgres when configured in
   config.js (app gated behind sign-in); otherwise local name profiles
   in localStorage (offline/demo mode).
   Streak/XP/sound prefs are device-local. */

const CHAPTERS = {
  1: "Networking Today",
  2: "Basic Switch and End Device Configuration",
  3: "Protocols and Models",
  4: "Physical Layer",
  5: "Number Systems",
  6: "Data Link Layer",
  7: "Ethernet Switching",
  8: "Network Layer",
  9: "Address Resolution",
  10: "Basic Router Configuration",
  11: "IPv4 Addressing",
  12: "IPv6 Addressing",
  13: "ICMP",
  14: "Transport Layer",
  15: "Application Layer",
  16: "Network Security Fundamentals",
  17: "Build a Small Network",
};
const PASS_MARK = 70;
const SECONDS_PER_QUESTION = 72;

const cfg = window.CCNA_CONFIG || {};
const SUPABASE_ON = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);

let QUESTIONS = [];
let profile = SUPABASE_ON ? "" : (localStorage.getItem("ccna-profile") || "");
let authSession = null;       // Supabase Auth session when signed in
let authRefreshTimer = null;
/* Cache identity: account user id when signed in, else the local name. */
function cacheId() {
  return SUPABASE_ON && authSession ? authSession.user.id : profile;
}
let stats = {};        // qkey -> {seen, correct, last_correct}
let exams = [];        // exam history, newest first
let session = null;    // active practice/exam/flashcard/speed/subnet session
let LABS = [];
let labProgress = {};  // labId -> {bestScore, completed, state}
let labSession = null;
let labTimerId = null;
let roadmap = defaultRoadmap(); // per-profile roadmap state (see Roadmap section)
let dailyActivity = {};         // 'YYYY-MM-DD' -> questions answered that day
let muted = localStorage.getItem("ccna-muted") === "1";
let streak = { current: 0, best: 0, xp: 0 };
let audioCtx = null;
let suppressClickUntil = 0;

const $app = document.getElementById("app");
const qkey = (q) => `${q.num}v${q.variant || 0}`;
const chapterOf = (q) => parseInt(String(q.topic || "0").split(".")[0], 10) || 0;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function toast(msg) {
  const root = document.getElementById("toastRoot");
  root.innerHTML = `<div class="toast">${esc(msg)}</div>`;
  setTimeout(() => { root.innerHTML = ""; }, 2600);
}
function fmtTime(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? h + ":" : ""}${mm}:${String(sec).padStart(2, "0")}`;
}
const hasExhibit = (q) => Boolean((q.images && q.images.length) ||
  (q.options || []).some((o) => o.image));
function exhibitCount() {
  const files = new Set();
  for (const q of QUESTIONS) {
    for (const img of q.images || []) files.add(img.file);
    for (const o of q.options || []) if (o.image) files.add(o.image);
  }
  return files.size;
}
function exhibitBadgeHtml() {
  return `<span class="exhibit-badge">🖼 ${QUESTIONS.length} questions · ${exhibitCount()} exhibits from your PDF</span>`;
}

/* ───────────────────── streak, XP and sound (device-local) ───────────────────── */
function loadStreak() {
  try {
    streak = { current: 0, best: 0, xp: 0,
      ...JSON.parse(localStorage.getItem(`ccna-streak-${cacheId()}`) || "{}") };
  } catch (e) { streak = { current: 0, best: 0, xp: 0 }; }
}
function saveStreak() {
  try { localStorage.setItem(`ccna-streak-${cacheId()}`, JSON.stringify(streak)); } catch (e) {}
}
function awardAnswer(isCorrect, baseXp = 10, silent = false) {
  let gained = 0;
  if (isCorrect) {
    streak.current += 1;
    streak.best = Math.max(streak.best, streak.current);
    gained = baseXp + Math.min(20, Math.max(0, streak.current - 1) * 2);
    streak.xp += gained;
  } else {
    streak.current = 0;
  }
  if (session) session.xp = (session.xp || 0) + gained;
  saveStreak();
  updateChrome();
  if (!silent) playTone(isCorrect);
  return gained;
}
function playTone(isCorrect) {
  if (muted) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx = audioCtx || new AC();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const notes = isCorrect ? [659.25, 880] : [220, 164.81];
    notes.forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const t = audioCtx.currentTime + i * 0.09;
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.08, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t); osc.stop(t + 0.18);
    });
  } catch (e) { /* sound is optional */ }
}
function sessionHudHtml() {
  return `<span class="hud" title="Current streak and session XP">🔥 ${streak.current} streak · ⭐ ${session ? session.xp || 0 : 0} XP</span>`;
}
function animateCount(el, target, suffix = "%") {
  if (!el || target === null || target === undefined) return;
  const start = performance.now(), dur = 700;
  const step = (now) => {
    const t = Math.min(1, (now - start) / dur);
    el.textContent = `${Math.round(target * (1 - Math.pow(1 - t, 3)))}${suffix}`;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function animateBars(scope = document) {
  requestAnimationFrame(() => {
    scope.querySelectorAll(".bar > div[data-width]").forEach((bar) => {
      bar.style.width = `${bar.dataset.width}%`;
    });
  });
}

/* ───────────────────── exhibit viewer (pinch / pan / double-tap) ───────────────────── */
function openExhibitViewer(src, alt = "Exhibit") {
  const root = document.getElementById("viewerRoot");
  if (!root) return;
  root.innerHTML = `
    <div class="viewer-backdrop" id="viewerBackdrop" role="dialog" aria-label="Exhibit viewer">
      <button class="viewer-close" id="viewerClose" aria-label="Close exhibit">✕</button>
      <div class="viewer-stage" id="viewerStage">
        <img class="viewer-img" id="viewerImg" src="${esc(src)}" alt="${esc(alt)}" draggable="false">
      </div>
      <div class="viewer-hint">Pinch or scroll to zoom · drag to pan · double-tap to reset</div>
    </div>`;
  const stage = document.getElementById("viewerStage");
  const img = document.getElementById("viewerImg");
  let scale = 1, tx = 0, ty = 0;
  const pointers = new Map();
  let lastPinch = 0, lastTap = 0, moved = false;
  const apply = () => { img.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`; };
  const clamp = () => {
    scale = Math.min(6, Math.max(1, scale));
    if (scale === 1) { tx = 0; ty = 0; }
    apply();
  };
  const close = () => { root.innerHTML = ""; };
  document.getElementById("viewerClose").onclick = close;
  document.getElementById("viewerBackdrop").addEventListener("pointerdown", (e) => {
    if (e.target.id === "viewerBackdrop") close();
  });
  stage.addEventListener("wheel", (e) => {
    e.preventDefault();
    scale *= e.deltaY < 0 ? 1.12 : 0.89;
    clamp();
  }, { passive: false });
  stage.addEventListener("pointerdown", (e) => {
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = false;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      lastPinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  stage.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (lastPinch) scale *= dist / lastPinch;
      lastPinch = dist;
      moved = true;
      clamp();
    } else if (pointers.size === 1 && scale > 1) {
      tx += e.clientX - prev.x;
      ty += e.clientY - prev.y;
      if (Math.abs(e.clientX - prev.x) + Math.abs(e.clientY - prev.y) > 2) moved = true;
      apply();
    }
  });
  const release = (e) => {
    const wasTap = pointers.size === 1 && !moved;
    pointers.delete(e.pointerId);
    lastPinch = 0;
    if (wasTap && e.type === "pointerup") {
      const now = Date.now();
      if (now - lastTap < 320) {
        if (scale > 1) { scale = 1; tx = 0; ty = 0; }
        else scale = 2.5;
        clamp();
        lastTap = 0;
      } else lastTap = now;
    }
  };
  stage.addEventListener("pointerup", release);
  stage.addEventListener("pointercancel", release);
  apply();
}
if (document.addEventListener) {
  document.addEventListener("click", (e) => {
    const img = e.target.closest ? e.target.closest("[data-zoom]") : null;
    if (!img) return;
    e.preventDefault();
    e.stopPropagation();
    openExhibitViewer(img.dataset.zoom, img.alt || "Exhibit");
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const root = document.getElementById("viewerRoot");
      if (root && root.innerHTML) { root.innerHTML = ""; return; }
    }
    handleKeyboard(e);
  });
}

/* ───────────────────────── storage ───────────────────────── */
async function sbFetch(path, options = {}, retried = false) {
  const token = authSession ? authSession.access_token : cfg.SUPABASE_ANON_KEY;
  const res = await fetch(`${cfg.SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: cfg.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  if (res.status === 401 && authSession && !retried) {
    if (await refreshAuthSession()) return sbFetch(path, options, true);
    await signOut("Your session expired — sign in again to keep syncing.");
    throw new Error("Session expired");
  }
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
function localKey(kind) { return `ccna-${kind}-${cacheId()}`; }
function saveLocal() {
  try {
    localStorage.setItem(localKey("stats"), JSON.stringify(stats));
    localStorage.setItem(localKey("exams"), JSON.stringify(exams));
    localStorage.setItem(localKey("labs"), JSON.stringify(labProgress));
    localStorage.setItem(localKey("roadmap"), JSON.stringify(roadmap));
    localStorage.setItem(localKey("daily"), JSON.stringify(dailyActivity));
  } catch (e) { /* storage full/blocked — ignore */ }
}
function loadLocal() {
  try {
    stats = JSON.parse(localStorage.getItem(localKey("stats")) || "{}");
    exams = JSON.parse(localStorage.getItem(localKey("exams")) || "[]");
    labProgress = JSON.parse(localStorage.getItem(localKey("labs")) || "{}");
    roadmap = { ...defaultRoadmap(),
      ...JSON.parse(localStorage.getItem(localKey("roadmap")) || "{}") };
    dailyActivity = JSON.parse(localStorage.getItem(localKey("daily")) || "{}");
  } catch (e) {
    stats = {}; exams = []; labProgress = {};
    roadmap = defaultRoadmap(); dailyActivity = {};
  }
}
async function loadProgress() {
  loadLocal();
  loadStreak();
  if (!SUPABASE_ON || !authSession) return;
  try {
    const rows = await sbFetch(
      `question_stats?user_id=eq.${authSession.user.id}&select=qkey,seen,correct,last_correct`);
    stats = {};
    for (const r of rows) stats[r.qkey] = { seen: r.seen, correct: r.correct, last_correct: r.last_correct };
    exams = await sbFetch(
      `exam_attempts?user_id=eq.${authSession.user.id}&select=taken_at,total,score,duration_s,breakdown&order=taken_at.desc&limit=30`);
    saveLocal();
  } catch (e) {
    console.warn(e);
    toast("Couldn't reach Supabase — using progress saved on this device.");
  }
  if (SUPABASE_ON && authSession) {
    try {
      const labRows = await sbFetch(
        `lab_progress?user_id=eq.${authSession.user.id}&select=lab_id,best_score,state,updated_at`);
      for (const r of labRows) {
        labProgress[r.lab_id] = {
          bestScore: r.best_score,
          completed: Boolean(r.state && r.state.completed),
          state: r.state || {},
          updatedAt: r.updated_at,
        };
      }
      saveLocal();
    } catch (e) {
      console.warn("lab_progress unavailable (re-run supabase/schema.sql):", e);
    }
  }
  if (SUPABASE_ON && authSession) {
    try {
      const rmRows = await sbFetch(
        `roadmap_state?user_id=eq.${authSession.user.id}&select=state`);
      if (rmRows.length && rmRows[0].state) {
        roadmap = { ...defaultRoadmap(), ...rmRows[0].state };
      }
      const dayRows = await sbFetch(
        `daily_activity?user_id=eq.${authSession.user.id}&select=day,count`);
      for (const r of dayRows) {
        dailyActivity[r.day] = Math.max(dailyActivity[r.day] || 0, r.count || 0);
      }
      saveLocal();
    } catch (e) {
      console.warn("roadmap tables unavailable (re-run supabase/schema.sql):", e);
      toast("Saving problem in Supabase — re-run supabase/schema.sql. Your progress is saved on this device for now.");
    }
  }
}
async function persistStats(qkeys) {
  saveLocal();
  if (!SUPABASE_ON || !authSession) return;
  const rows = qkeys.map((k) => ({
    user_id: authSession.user.id, profile, qkey: k,
    seen: stats[k].seen, correct: stats[k].correct,
    last_correct: stats[k].last_correct,
    updated_at: new Date().toISOString(),
  }));
  try {
    await sbFetch("question_stats?on_conflict=user_id,qkey", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify(rows),
    });
  } catch (e) {
    console.warn(e);
    toast("Couldn't save to Supabase — progress kept on this device.");
  }
}
async function persistExam(record) {
  exams.unshift(record);
  saveLocal();
  if (!SUPABASE_ON || !authSession) return;
  try {
    await sbFetch("exam_attempts", { method: "POST", body: JSON.stringify({ user_id: authSession.user.id, profile, ...record }) });
  } catch (e) {
    console.warn(e);
    toast("Couldn't save exam to Supabase — kept on this device.");
  }
}
function recordAnswer(q, isCorrect) {
  const k = qkey(q);
  const s = stats[k] || { seen: 0, correct: 0, last_correct: null };
  s.seen += 1;
  if (isCorrect) s.correct += 1;
  s.last_correct = isCorrect;
  stats[k] = s;
  bumpDaily(1);
  return k;
}

/* ───────────────────────── accounts (Supabase Auth) ─────────────────────────
   When Supabase is configured in config.js the app is gated behind a real
   username + password account. Supabase Auth is email-based underneath, so
   the app maps each username to a synthetic address
   (username@users.ccna-practice.app) for Auth calls only; classmates never
   see or type an email, and no email is collected. Progress is private per
   account (row-level security, auth.uid() = user_id). Without Supabase
   config the app stays in local name-profile mode. */
const AUTH_STORAGE_KEY = "ccna-auth-session";
const USERNAME_DOMAIN = "users.ccna-practice.app";
const USERNAME_RE = /^[a-z0-9_.]{3,20}$/;

function normalizeUsername(value) {
  return String(value || "").trim().toLowerCase();
}
function validateUsername(username) {
  if (!username) return "Choose a username.";
  if (username.length < 3 || username.length > 20)
    return "Username must be 3–20 characters long.";
  if (!USERNAME_RE.test(username))
    return "Username can only use lowercase letters, numbers, underscores and dots — no spaces or @ symbols.";
  return "";
}
function usernameToEmail(username) {
  return `${normalizeUsername(username)}@${USERNAME_DOMAIN}`;
}
function usernameOf(user) {
  if (!user) return "";
  const meta = user.user_metadata || {};
  if (meta.username) return normalizeUsername(meta.username);
  const email = String(user.email || "");
  return email.endsWith(`@${USERNAME_DOMAIN}`) ? email.slice(0, -(USERNAME_DOMAIN.length + 1)) : "";
}
function displayNameOf(user) {
  if (!user) return "";
  const meta = user.user_metadata || {};
  return meta.display_name || usernameOf(user) || meta.full_name || "Student";
}
function normalizeSession(data) {
  if (!data || !data.access_token || !data.user) return null;
  const expiresAt = data.expires_at
    ? (data.expires_at > 1e12 ? data.expires_at : data.expires_at * 1000)
    : Date.now() + (data.expires_in || 3600) * 1000;
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token || "",
    expires_at: expiresAt,
    user: data.user,
  };
}
function saveAuthSession() {
  try {
    if (authSession) localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(authSession));
    else localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch (e) { /* ignore */ }
}
function restoreAuthSession() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (s && s.access_token && s.user && s.user.id) return s;
  } catch (e) { /* ignore */ }
  return null;
}
function scheduleAuthRefresh() {
  if (authRefreshTimer) { clearTimeout(authRefreshTimer); authRefreshTimer = null; }
  if (!authSession) return;
  const delay = Math.max(5000, authSession.expires_at - Date.now() - 60000);
  authRefreshTimer = setTimeout(() => { refreshAuthSession(); }, delay);
}
function setAuthSession(data) {
  authSession = normalizeSession(data);
  saveAuthSession();
  scheduleAuthRefresh();
  return authSession;
}
async function authFetch(path, options = {}, token) {
  const res = await fetch(`${cfg.SUPABASE_URL}/auth/v1/${path}`, {
    ...options,
    headers: {
      apikey: cfg.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token || cfg.SUPABASE_ANON_KEY}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
  if (!res.ok) {
    const err = new Error(friendlyAuthError(res.status, body));
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}
function friendlyAuthError(status, body) {
  const code = String((body && (body.code || body.error_code)) || "").toLowerCase();
  const msg = String((body && (body.msg || body.message || body.error_description || body.error)) || "");
  const hay = `${code} ${msg}`.toLowerCase();
  if (hay.includes("invalid_credentials") || hay.includes("invalid login credentials"))
    return "Wrong username or password. Check both and try again.";
  if (hay.includes("email_not_confirmed") || hay.includes("email not confirmed"))
    return "This account can't sign in yet. Ask your class admin to check that “Confirm email” is turned off in Supabase.";
  if (hay.includes("already") && (hay.includes("registered") || hay.includes("exists")))
    return "That username is already taken. Sign in instead, or choose another username.";
  if (hay.includes("weak_password") || hay.includes("password should be") ||
      hay.includes("password is too") || hay.includes("at least"))
    return "That password is too weak — use at least 6 characters (longer is better).";
  if (hay.includes("rate_limit") || hay.includes("too many") || status === 429)
    return "Too many attempts — wait a minute and try again.";
  if (hay.includes("signup_disabled") || hay.includes("signups not allowed"))
    return "Sign-ups are turned off in Supabase (Authentication → Providers → Email). Ask your class admin to enable them.";
  if (hay.includes("invalid") && (hay.includes("email") || hay.includes("username")))
    return "That username doesn't look valid. Use 3–20 lowercase letters, numbers, underscores or dots.";
  if (status >= 500) return "Supabase had a problem — try again in a moment.";
  return msg || "Something went wrong. Check your connection and try again.";
}
async function refreshAuthSession() {
  if (!authSession || !authSession.refresh_token) return false;
  try {
    const data = await authFetch("token?grant_type=refresh_token", {
      method: "POST",
      body: JSON.stringify({ refresh_token: authSession.refresh_token }),
    });
    return Boolean(setAuthSession(data));
  } catch (e) {
    console.warn("Session refresh failed:", e);
    return false;
  }
}
async function ensureFreshSession() {
  if (!authSession) return false;
  if (authSession.expires_at - Date.now() > 60000) return true;
  return refreshAuthSession();
}
function clearInMemoryProgress() {
  stopAllTimers();
  session = null;
  labSession = null;
  stats = {}; exams = []; labProgress = {};
  roadmap = defaultRoadmap(); dailyActivity = {};
  streak = { current: 0, best: 0, xp: 0 };
}
async function signOut(notice) {
  const token = authSession && authSession.access_token;
  authSession = null;
  saveAuthSession();
  scheduleAuthRefresh();
  profile = "";
  clearInMemoryProgress();
  updateChrome();
  showAuth("signin", notice || "");
  if (token) {
    try {
      await authFetch("logout", { method: "POST", body: "{}" }, token);
    } catch (e) { /* already signed out locally */ }
  }
}
async function enterApp() {
  document.body.classList.remove("auth-gated");
  profile = displayNameOf(authSession && authSession.user);
  updateChrome();
  await loadProgress();
  updateChrome();
  showHome();
}
function authField(id, label, type, attrs = "") {
  return `<label class="auth-field"><span>${label}</span>
    <input id="${id}" type="${type}" ${attrs}></label>`;
}
function passwordField(id, label, autocomplete) {
  return `<label class="auth-field"><span>${label}</span>
    <span class="pw-wrap">
      <input id="${id}" type="password" autocomplete="${autocomplete}" minlength="6">
      <button type="button" class="pw-toggle" data-pw="${id}" aria-label="Show password">Show</button>
    </span></label>`;
}
function wirePasswordToggles(root) {
  root.querySelectorAll("[data-pw]").forEach((btn) => {
    btn.onclick = () => {
      const input = document.getElementById(btn.dataset.pw);
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.textContent = show ? "Hide" : "Show";
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      input.focus();
    };
  });
}
function showAuth(view = "signin", notice = "") {
  stopAllTimers();
  document.body.classList.add("auth-gated");
  if (view !== "signup") view = "signin";
  const titles = {
    signin: "Welcome back",
    signup: "Create your account",
  };
  const subs = {
    signin: "Sign in with your username to pick up your path, labs and exam history.",
    signup: "Pick a username and password — no email needed. Your progress is private to you and follows you across devices.",
  };
  const body = `
      <div class="auth-tabs" role="tablist">
        <button type="button" class="auth-tab ${view === "signin" ? "active" : ""}" id="tabSignin">Sign in</button>
        <button type="button" class="auth-tab ${view === "signup" ? "active" : ""}" id="tabSignup">Create account</button>
      </div>
      <form id="authForm" novalidate>
        ${authField("authUsername", "Username", "text",
          'placeholder="e.g. matthew_01" maxlength="20" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false"')}
        ${view === "signup"
          ? `<p class="muted small auth-note">3–20 characters: lowercase letters, numbers, underscores and dots. This is also the name shown in the app.</p>`
          : ""}
        ${passwordField("authPassword", "Password",
          view === "signup" ? "new-password" : "current-password")}
        ${view === "signup" ? passwordField("authPassword2", "Confirm password", "new-password") : ""}
        <div class="auth-error" id="authError" hidden></div>
        <button class="btn block auth-submit" id="authSubmit" type="submit">
          ${view === "signup" ? "Create account" : "Sign in"}</button>
      </form>
      ${view === "signin"
        ? `<p class="muted small auth-note">Forgotten your password? Ask your class admin to reset it. There is no email reset, so keep your password somewhere safe.</p>`
        : `<p class="muted small auth-note">Classmates: everyone creates their own username — progress is never shared between accounts. Save your password somewhere safe; it can't be reset by email.</p>`}`;
  $app.innerHTML = `
    <div class="auth-wrap">
      <div class="card auth-card">
        <div class="auth-hero">
          <span class="brand-mark auth-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2.4"/><circle cx="5" cy="19" r="2.4"/><circle cx="19" cy="19" r="2.4"/><path d="M12 7.4 6.2 16.8M12 7.4l5.8 9.4M7.4 19h9.2"/></svg>
          </span>
          <h1>${titles[view]}</h1>
          <p class="muted">${subs[view]}</p>
        </div>
        ${notice ? `<div class="auth-notice">${esc(notice)}</div>` : ""}
        ${body}
      </div>
      <p class="muted small auth-foot">CCNA 1 v7.0 · ${QUESTIONS.length} questions · 5 practical labs · 0% to exam-ready</p>
    </div>`;
  wirePasswordToggles($app);
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  on("tabSignin", () => showAuth("signin"));
  on("tabSignup", () => showAuth("signup"));
  const form = document.getElementById("authForm");
  if (!form) return;
  const errorBox = document.getElementById("authError");
  const submitBtn = document.getElementById("authSubmit");
  const fail = (msg) => {
    errorBox.textContent = msg;
    errorBox.hidden = false;
    submitBtn.disabled = false;
    submitBtn.textContent = submitBtn.dataset.label;
  };
  submitBtn.dataset.label = submitBtn.textContent.trim();
  form.onsubmit = async (e) => {
    e.preventDefault();
    errorBox.hidden = true;
    const usernameInput = document.getElementById("authUsername");
    const username = normalizeUsername(usernameInput ? usernameInput.value : "");
    if (usernameInput) usernameInput.value = username;
    const usernameError = validateUsername(username);
    if (usernameError) return fail(usernameError);
    const password = document.getElementById("authPassword")
      ? document.getElementById("authPassword").value : "";
    if (password.length < 6)
      return fail("Password needs at least 6 characters.");
    if (view === "signup" && password !== document.getElementById("authPassword2").value)
      return fail("Those passwords don't match.");
    const email = usernameToEmail(username);
    submitBtn.disabled = true;
    submitBtn.textContent = "Please wait…";
    try {
      if (view === "signup") {
        const data = await authFetch("signup", {
          method: "POST",
          body: JSON.stringify({
            email, password,
            data: { username, display_name: username },
          }),
        });
        if (data && data.access_token && data.user) {
          setAuthSession(data);
          toast(`Welcome, ${displayNameOf(data.user)}!`);
          await enterApp();
        } else if (data && data.user && Array.isArray(data.user.identities) &&
                   data.user.identities.length === 0) {
          fail("That username is already taken. Sign in instead, or choose another username.");
        } else {
          fail("Your account was created but sign-in is blocked. Ask your class admin to turn off “Confirm email” in Supabase — username accounts can't receive confirmation emails.");
        }
      } else {
        const data = await authFetch("token?grant_type=password", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        setAuthSession(data);
        toast(`Welcome back, ${displayNameOf(data.user)}!`);
        await enterApp();
      }
    } catch (err) {
      console.warn("Auth error:", err);
      fail(err.message || "Something went wrong. Try again.");
    }
  };
  const first = $app.querySelector(".auth-card input");
  if (first) first.focus();
}
function showAccountModal() {
  const root = document.getElementById("modalRoot");
  const user = authSession && authSession.user;
  root.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal" role="dialog" aria-label="Your account">
        <h2>👤 ${esc(profile)}</h2>
        <p class="muted small">@${esc(usernameOf(user) || profile)}<br>
        Signed in — your progress syncs to your account and only you can see it.
        Forgotten your password? Ask your class admin to reset it.</p>
        <div class="btn-row">
          <button class="btn secondary" id="accountClose">Close</button>
          <button class="btn danger" id="accountSignOut">Sign out</button>
        </div>
        <button class="btn danger block" id="accountReset" style="margin-top:.6rem">Reset my progress</button>
      </div>
    </div>`;
  document.getElementById("accountClose").onclick = () => { root.innerHTML = ""; };
  document.getElementById("accountReset").onclick = confirmReset;
  document.getElementById("accountSignOut").onclick = async () => {
    root.innerHTML = "";
    await signOut("You've signed out. See you soon!");
  };
}
/* ─────────────────── local profiles (offline mode) ─────────────────── */
function knownProfiles() {
  try { return JSON.parse(localStorage.getItem("ccna-profiles") || "[]"); }
  catch (e) { return []; }
}
function rememberProfile(name) {
  const list = knownProfiles();
  if (!list.includes(name)) {
    list.push(name);
    localStorage.setItem("ccna-profiles", JSON.stringify(list));
  }
}
function showProfileModal(firstRun = false) {
  const root = document.getElementById("modalRoot");
  const list = knownProfiles();
  root.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal" role="dialog" aria-label="Choose profile">
        <h2>${firstRun ? "Who's studying?" : "Switch profile"}</h2>
        <p class="muted small">Offline mode: progress is tracked per name on this device only.
        Add your Supabase URL + anon key in config.js for real accounts that sync across devices.</p>
        ${list.length ? `<div class="profile-list">${list.map((n) =>
          `<button class="btn secondary block" data-profile="${esc(n)}">${esc(n)}</button>`).join("")}</div>` : ""}
        <input type="text" id="profileName" placeholder="Your name" maxlength="40" autocomplete="name">
        <div class="btn-row">
          ${firstRun ? "" : `<button class="btn secondary" id="profileCancel">Cancel</button>`}
          <button class="btn" id="profileSave">Start</button>
        </div>
        ${firstRun ? "" : `<button class="btn danger block" id="profileReset" style="margin-top:.6rem">Reset my progress</button>`}
      </div>
    </div>`;
  const input = document.getElementById("profileName");
  input.focus();
  const choose = async (name) => {
    name = String(name || "").trim();
    if (!name) { input.focus(); return; }
    profile = name;
    localStorage.setItem("ccna-profile", profile);
    rememberProfile(profile);
    root.innerHTML = "";
    updateChrome();
    await loadProgress();
    showHome();
  };
  document.getElementById("profileSave").onclick = () => choose(input.value);
  input.onkeydown = (e) => { if (e.key === "Enter") choose(input.value); };
  root.querySelectorAll("[data-profile]").forEach((b) => { b.onclick = () => choose(b.dataset.profile); });
  const cancel = document.getElementById("profileCancel");
  if (cancel) cancel.onclick = () => { root.innerHTML = ""; };
  const resetBtn = document.getElementById("profileReset");
  if (resetBtn) resetBtn.onclick = confirmReset;
}
function updateChrome() {
  const streakChip = document.getElementById("streakChip");
  if (streakChip) streakChip.textContent = `🔥 ${streak.current} · ⭐ ${streak.xp}`;
  const accChip = document.getElementById("accuracyChip");
  if (accChip) {
    const acc = typeof overallAccuracy === "function" ? overallAccuracy() : null;
    accChip.textContent = acc === null ? "" : `${acc}% accuracy`;
  }
  document.getElementById("profileBtn").textContent = profile ? `👤 ${profile}` : "👤 Profile";
  const soundBtn = document.getElementById("soundBtn");
  if (soundBtn) {
    soundBtn.textContent = muted ? "🔇" : "🔊";
    soundBtn.title = muted ? "Sound off — tap to unmute" : "Sound on — tap to mute";
    soundBtn.setAttribute("aria-label", soundBtn.title);
  }
  const badge = document.getElementById("storageBadge");
  badge.textContent = SUPABASE_ON ? "☁ Account" : "This device";
  badge.classList.toggle("on", SUPABASE_ON && Boolean(authSession));
  badge.title = SUPABASE_ON
    ? "Signed in — progress syncs to your Supabase account"
    : "Offline mode: progress is saved in this browser only. Add Supabase keys in config.js for accounts.";
}

/* ───────────────────────── derived progress ───────────────────────── */
function chapterStats() {
  const byCh = {};
  for (const q of QUESTIONS) {
    const ch = chapterOf(q);
    byCh[ch] = byCh[ch] || { total: 0, seen: 0, correct: 0 };
    byCh[ch].total += 1;
    const s = stats[qkey(q)];
    if (s) { byCh[ch].seen += s.seen; byCh[ch].correct += s.correct; }
  }
  return byCh;
}
function mistakesPool() {
  return QUESTIONS.filter((q) => stats[qkey(q)] && stats[qkey(q)].last_correct === false);
}

/* ───────────────────────── home ───────────────────────── */
function overallAccuracy() {
  const attempted = Object.values(stats).reduce((a, s) => a + s.seen, 0);
  const correctTotal = Object.values(stats).reduce((a, s) => a + s.correct, 0);
  return attempted ? Math.round((correctTotal / attempted) * 100) : null;
}
function setActiveTab(name) {
  document.body.classList.remove("focus-mode");
  document.querySelectorAll("#tabbar .tab").forEach((t) =>
    t.classList.toggle("active", t.dataset.tab === name));
}
/* Exam and lab screens hide the tab bar; their Exit button is the way out. */
function setFocusMode() { document.body.classList.add("focus-mode"); }
/* Where a finished activity sends you back to (its logical parent). */
function returnTarget(s, label, fn) {
  return (s && s.returnTo) || { label, fn };
}

/* Results screens must never feel like a dead end: clear next-step buttons
   at the TOP (before any long review list) and again at the bottom, with
   the tab bar always visible. */
function summaryActionsHtml(prefix, actions) {
  return `<div class="btn-row summary-actions">${actions.map((a, i) =>
    `<button class="btn${a.primary ? "" : " secondary"}" id="${prefix}${i}">${esc(a.label)}</button>`).join("")}</div>`;
}
function wireSummaryActions(prefix, actions) {
  actions.forEach((a, i) => {
    const btn = document.getElementById(`${prefix}${i}`);
    if (btn) btn.onclick = a.fn;
  });
}
function showSummaryTab(tab) { setActiveTab(tab); updateChrome(); }

/* ───────────────────────── class leaderboard ─────────────────────────
   Fun ranking for the class. Data comes from the leaderboard() function
   in Supabase (see supabase/leaderboard.sql), which only shares each
   person's username, best mock score, exam count, questions answered
   and accuracy. If that SQL has not been run yet, the screen says so
   kindly instead of breaking. */
let leaderboardRows = null;   // cached rows from Supabase, or null
let leaderboardState = "idle"; // idle | loading | ready | off | error
async function loadLeaderboard() {
  if (!SUPABASE_ON || !authSession) { leaderboardState = "local"; return; }
  leaderboardState = "loading";
  try {
    const rows = await sbFetch("rpc/leaderboard", {
      method: "POST", body: JSON.stringify({}),
    });
    leaderboardRows = Array.isArray(rows) ? rows : [];
    leaderboardState = "ready";
  } catch (e) {
    console.warn("Leaderboard unavailable:", e);
    leaderboardRows = null;
    leaderboardState = "off";
  }
}
function ownLeaderboardRow() {
  const answered = Object.values(stats).reduce((a, x) => a + (x.seen || 0), 0);
  const correct = Object.values(stats).reduce((a, x) => a + (x.correct || 0), 0);
  let best = null;
  for (const e of exams) {
    const pct = e.total ? (e.score / e.total) * 100 : 0;
    if (!best || pct > best.pct ||
        (pct === best.pct && e.total > best.total) ||
        (pct === best.pct && e.total === best.total &&
         String(e.taken_at) < String(best.at))) {
      best = { pct, total: e.total, at: e.taken_at };
    }
  }
  return {
    username: profile || "You",
    best_mock_pct: best ? Math.round(best.pct * 10) / 10 : null,
    best_mock_total: best ? best.total : null,
    best_mock_at: best ? best.at : null,
    exam_count: exams.length,
    questions_answered: answered,
    accuracy_pct: answered ? Math.round((correct / answered) * 1000) / 10 : null,
    is_me: true,
  };
}
function sortLeaderboard(rows, view) {
  const list = rows.slice();
  if (view === "active") {
    return list
      .filter((r) => Number(r.questions_answered) > 0)
      .sort((a, b) =>
        (Number(b.questions_answered) - Number(a.questions_answered)) ||
        ((Number(b.accuracy_pct) || 0) - (Number(a.accuracy_pct) || 0)) ||
        String(a.username).localeCompare(String(b.username)));
  }
  return list
    .filter((r) => r.best_mock_pct !== null && r.best_mock_pct !== undefined)
    .sort((a, b) =>
      (Number(b.best_mock_pct) - Number(a.best_mock_pct)) ||
      ((Number(b.best_mock_total) || 0) - (Number(a.best_mock_total) || 0)) ||
      String(a.best_mock_at || "9999").localeCompare(String(b.best_mock_at || "9999")) ||
      String(a.username).localeCompare(String(b.username)));
}
function leaderboardRowsHtml(rows, view) {
  const medals = ["🥇", "🥈", "🥉"];
  if (!rows.length) {
    return `<p class="muted">${view === "active"
      ? "No one has answered questions yet. Answer some questions and you will be first!"
      : "No mock exam scores yet. Take a mock exam and you will be first!"}</p>`;
  }
  return rows.map((r, i) => {
    const main = view === "active"
      ? `${Number(r.questions_answered).toLocaleString()} questions`
      : (r.best_mock_pct === null || r.best_mock_pct === undefined
          ? "No mock yet" : `${Math.round(Number(r.best_mock_pct))}%`);
    const sub = view === "active"
      ? `${r.accuracy_pct === null || r.accuracy_pct === undefined ? "—" : Math.round(Number(r.accuracy_pct)) + "% correct"}`
      : `best mock · ${Number(r.exam_count) || 0} mock${Number(r.exam_count) === 1 ? "" : "s"} taken`;
    return `<div class="leader-row${r.is_me ? " me" : ""}">
      <span class="leader-rank">${medals[i] || (i + 1)}</span>
      <span class="leader-name">${esc(r.username)}${r.is_me ? ` <span class="tag good">You</span>` : ""}</span>
      <span class="leader-score"><strong>${esc(main)}</strong><small>${esc(sub)}</small></span>
    </div>`;
  }).join("");
}
async function showLeaderboard(view = "best") {
  stopAllTimers();
  session = null;
  showSummaryTab("home");
  const render = () => {
    let body = "";
    if (leaderboardState === "loading") {
      body = `<p class="muted">Loading the leaderboard…</p>`;
    } else if (leaderboardState === "off") {
      body = `<p class="muted">🏆 The leaderboard is not switched on yet.
        Ask your teacher or class admin to switch it on — it takes one minute.
        Your own results are below.</p>
        ${leaderboardRowsHtml([ownLeaderboardRow()], view)}`;
    } else if (leaderboardState === "local" || !SUPABASE_ON || !authSession) {
      body = `<p class="muted">🏆 The class leaderboard needs an account, so everyone
        can see the same table. On this device you can see your own results:</p>
        ${leaderboardRowsHtml([ownLeaderboardRow()], view)}`;
    } else {
      body = leaderboardRowsHtml(sortLeaderboard(leaderboardRows || [], view), view) +
        `<p class="muted small" style="margin-top:.8rem">${view === "best"
          ? "Best mock exam score wins. If two scores are the same, the longer exam wins, then the person who got it first."
          : "Most questions answered wins. Your accuracy is shown next to your name."}</p>`;
    }
    $app.innerHTML = `
      <button class="btn secondary" id="leaderBack" style="margin-bottom:.9rem">← Home</button>
      <h1>🏆 Class leaderboard</h1>
      <p class="muted">See how you are doing next to your classmates. Friendly competition — keep going!</p>
      <div class="choice-row" role="tablist" aria-label="Leaderboard view">
        <button class="pill ${view === "best" ? "selected" : ""}" id="leaderBest">🎯 Best mock score</button>
        <button class="pill ${view === "active" ? "selected" : ""}" id="leaderActive">🔥 Most active</button>
      </div>
      <div class="card">${body}</div>
      <div class="btn-row">
        <button class="btn secondary" id="leaderExam">Take a mock exam</button>
        <button class="btn" id="leaderPractice">Practise questions</button>
      </div>`;
    document.getElementById("leaderBack").onclick = showHome;
    document.getElementById("leaderBest").onclick = () => showLeaderboard("best");
    document.getElementById("leaderActive").onclick = () => showLeaderboard("active");
    document.getElementById("leaderExam").onclick = showExamSetup;
    document.getElementById("leaderPractice").onclick = showPractice;
    window.scrollTo(0, 0);
  };
  render();
  if (SUPABASE_ON && authSession && leaderboardState !== "ready") {
    await loadLeaderboard();
    render();
  } else if (SUPABASE_ON && authSession) {
    loadLeaderboard().then(render).catch(() => {});
  }
}
function leaderboardCardHtml() {
  return `<button class="alert-card leaderboard-card" id="leaderboardCard">
    <span class="alert-ico" aria-hidden="true">🏆</span>
    <span><strong>Class leaderboard</strong><br>
    <span class="muted small">Best mock scores and most active classmates. Where are you?</span></span>
    <span class="alert-cta">See table →</span>
  </button>`;
}
function wireLeaderboardCard() {
  const card = document.getElementById("leaderboardCard");
  if (card) card.onclick = () => showLeaderboard("best");
}

function examHistoryHtml(limit = 10) {
  if (!exams.length) return `<p class="muted">No mock exams yet — your results will appear here.</p>`;
  return exams.slice(0, limit).map((e) => {
    const pct = Math.round((e.score / e.total) * 100);
    const when = new Date(e.taken_at).toLocaleString(undefined,
      { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    return `<div class="history-row">
      <span>${esc(when)} · ${e.total} questions · ${fmtTime(e.duration_s)}</span>
      <strong class="${pct >= PASS_MARK ? "tag good" : "tag bad"}">${e.score}/${e.total} · ${pct}%</strong>
    </div>`;
  }).join("");
}
function modeCardHtml(id, mode, icon, title, sub, cta, wide = false) {
  return `<button class="mode-card${wide ? " wide" : ""}" data-mode="${mode}" id="${id}">
    <span class="mode-ico" aria-hidden="true">${icon}</span>
    <span class="mode-title">${title}</span>
    <span class="mode-sub">${sub}</span>
    <span class="mode-cta">${cta}</span>
  </button>`;
}
/* One simple label for the big Continue button on Home. */
function continueLabel(action) {
  if (action.kind === "lesson") return `Continue: Chapter ${action.chapter} lesson`;
  if (action.kind === "flashcards") return `Continue: Chapter ${action.chapter} flashcards`;
  if (action.kind === "practice") return `Continue: Chapter ${action.chapter} practice`;
  if (action.kind === "checkpoint") return `Continue: Chapter ${action.chapter} checkpoint quiz`;
  if (action.kind === "subnet") return `Continue: subnetting drill (${action.difficulty})`;
  if (action.kind === "lab") return `Continue: ${action.title}`;
  if (action.kind === "mistakes") return "Continue: fix my mistakes";
  if (action.kind === "mixedPractice") return "Continue: mixed practice";
  if (action.kind === "mock") return `Continue: mock exam (${action.count} questions)`;
  return "Continue";
}
function showHome() {
  stopAllTimers();
  session = null;
  setActiveTab("home");
  updateChrome();
  const accuracy = overallAccuracy();
  const uniqueSeen = Object.keys(stats).length;
  const bestExam = exams.length
    ? Math.max(...exams.map((e) => Math.round((e.score / e.total) * 100))) : null;
  const mistakes = mistakesPool().length;
  const ready = readiness();
  const ringPct = ready.pct;
  const circumference = 2 * Math.PI * 52;
  const action = nextUp();
  const todaySteps = roadmapNodes().filter((n) => !nodeComplete(n)).slice(0, 3);

  $app.innerHTML = `
    <section class="hero">
      <h1>Hello${profile ? `, ${esc(profile)}` : ""} 👋</h1>
      <p class="hero-sub">One step at a time. Tap Continue and keep going.</p>
      <button class="btn block continue-btn" id="continueBtn">${esc(continueLabel(action))} →</button>
      <div class="hero-row">
        <div class="ring-wrap" role="img" aria-label="Exam readiness ${ready.pct}%">
          <svg width="118" height="118" viewBox="0 0 118 118">
            <circle class="ring-bg" cx="59" cy="59" r="52" fill="none" stroke-width="10"/>
            <circle class="ring-fg" id="readinessRing" cx="59" cy="59" r="52" fill="none" stroke-width="10"
              stroke-dasharray="${circumference}" stroke-dashoffset="${circumference}"/>
          </svg>
          <div class="ring-label"><div>
            <div class="ring-pct" id="readinessValue">0%</div>
            <div class="ring-cap">Exam ready</div>
          </div></div>
        </div>
        <div class="hero-stats">
          <div class="hero-stat"><div class="v">🔥 ${streak.current}</div><div class="l">Day streak · best ${streak.best}</div></div>
          <div class="hero-stat"><div class="v">⭐ ${streak.xp}</div><div class="l">XP earned</div></div>
          <div class="hero-stat"><div class="v">${accuracy === null ? "—" : accuracy + "%"}</div><div class="l">Accuracy · ${uniqueSeen}/${QUESTIONS.length} seen</div></div>
          <div class="hero-stat"><div class="v">${bestExam === null ? "—" : bestExam + "%"}</div><div class="l">Best mock exam</div></div>
        </div>
      </div>
      <p class="hero-sub" style="margin-top:.8rem">${esc(readinessBreakdownText(ready))}</p>
    </section>

    <div class="card daily-card">
      ${dailyGoalHtml("home")}
    </div>

    <div class="card">
      <h2>Today</h2>
      ${todaySteps.length ? `<div class="today-list">${todaySteps.map((node, i) => `
        <button class="today-row" data-today="${nodeId(node)}">
          <span class="today-num">${i + 1}</span>
          <span class="today-main">
            <span class="today-title">${esc(nodeLabel(node))}</span>
            <span class="today-sub">${esc(nodeSub(node))}</span>
          </span>
          <span class="lesson-go">→</span>
        </button>`).join("")}</div>`
      : `<p class="muted">All steps done. You are exam ready. 🎉 Keep sharp with a mock exam.</p>`}
    </div>

    ${leaderboardCardHtml()}

    ${mistakes ? `<button class="alert-card" id="mistakesAlert">
      <span class="alert-ico" aria-hidden="true">🎯</span>
      <span>You have ${mistakes} mistake${mistakes === 1 ? "" : "s"} to fix.</span>
      <span class="alert-cta">Fix now →</span>
    </button>` : ""}`;

  document.getElementById("continueBtn").onclick = () => runNextUp(nextUp());
  $app.querySelectorAll("[data-today]").forEach((btn) => {
    btn.onclick = () => {
      const node = roadmapNodes().find((n) => nodeId(n) === btn.dataset.today);
      if (node) openNode(node);
    };
  });
  wireLeaderboardCard();
  const alert = document.getElementById("mistakesAlert");
  if (alert) alert.onclick = () =>
    startPractice(shuffle(mistakesPool()), "My mistakes",
      { returnTo: { label: "Home", fn: showHome } });
  wireDailyGoal("home", showHome);
  animateCount(document.getElementById("readinessValue"), ready.pct);
  requestAnimationFrame(() => {
    const ring = document.getElementById("readinessRing");
    if (ring) ring.style.strokeDashoffset = String(circumference * (1 - ringPct / 100));
  });
  checkStageCelebrations();
  window.scrollTo(0, 0);
}
function confirmReset() {
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop"><div class="modal" role="dialog">
      <h2>Reset progress for ${esc(profile)}?</h2>
      <p class="muted">This deletes all question stats, exam history, lab progress, path progress and daily activity${SUPABASE_ON ? " from Supabase and this device" : " on this device"}. It can't be undone.</p>
      <div class="btn-row">
        <button class="btn secondary" id="resetCancel">Cancel</button>
        <button class="btn danger" id="resetYes">Reset everything</button>
      </div>
    </div></div>`;
  document.getElementById("resetCancel").onclick = () => { root.innerHTML = ""; };
  document.getElementById("resetYes").onclick = async () => {
    root.innerHTML = "";
    stats = {}; exams = []; labProgress = {};
    roadmap = defaultRoadmap(); dailyActivity = {};
    streak = { current: 0, best: 0, xp: 0 };
    saveStreak();
    saveLocal();
    if (SUPABASE_ON) {
      try {
        await sbFetch(`question_stats?user_id=eq.${authSession.user.id}`, { method: "DELETE" });
        await sbFetch(`exam_attempts?user_id=eq.${authSession.user.id}`, { method: "DELETE" });
        await sbFetch(`lab_progress?user_id=eq.${authSession.user.id}`, { method: "DELETE" }).catch(() => {});
        await sbFetch(`roadmap_state?user_id=eq.${authSession.user.id}`, { method: "DELETE" }).catch(() => {});
        await sbFetch(`daily_activity?user_id=eq.${authSession.user.id}`, { method: "DELETE" }).catch(() => {});
      } catch (e) { console.warn(e); toast("Reset on this device; Supabase delete failed."); }
    }
    toast("Progress reset.");
    showHome();
  };
}

/* ───────────────────────── setup screens ───────────────────────── */
function pillRow(id, values, selected) {
  return `<div class="choice-row" id="${id}">${values.map((v) =>
    `<button class="pill ${v === selected ? "selected" : ""}" data-value="${v}">${v}</button>`).join("")}</div>`;
}
function wirePills(id, onPick) {
  const row = document.getElementById(id);
  row.querySelectorAll(".pill").forEach((p) => {
    p.onclick = () => {
      row.querySelectorAll(".pill").forEach((x) => x.classList.remove("selected"));
      p.classList.add("selected");
      onPick(p.dataset.value);
    };
  });
}
/* Practice tab: three big choices, nothing else. */
function showPractice() {
  stopAllTimers();
  session = null;
  setActiveTab("practice");
  updateChrome();
  const mistakes = mistakesPool().length;
  const speedBest = Number(localStorage.getItem(`ccna-speed-best-${cacheId()}`) || 0);
  $app.innerHTML = `
    <h1>Practice</h1>
    <p class="muted">Answer questions, with an explanation after each one.</p>
    <div class="choice-list">
      <button class="big-choice" id="goMixed">
        <span class="mode-ico" aria-hidden="true">🔀</span>
        <span class="big-choice-main">
          <span class="mode-title">Mixed practice</span>
          <span class="mode-sub">Questions from all chapters, mixed together. ${QUESTIONS.length} questions.</span>
        </span>
        <span class="lesson-go">→</span>
      </button>
      <button class="big-choice" id="goMistakes" ${mistakes ? "" : "disabled"}>
        <span class="mode-ico" aria-hidden="true">🎯</span>
        <span class="big-choice-main">
          <span class="mode-title">My mistakes ${mistakes ? `<span class="count-badge">${mistakes}</span>` : ""}</span>
          <span class="mode-sub">${mistakes
            ? `${mistakes} question${mistakes === 1 ? "" : "s"} you got wrong. Practise ${mistakes === 1 ? "it" : "them"} until ${mistakes === 1 ? "it is" : "they are"} right.`
            : "No mistakes. Good work! Questions you get wrong will come here."}</span>
        </span>
        <span class="lesson-go">→</span>
      </button>
      <button class="big-choice" id="goSpeed">
        <span class="mode-ico" aria-hidden="true">⚡</span>
        <span class="big-choice-main">
          <span class="mode-title">Speed round</span>
          <span class="mode-sub">60 seconds. Answer as many questions as you can.${speedBest ? ` Your best is ${speedBest} correct.` : ""}</span>
        </span>
        <span class="lesson-go">→</span>
      </button>
    </div>
    <button class="btn secondary block" id="goChapterPractice">📖 Practice one chapter</button>
    <p class="muted small" style="text-align:center;margin-top:.6rem">Chapter practice lives in Learn, with the lesson and flashcards.</p>`;
  document.getElementById("goMixed").onclick = showMixedPracticeSetup;
  document.getElementById("goSpeed").onclick = showSpeedSetup;
  document.getElementById("goChapterPractice").onclick = showLearn;
  const mBtn = document.getElementById("goMistakes");
  if (mistakes) mBtn.onclick = () =>
    startPractice(shuffle(mistakesPool()), "My mistakes",
      { returnTo: { label: "Practice", fn: showPractice } });
  window.scrollTo(0, 0);
}
function showMixedPracticeSetup() {
  let count = "20";
  let exhibitsOnly = false;
  const exhibitTotal = QUESTIONS.filter(hasExhibit).length;
  setActiveTab("practice");
  $app.innerHTML = `
    <button class="btn secondary" id="mixedBack" style="margin-bottom:.9rem">← Practice</button>
    <h1>Mixed practice</h1>
    <p class="muted">Questions from all chapters, mixed together.
    You get an explanation after every question.</p>
    <p>${exhibitBadgeHtml()}</p>
    <div class="card">
      <h3>How many questions?</h3>
      ${pillRow("practiceCount", ["10", "20", "40", "All"], count)}
      <h3>Pictures</h3>
      <div class="choice-row">
        <button class="pill" id="exhibitsOnly" aria-pressed="false">🖼 Only questions with a picture (${exhibitTotal})</button>
      </div>
      <button class="btn block" id="startPracticeBtn">Start practice</button>
    </div>`;
  wirePills("practiceCount", (v) => { count = v; });
  const exhibitsBtn = document.getElementById("exhibitsOnly");
  exhibitsBtn.onclick = () => {
    exhibitsOnly = !exhibitsOnly;
    exhibitsBtn.classList.toggle("selected", exhibitsOnly);
    exhibitsBtn.setAttribute("aria-pressed", String(exhibitsOnly));
  };
  document.getElementById("mixedBack").onclick = showPractice;
  document.getElementById("startPracticeBtn").onclick = () => {
    let pool = QUESTIONS.slice();
    if (exhibitsOnly) pool = pool.filter(hasExhibit);
    pool = shuffle(pool);
    if (count !== "All") pool = pool.slice(0, parseInt(count, 10));
    startPractice(pool, exhibitsOnly ? "Picture questions" : "Mixed practice",
      { mixed: !exhibitsOnly, returnTo: { label: "Practice", fn: showPractice } });
  };
  window.scrollTo(0, 0);
}
/* Exam tab: mock setup, your past exams, and the exam gate. Nothing else. */
function showExamSetup() {
  stopAllTimers();
  session = null;
  setActiveTab("exam");
  updateChrome();
  let count = "40";
  const examPool = QUESTIONS.filter((q) => q.type !== "reveal");
  const gate = mockGate();
  const gateText = gate.passed
    ? "✓ Exam gate passed. You are ready for the real exam."
    : `Exam gate: pass 2 mock exams with 85% or more. One exam must have 60 questions or more. You have ${gate.qualifying}/2${gate.has60 ? " and the 60-question exam is done ✓" : ""}.`;
  $app.innerHTML = `
    <h1>Exam</h1>
    <p class="muted">A mock exam is like the real test. There is a timer.
    You see your answers only at the end. Pass mark is ${PASS_MARK}%.</p>
    <p>${exhibitBadgeHtml()}</p>
    <div class="card">
      <h3>How many questions?</h3>
      ${pillRow("examCount", ["20", "40", "60", "100"], count)}
      <p class="muted small" id="examTimeNote"></p>
      <button class="btn block" id="startExamBtn">Start mock exam</button>
    </div>
    <div class="card">
      <h2>Are you ready?</h2>
      <p class="muted">${esc(gateText)}</p>
      <p class="muted small">Exam readiness: ${readiness().pct}% · Best mock: ${gate.bestMock === null ? "—" : Math.round(gate.bestMock) + "%"}</p>
    </div>
    <div class="card">
      <h2>Your past exams</h2>
      ${examHistoryHtml(15)}
    </div>
    ${leaderboardCardHtml()}`;
  const note = () => {
    document.getElementById("examTimeNote").textContent =
      `${count} questions · ${fmtTime(parseInt(count, 10) * SECONDS_PER_QUESTION)} on the clock.`;
  };
  note();
  wirePills("examCount", (v) => { count = v; note(); });
  document.getElementById("startExamBtn").onclick = () =>
    startExam(shuffle(examPool).slice(0, parseInt(count, 10)),
      { returnTo: { label: "Exam", fn: showExamSetup } });
  wireLeaderboardCard();
  window.scrollTo(0, 0);
}

/* ───────────────────────── question rendering ───────────────────────── */
function exhibitHtml(q, images) {
  let html = "";
  for (const img of images || q.images || []) {
    html += `<figure class="exhibit-figure">
      <img class="exhibit-img" src="${esc(img.file)}" data-zoom="${esc(img.file)}"
        alt="Exhibit for question ${q.num}" loading="lazy">
      <figcaption>🖼 Exhibit — tap to enlarge, pinch to zoom</figcaption>
    </figure>`;
  }
  if (q.exhibit_text) html += `<div class="exhibit-text">${esc(q.exhibit_text)}</div>`;
  return html;
}
/* Reveal questions: with 2+ images the last is the solved answer and the
   rest are exhibits to attempt from; with 1 image it is the answer itself. */
function splitRevealImages(q) {
  const imgs = q.images || [];
  if (imgs.length >= 2) return { exhibits: imgs.slice(0, -1), answer: imgs.slice(-1) };
  return { exhibits: [], answer: imgs };
}
function questionHeadHtml(q, label) {
  return `<div class="q-meta"><span>${esc(label)}</span>
    <span>Q${q.num}${q.variant ? " (alt)" : ""} · Ch ${chapterOf(q)} · Topic ${esc(q.topic || "")}</span></div>
    <div class="q-text">${esc(q.question)}</div>`;
}
/* Prepare a shuffled, answerable copy of a question. */
function prepare(q) {
  const p = { q, type: q.type, answered: false, isCorrect: null, flagged: false };
  if (q.type === "choice") {
    p.options = shuffle(q.options.map((o, i) => ({ ...o, orig: i })));
    p.need = q.options.filter((o) => o.correct).length;
    p.selected = new Set();
  } else if (q.type === "matching") {
    p.descriptions = shuffle(q.pairs.map((pair, i) => ({ text: pair.description, answer: pair.answer, idx: i })));
    p.answers = shuffle([...new Set(q.pairs.map((pair) => pair.answer))]);
    p.assignments = {}; // description idx -> answer text
    p.activeDesc = null;
  } else if (q.type === "reveal") {
    p.scratchOrder = shuffle((q.descriptions || []).map((_, i) => i));
    p.scratchNotes = "";
  }
  return p;
}
function choiceHtml(p, reveal) {
  const letters = "ABCDEFGH";
  const hint = p.need > 1 ? `<div class="q-hint">Choose ${p.need} answers.</div>` : "";
  const opts = p.options.map((o, i) => {
    let cls = "option" + (p.need > 1 ? " square" : "");
    if (reveal) {
      if (o.correct) cls += " correct";
      else if (p.selected.has(i)) cls += " wrong";
    } else if (p.selected.has(i)) cls += " selected";
    const mark = reveal && o.correct ? "✓" : reveal && p.selected.has(i) ? "✕" : letters[i];
    return `<button class="${cls}" data-opt="${i}" ${reveal ? "disabled" : ""}>
      <span class="marker">${mark}</span>
      <span class="opt-body">${o.image ? `<img src="${esc(o.image)}" data-zoom="${esc(o.image)}" alt="Answer option image — tap to enlarge">` : ""}<span>${esc(o.text)}</span></span>
    </button>`;
  }).join("");
  return `${hint}<div class="options">${opts}</div>`;
}
function matchingHtml(p, reveal) {
  const descs = p.descriptions.map((d) => {
    const assigned = p.assignments[d.idx];
    let cls = "match-item drop-target";
    if (!reveal && p.activeDesc === d.idx) cls += " active";
    if (reveal) cls += assigned === d.answer ? " correct" : " wrong";
    return `<button class="${cls}" data-desc="${d.idx}" ${reveal ? "disabled" : ""}>
      ${esc(d.text)}
      ${assigned ? `<span class="assigned">→ ${esc(assigned)}</span>` : `<span class="drop-hint">drop answer here</span>`}
      ${reveal && assigned !== d.answer ? `<span class="should">Correct: ${esc(d.answer)}</span>` : ""}
    </button>`;
  }).join("");
  const answers = p.answers.map((a) =>
    `<button class="match-item answer-chip" data-answer="${esc(a)}" ${reveal ? "disabled" : ""}>
      <span class="drag-grip" aria-hidden="true">⠿</span> ${esc(a)}</button>`).join("");
  return `<p class="muted small">Drag an answer onto its description — or tap a description, then tap its answer. Answers can be reused.</p>
    <div class="match-grid">
      <div class="match-col"><h3>Descriptions</h3>${descs}</div>
      <div class="match-col"><h3>Answers</h3>${answers}</div>
    </div>`;
}
/* Wire tap-tap + pointer drag-and-drop for a matching question.
   onChange() is called after any assignment so the caller can re-render. */
function wireMatching(body, p, onChange) {
  body.querySelectorAll("[data-desc]").forEach((btn) => {
    btn.onclick = () => {
      if (Date.now() < suppressClickUntil) return;
      p.activeDesc = parseInt(btn.dataset.desc, 10);
      onChange();
    };
  });
  body.querySelectorAll("[data-answer]").forEach((chip) => {
    chip.onclick = () => {
      if (Date.now() < suppressClickUntil) return;
      if (p.activeDesc === null || p.activeDesc === undefined) { toast("Tap a description first, or drag the answer onto it."); return; }
      assignMatch(p, p.activeDesc, chip.dataset.answer);
      onChange();
    };
    chip.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const startX = e.clientX, startY = e.clientY;
      let clone = null, target = null;
      const move = (ev) => {
        if (!clone && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 8) return;
        if (!clone) {
          clone = chip.cloneNode(true);
          clone.classList.add("drag-clone");
          clone.style.width = `${chip.offsetWidth}px`;
          document.body.appendChild(clone);
          chip.classList.add("drag-source");
        }
        clone.style.left = `${ev.clientX - clone.offsetWidth / 2}px`;
        clone.style.top = `${ev.clientY - 24}px`;
        clone.style.display = "none";
        const under = document.elementFromPoint(ev.clientX, ev.clientY);
        clone.style.display = "";
        const next = under && under.closest ? under.closest("[data-desc]") : null;
        if (target && target !== next) target.classList.remove("drop-hover");
        target = next;
        if (target) target.classList.add("drop-hover");
        ev.preventDefault();
      };
      const up = (ev) => {
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", up);
        document.removeEventListener("pointercancel", up);
        chip.classList.remove("drag-source");
        if (target) target.classList.remove("drop-hover");
        if (clone) {
          clone.remove();
          suppressClickUntil = Date.now() + 350;
          if (target) {
            assignMatch(p, parseInt(target.dataset.desc, 10), chip.dataset.answer);
            onChange();
          }
        }
      };
      document.addEventListener("pointermove", move, { passive: false });
      document.addEventListener("pointerup", up);
      document.addEventListener("pointercancel", up);
    });
  });
}
function assignMatch(p, descIdx, answer) {
  p.assignments[descIdx] = answer;
  const next = p.descriptions.find((d) => !(d.idx in p.assignments));
  p.activeDesc = next ? next.idx : null;
}
function revealHtml(p, revealed) {
  const q = p.q;
  const { exhibits, answer } = splitRevealImages(q);
  let html = exhibitHtml(q, exhibits);
  if (!revealed) {
    html += `<div class="scratchpad">
      <h3>✏️ Your attempt first</h3>
      <p class="muted small">${q.descriptions && q.descriptions.length
        ? "Drag the descriptions into the order you think is right (or use ↑ ↓), jot your matching in the notes, then reveal the solved exhibit."
        : "Jot your matching in the notes, then reveal the solved exhibit."}</p>`;
    if (q.descriptions && q.descriptions.length) {
      html += `<ol class="scratch-list" id="scratchList">${p.scratchOrder.map((di, pos) => `
        <li class="scratch-item" data-pos="${pos}">
          <span class="drag-grip" data-drag-handle aria-hidden="true">⠿</span>
          <span class="scratch-text">${esc(q.descriptions[di])}</span>
          <span class="scratch-btns">
            <button type="button" data-move="-1" data-pos="${pos}" ${pos === 0 ? "disabled" : ""} aria-label="Move up">↑</button>
            <button type="button" data-move="1" data-pos="${pos}" ${pos === p.scratchOrder.length - 1 ? "disabled" : ""} aria-label="Move down">↓</button>
          </span>
        </li>`).join("")}</ol>`;
    }
    html += `<textarea class="scratch-notes" id="scratchNotes" rows="3"
      placeholder="Scratchpad — e.g. description → answer, one per line">${esc(p.scratchNotes || "")}</textarea>
    </div>`;
  } else {
    if (p.scratchNotes) {
      html += `<div class="feedback"><div class="verdict">Your notes</div>
        <div class="explanation">${esc(p.scratchNotes)}</div></div>`;
    }
    html += exhibitHtml(q, answer);
    if (q.explanation) html += `<div class="feedback"><div class="explanation">${esc(q.explanation)}</div></div>`;
  }
  return html;
}
/* Drag-to-reorder (pointer events) + up/down buttons for the scratchpad. */
function wireScratchpad(body, p, rerender) {
  const notes = body.querySelector("#scratchNotes");
  if (notes) notes.addEventListener("input", () => { p.scratchNotes = notes.value; });
  body.querySelectorAll("[data-move]").forEach((btn) => {
    btn.onclick = () => {
      const pos = parseInt(btn.dataset.pos, 10);
      const swap = pos + parseInt(btn.dataset.move, 10);
      if (swap < 0 || swap >= p.scratchOrder.length) return;
      [p.scratchOrder[pos], p.scratchOrder[swap]] = [p.scratchOrder[swap], p.scratchOrder[pos]];
      rerender();
    };
  });
  body.querySelectorAll("[data-drag-handle]").forEach((handle) => {
    handle.addEventListener("pointerdown", (e) => {
      const item = handle.closest(".scratch-item");
      const list = body.querySelector("#scratchList");
      if (!item || !list) return;
      e.preventDefault();
      const startY = e.clientY;
      const itemH = item.offsetHeight + 8;
      const fromPos = parseInt(item.dataset.pos, 10);
      let toPos = fromPos;
      item.classList.add("dragging");
      const move = (ev) => {
        const dy = ev.clientY - startY;
        item.style.transform = `translateY(${dy}px)`;
        toPos = Math.min(p.scratchOrder.length - 1,
          Math.max(0, fromPos + Math.round(dy / itemH)));
        list.querySelectorAll(".scratch-item").forEach((el) => {
          el.classList.toggle("drop-hover", parseInt(el.dataset.pos, 10) === toPos && toPos !== fromPos);
        });
        ev.preventDefault();
      };
      const up = () => {
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", up);
        document.removeEventListener("pointercancel", up);
        item.classList.remove("dragging");
        item.style.transform = "";
        if (toPos !== fromPos) {
          const [moved] = p.scratchOrder.splice(fromPos, 1);
          p.scratchOrder.splice(toPos, 0, moved);
        }
        suppressClickUntil = Date.now() + 250;
        rerender();
      };
      document.addEventListener("pointermove", move, { passive: false });
      document.addEventListener("pointerup", up);
      document.addEventListener("pointercancel", up);
    });
  });
}
function scorePrepared(p) {
  if (p.type === "choice") {
    const chosen = [...p.selected].map((i) => p.options[i]);
    return chosen.length === p.need && chosen.every((o) => o.correct);
  }
  if (p.type === "matching") {
    return p.descriptions.every((d) => p.assignments[d.idx] === d.answer);
  }
  return Boolean(p.selfMark);
}
function correctAnswerText(p) {
  if (p.type === "choice") return p.q.options.filter((o) => o.correct).map((o) => o.text).join("  ·  ");
  if (p.type === "matching") return p.q.pairs.map((x) => `${x.description} → ${x.answer}`).join("\n");
  return "";
}
function yourAnswerText(p) {
  if (p.type === "choice") {
    const chosen = [...p.selected].map((i) => p.options[i].text);
    return chosen.length ? chosen.join("  ·  ") : "(no answer)";
  }
  if (p.type === "matching") {
    return p.descriptions.map((d) => `${d.text} → ${p.assignments[d.idx] || "(blank)"}`).join("\n");
  }
  return p.selfMark ? "Self-marked correct" : "Self-marked wrong";
}

/* ───────────────────────── practice session ───────────────────────── */
function startPractice(pool, title, meta = {}) {
  stopAllTimers();
  setActiveTab(meta.tab || "practice");
  session = {
    kind: "practice", title, xp: 0,
    items: pool.map(prepare), index: 0, results: [],
    checkpointChapter: meta.checkpointChapter || null,
    mixed: Boolean(meta.mixed),
    fromRoadmap: Boolean(meta.fromRoadmap),
    returnTo: meta.returnTo || null,
  };
  renderPractice();
}
function renderPractice() {
  const s = session;
  const p = s.items[s.index];
  const q = p.q;
  const done = s.results.length;
  $app.innerHTML = `
    <div class="q-meta"><span>${esc(s.title)}</span><span>Score: ${s.results.filter(Boolean).length}/${done} · ${sessionHudHtml()}</span></div>
    <div class="progress-track"><div style="width:${(s.index / s.items.length) * 100}%"></div></div>
    <div class="card q-card enter">
      ${questionHeadHtml(q, `Question ${s.index + 1} of ${s.items.length}`)}
      ${q.type === "reveal" ? "" : exhibitHtml(q)}
      <div id="qHint"></div>
      <div id="qBody"></div>
      <div id="qFeedback"></div>
      <div id="qAi"></div>
      <div class="btn-row" id="qActions"></div>
    </div>
    <button class="btn secondary block" id="quitSession">End session</button>`;
  document.getElementById("quitSession").onclick = () => {
    if (s.results.length) showPracticeSummary(true);
    else returnTarget(s, "Home", showHome).fn();
  };
  const body = document.getElementById("qBody");
  const actions = document.getElementById("qActions");
  const hintBox = document.getElementById("qHint");
  const help = hintFor(q);
  if (help) {
    hintBox.innerHTML = p.hintShown
      ? `<div class="hint-box"><strong>💡 Hint:</strong> ${richInline(help.hint)}</div>`
      : `<button class="btn secondary hint-btn" id="hintBtn">💡 I need a hint</button>`;
    const hb = document.getElementById("hintBtn");
    if (hb) hb.onclick = () => {
      p.hintShown = true;
      hintBox.innerHTML = `<div class="hint-box"><strong>💡 Hint:</strong> ${richInline(help.hint)}</div>`;
    };
  }

  if (q.type === "choice") {
    body.innerHTML = choiceHtml(p, false);
    if (p.need === 1) {
      actions.innerHTML = `<p class="muted small" style="margin:0">Tap an answer — it marks instantly. Keys 1–${p.options.length} work too.</p>`;
    } else {
      actions.innerHTML = `<button class="btn" id="checkBtn" disabled>Check answer</button>`;
    }
    const pick = (i) => {
      if (p.answered) return;
      if (p.need === 1) {
        p.selected = new Set([i]);
        finishPracticeQuestion(p, () => { body.innerHTML = choiceHtml(p, true); });
        return;
      }
      if (p.selected.has(i)) p.selected.delete(i);
      else if (p.selected.size < p.need) p.selected.add(i);
      body.innerHTML = choiceHtml(p, false);
      wireChoice();
      document.getElementById("checkBtn").disabled = p.selected.size !== p.need;
    };
    const wireChoice = () => {
      body.querySelectorAll("[data-opt]").forEach((btn) => {
        btn.onclick = () => pick(parseInt(btn.dataset.opt, 10));
      });
    };
    wireChoice();
    s.pickOption = pick;
    const checkBtn = document.getElementById("checkBtn");
    if (checkBtn) checkBtn.onclick = () =>
      finishPracticeQuestion(p, () => { body.innerHTML = choiceHtml(p, true); });
  } else if (q.type === "matching") {
    actions.innerHTML = `<button class="btn" id="checkBtn" disabled>Check answers</button>`;
    const checkBtn = document.getElementById("checkBtn");
    const render = () => {
      body.innerHTML = matchingHtml(p, false);
      wireMatching(body, p, render);
      checkBtn.disabled = Object.keys(p.assignments).length !== p.descriptions.length;
    };
    render();
    checkBtn.onclick = () => finishPracticeQuestion(p, () => { body.innerHTML = matchingHtml(p, true); });
  } else { // reveal
    const renderScratch = () => {
      body.innerHTML = revealHtml(p, false);
      wireScratchpad(body, p, renderScratch);
    };
    renderScratch();
    actions.innerHTML = `<button class="btn" id="revealBtn">Show answer</button>`;
    document.getElementById("revealBtn").onclick = () => {
      const notes = body.querySelector("#scratchNotes");
      if (notes) p.scratchNotes = notes.value;
      body.innerHTML = revealHtml(p, true);
      actions.innerHTML = `
        <button class="btn secondary" id="markWrong">✕ I got it wrong</button>
        <button class="btn" id="markRight">✓ I got it right</button>`;
      const selfMark = (ok) => {
        p.selfMark = ok;
        const fb = document.getElementById("qFeedback");
        if (fb) { fb.innerHTML = explainSimplyHtml(q, true); wireLessonModalButtons(fb); }
        finishPracticeQuestion(p, null, true);
      };
      document.getElementById("markRight").onclick = () => selfMark(true);
      document.getElementById("markWrong").onclick = () => selfMark(false);
    };
  }
  mountAiQuestion(document.getElementById("qAi"), p);
  window.scrollTo(0, 0);
}
function finishPracticeQuestion(p, rerender, skipFeedback = false) {
  const s = session;
  if (p.answered) return;
  p.answered = true;
  p.isCorrect = scorePrepared(p);
  s.results.push(p.isCorrect);
  const gained = awardAnswer(p.isCorrect);
  persistStats([recordAnswer(p.q, p.isCorrect)]);
  if (rerender) rerender();
  const fb = document.getElementById("qFeedback");
  if (!skipFeedback) {
    fb.innerHTML = `<div class="feedback ${p.isCorrect ? "good" : "bad"}">
      <div class="verdict">${p.isCorrect ? `✓ Correct${gained ? ` · +${gained} XP` : ""}${streak.current > 1 ? ` · 🔥 ${streak.current} streak` : ""}` : "✕ Not quite"}</div>
      ${explainSimplyHtml(p.q, true)}
      ${p.q.explanation ? `<details class="full-explanation"><summary>Full explanation (exam words)</summary>
        <div class="explanation">${esc(p.q.explanation)}</div></details>` : ""}
    </div>`;
    wireLessonModalButtons(fb);
  }
  // Answered now: swap the hint box for the full explanation box.
  mountAiQuestion(document.getElementById("qAi"), p);
  const last = s.index === s.items.length - 1;
  document.getElementById("qActions").innerHTML =
    `<button class="btn next-question-btn" id="nextBtn">${last ? "See summary →" : "Next question →"}</button>`;
  // Bring feedback + AI tutor + Next into view (nothing is sticky now).
  const fbEl = document.getElementById("qFeedback");
  if (fbEl && fbEl.innerHTML) fbEl.scrollIntoView({ behavior: "smooth", block: "start" });
  document.getElementById("nextBtn").onclick = () => {
    if (last) showPracticeSummary(false);
    else { s.index += 1; renderPractice(); }
  };
  document.getElementById("nextBtn").focus();
}
function showPracticeSummary(endedEarly) {
  const s = session;
  const attempted = s.items.slice(0, s.results.length);
  const score = s.results.filter(Boolean).length;
  const pct = attempted.length ? Math.round((score / attempted.length) * 100) : 0;
  const wrong = attempted.filter((p) => !p.isCorrect);
  let roadmapNote = "";
  if (!s.summaryRecorded) {
    s.summaryRecorded = true;
    if (s.mixed && attempted.length) {
      roadmap.mixedCount = (roadmap.mixedCount || 0) + attempted.length;
      persistRoadmap();
    }
    if (s.checkpointChapter) {
      if (attempted.length === s.items.length) {
        const prev = roadmap.checkpointBest[s.checkpointChapter] || 0;
        roadmap.checkpointBest[s.checkpointChapter] = Math.max(prev, pct);
        persistRoadmap();
        const m = chapterMastery(s.checkpointChapter);
        roadmapNote = pct >= 80
          ? (m.complete
              ? `🏁 Checkpoint passed at ${pct}% — Chapter ${s.checkpointChapter} mastered! Exam readiness ${readiness().pct}%.`
              : `🏁 Checkpoint passed at ${pct}%. Finish seeing every question at 80%+ accuracy to master the chapter.`)
          : `Checkpoint best is now ${roadmap.checkpointBest[s.checkpointChapter]}% — 80% masters the chapter. Practise a bit more and retake it.`;
      } else {
        roadmapNote = "Checkpoint ended early — finish all questions for it to count toward mastery.";
      }
    }
  }
  const backTarget = returnTarget(s, "Home", showHome);
  const drillWrong = () => startPractice(shuffle(wrong.map((p) => p.q)), "My mistakes",
    { tab: s.returnTo && /^Chapter/.test(s.returnTo.label) ? "learn" : undefined,
      returnTo: s.returnTo });
  const actions = [
    ...(wrong.length
      ? [{ label: `🎯 Practise these ${wrong.length} again`, primary: true, fn: drillWrong }]
      : [{ label: "Continue →", primary: true, fn: showHome }]),
    { label: `← ${backTarget.label}`, fn: () => backTarget.fn() },
    ...(backTarget.label !== "Home"
      ? [{ label: "🏠 Home", fn: showHome }] : []),
  ];
  $app.innerHTML = `
    <div class="card score-hero">
      <div class="score">${score}/${attempted.length}</div>
      <p class="${pct >= PASS_MARK ? "pass" : "fail"}">${pct}%${endedEarly ? " (ended early)" : ""}</p>
      <p class="muted">${esc(s.title)} complete · ⭐ ${s.xp || 0} XP earned · 🔥 best streak ${streak.best}</p>
      ${roadmapNote ? `<p class="muted"><strong>${esc(roadmapNote)}</strong></p>` : ""}
    </div>
    ${summaryActionsHtml("practiceTop", actions)}
    ${wrong.length ? `<div class="card"><h2>Review your mistakes</h2>
      ${wrong.map((p, i) => reviewItemHtml(p, i)).join("")}</div>`
      : `<div class="card empty">🎉 No mistakes in this session.</div>`}
    ${summaryActionsHtml("practiceBottom", actions)}`;
  showSummaryTab(backTarget.label === "Home" ? "home"
    : /^Chapter/.test(backTarget.label) ? "learn" : "practice");
  wireSummaryActions("practiceTop", actions);
  wireSummaryActions("practiceBottom", actions);
  wireReviewAi(wrong);
  checkStageCelebrations();
  window.scrollTo(0, 0);
}
function reviewItemHtml(p, aiIndex = null) {
  const q = p.q;
  return `<div class="review-item">
    <div class="q-meta"><span>Q${q.num}${q.variant ? " (alt)" : ""} · Ch ${chapterOf(q)} · Topic ${esc(q.topic || "")}</span>
    <span class="${p.isCorrect ? "tag good" : "tag bad"}">${p.isCorrect ? "✓ Correct" : "✕ Wrong"}</span></div>
    <div class="review-q">${esc(q.question)}</div>
    ${exhibitHtml(q)}
    <p class="review-line"><span class="tag ${p.isCorrect ? "good" : "bad"}">Your answer:</span>
      <span style="white-space:pre-wrap">${esc(yourAnswerText(p))}</span></p>
    ${p.isCorrect ? "" : `<p class="review-line"><span class="tag good">Correct answer:</span>
      <span style="white-space:pre-wrap">${esc(correctAnswerText(p))}</span></p>`}
    ${explainSimplyHtml(q)}
    ${q.explanation ? `<details class="full-explanation"><summary>Full explanation (exam words)</summary>
      <p class="muted small" style="white-space:pre-wrap">${esc(q.explanation)}</p></details>` : ""}
    ${aiIndex === null ? "" : `<div class="ai-slot" data-ai-review="${aiIndex}"></div>`}
  </div>`;
}
/* Wire AI tutor boxes into review items. Only practice-style reviews
   pass items here — mock exam and diagnostic reviews never do, so exam
   conditions stay clean. */
function wireReviewAi(items) {
  document.querySelectorAll("[data-ai-review]").forEach((slot) => {
    const p = items[parseInt(slot.dataset.aiReview, 10)];
    if (p) mountAiQuestion(slot, p);
  });
}

/* ───────────────────────── AI tutor (Phase 1) ─────────────────────────
   "Why is my answer wrong?" + "Ask AI about this question", powered by
   the Supabase Edge Function in supabase/functions/ai-tutor (it holds
   the Gemini key; no key ever lives in this app or the repo).
   Practice and lessons only — never in mock exam mode. Before the
   student answers, the AI gets no correct answer and gives hints only.
   If the function is not deployed yet, the box says so kindly. */
const AI_CACHE_KEY = "ccna-ai-cache-v1";
let aiCache = null;
function loadAiCache() {
  if (aiCache) return aiCache;
  try { aiCache = JSON.parse(localStorage.getItem(AI_CACHE_KEY) || "{}"); }
  catch (e) { aiCache = {}; }
  return aiCache;
}
function saveAiCache() {
  try {
    const entries = Object.entries(loadAiCache()).slice(-50);
    aiCache = Object.fromEntries(entries);
    localStorage.setItem(AI_CACHE_KEY, JSON.stringify(aiCache));
  } catch (e) { /* storage full/blocked — cache is optional */ }
}
function aiAvailable() {
  return SUPABASE_ON && Boolean(authSession);
}
function aiErrorMessage(code) {
  if (code === "not_configured" || code === "not_deployed")
    return "The AI tutor is not switched on yet. Ask your class admin to switch it on. The normal explanations still work.";
  if (code === "quota_exhausted" || code === "rate_limited")
    return "The AI tutor is busy right now (the class free limit). Please try again later.";
  if (code === "unauthorized")
    return "Please sign in again to use the AI tutor.";
  if (code === "offline")
    return "No connection. Check your internet and try again.";
  return "The AI tutor could not answer. Please try again in a moment.";
}
async function callAiTutor(mode, context, messages) {
  if (!aiAvailable()) throw { code: "unauthorized" };
  await ensureFreshSession();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  let res;
  try {
    res = await fetch(`${cfg.SUPABASE_URL}/functions/v1/ai-tutor`, {
      method: "POST",
      headers: {
        apikey: cfg.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${authSession.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ mode, context, messages }),
      signal: controller.signal,
    });
  } catch (e) {
    throw { code: "offline" };
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // 404 = function not deployed yet on this Supabase project.
    const code = (data && data.error) ||
      (res.status === 404 ? "not_deployed" : "upstream_error");
    throw { code };
  }
  if (!data || !data.reply) throw { code: "empty_reply" };
  return data.reply;
}
/* Context sent to the AI. Before answering (answered=false) the correct
   answer, the student's pick and the official explanation are left out
   on purpose, so the AI can only give a hint. */
function aiContextFor(p, answered) {
  const q = p.q;
  const ch = chapterOf(q);
  const ctx = {
    chapter: `Chapter ${ch} · ${CHAPTERS[ch] || ""}`,
    topic: q.topic || "",
    question: q.question || "",
    options: q.type === "choice"
      ? (q.options || []).map((o) => o.text)
      : [],
  };
  if (answered) {
    ctx.correctAnswer = correctAnswerText(p);
    ctx.yourAnswer = yourAnswerText(p);
    ctx.explanation = q.explanation || "";
  }
  return ctx;
}
function aiTextHtml(text) {
  return String(text || "").split(/\n{2,}/).map((para) =>
    `<p>${para.split("\n").map((line) => richInline(line)).join("<br>")}</p>`
  ).join("");
}
/* One AI box: optional one-tap explanation button + small chat.
   opts: { mode, context, explainLabel, cacheKey, placeholder, history } */
function mountAiBox(container, opts) {
  if (!container) return;
  if (!aiAvailable()) {
    container.innerHTML = `<div class="ai-box ai-box-cta">
      <div class="ai-head">🤖 AI tutor <span class="muted small">· simple English</span></div>
      ${opts.explainLabel ? `<button class="btn block ai-explain-btn" disabled>${esc(opts.explainLabel)}</button>` : ""}
      <p class="muted small" style="margin:.5rem 0 0">Sign in with your account to use the AI tutor. It explains in simple English.</p>
    </div>`;
    return;
  }
  const history = opts.history || [];
  container.innerHTML = `<div class="ai-box">
    <div class="ai-head">🤖 AI tutor <span class="muted small">· simple English</span></div>
    ${opts.mode === "hint" ? `<p class="ai-ask-label">💬 Ask AI for a hint</p>` : ""}
    ${opts.mode === "hint"
      ? `<p class="muted small ai-note">Before you answer, the AI gives hints only — not the answer.</p>` : ""}
    ${opts.explainLabel
      ? `<button class="btn block ai-explain-btn">${esc(opts.explainLabel)}</button>` : ""}
    <div class="ai-thread" aria-live="polite"></div>
    <p class="ai-error" hidden></p>
    <div class="ai-ask-row">
      <input class="ai-input" type="text" maxlength="1000"
        placeholder="${esc(opts.placeholder || "Ask about this question…")}"
        autocomplete="off" aria-label="Ask the AI tutor">
      <button class="btn ai-send-btn">Ask</button>
    </div>
  </div>`;
  const thread = container.querySelector(".ai-thread");
  const errorBox = container.querySelector(".ai-error");
  const input = container.querySelector(".ai-input");
  const sendBtn = container.querySelector(".ai-send-btn");
  const explainBtn = container.querySelector(".ai-explain-btn");
  let busy = false;

  const renderThread = (thinking) => {
    thread.innerHTML = history.map((m) =>
      `<div class="ai-msg ${m.role === "user" ? "ai-msg-user" : "ai-msg-ai"}">
        ${m.role === "user" ? `<p>${esc(m.content)}</p>` : aiTextHtml(m.content)}
      </div>`).join("") +
      (thinking
        ? `<div class="ai-msg ai-msg-ai ai-thinking">🤖 Thinking…</div>` : "");
  };
  const setBusy = (on) => {
    busy = on;
    sendBtn.disabled = on;
    input.disabled = on;
    if (explainBtn) explainBtn.disabled = on;
    renderThread(on);
  };
  const showError = (code) => {
    errorBox.textContent = aiErrorMessage(code);
    errorBox.hidden = false;
  };
  const ask = async (mode, userText, cacheKey) => {
    if (busy) return;
    errorBox.hidden = true;
    if (cacheKey) {
      const cached = loadAiCache()[cacheKey];
      if (cached) {
        history.push({ role: "model", content: cached });
        renderThread(false);
        return;
      }
    }
    history.push({ role: "user", content: userText });
    setBusy(true);
    try {
      const reply = await callAiTutor(mode, opts.context, history.slice(-12));
      history.push({ role: "model", content: reply });
      if (cacheKey) {
        loadAiCache()[cacheKey] = reply;
        saveAiCache();
      }
    } catch (e) {
      history.pop(); // let them retry the same question
      showError(e && e.code);
    } finally {
      setBusy(false);
    }
  };
  if (explainBtn) {
    explainBtn.onclick = () => {
      explainBtn.hidden = true;
      ask("explain",
        opts.explainPrompt ||
          "Why is my answer wrong? Explain in simple English and give a real-life example.",
        opts.cacheKey || null);
    };
  }
  const send = () => {
    const text = input.value.trim();
    if (!text || busy) return;
    input.value = "";
    const mode = opts.mode === "hint" ? "hint"
      : opts.mode === "lesson" ? "lesson" : "chat";
    ask(mode, text, null);
  };
  sendBtn.onclick = send;
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); send(); }
  });
  renderThread(false);
}
/* AI box for a practice/review question. Before answering: hint mode.
   After answering: one-tap explanation + full chat. */
function mountAiQuestion(container, p) {
  if (!p.aiHistory) p.aiHistory = [];
  if (!p.answered) {
    mountAiBox(container, {
      mode: "hint",
      context: aiContextFor(p, false),
      history: p.aiHistory,
      placeholder: "Ask for a hint…",
    });
    return;
  }
  const wrong = !p.isCorrect;
  mountAiBox(container, {
    mode: "chat",
    context: aiContextFor(p, true),
    history: p.aiHistory,
    explainLabel: wrong
      ? "🤖 Why is my answer wrong?"
      : "🤖 Explain more simply",
    explainPrompt: wrong
      ? "Why is my answer wrong? Explain in simple English where my thinking went wrong, and give a real-life example."
      : "Explain this answer more simply in simple English, with a real-life example.",
    cacheKey: `explain:${qkey(p.q)}:${yourAnswerText(p)}`,
    placeholder: "Ask about this question…",
  });
}

/* ───────────────────────── exam session ───────────────────────── */
let examTimerId = null;
let speedTimerId = null;
function stopExamTimer() {
  if (examTimerId) { clearInterval(examTimerId); examTimerId = null; }
  window.onbeforeunload = null;
}
function stopAllTimers() {
  stopExamTimer();
  if (typeof stopLabTimer === "function") stopLabTimer();
  if (speedTimerId) { clearInterval(speedTimerId); speedTimerId = null; }
}
function startExam(pool, meta = {}) {
  stopAllTimers();
  setActiveTab("exam");
  session = {
    kind: "exam", xp: 0,
    items: pool.map(prepare), index: 0,
    startedAt: Date.now(),
    secondsLeft: pool.length * SECONDS_PER_QUESTION,
    showNav: false,
    diagnostic: Boolean(meta.diagnostic),
    fromRoadmap: Boolean(meta.fromRoadmap),
    returnTo: meta.returnTo || null,
  };
  window.onbeforeunload = (e) => { e.preventDefault(); e.returnValue = ""; };
  examTimerId = setInterval(() => {
    if (!session || session.kind !== "exam") { stopExamTimer(); return; }
    session.secondsLeft -= 1;
    const t = document.getElementById("examTimer");
    if (t) {
      t.textContent = fmtTime(session.secondsLeft);
      t.classList.toggle("low", session.secondsLeft <= 300);
    }
    if (session.secondsLeft <= 0) {
      toast("Time's up — submitting your exam.");
      submitExam();
    }
  }, 1000);
  renderExam();
}
function examAnswered(p) {
  if (p.type === "choice") return p.selected.size > 0;
  if (p.type === "matching") return Object.keys(p.assignments).length === p.descriptions.length;
  return false;
}
function renderExam(preserveScroll = false) {
  setFocusMode();
  const s = session;
  const p = s.items[s.index];
  const q = p.q;
  const answeredCount = s.items.filter(examAnswered).length;
  const scrollY = preserveScroll ? window.scrollY : 0;
  $app.innerHTML = `
    <div class="exam-head">
      <button class="btn secondary" id="examExit">✕ Exit</button>
      <span>${s.diagnostic ? "⚡ Diagnostic · " : ""}Question ${s.index + 1} of ${s.items.length}</span>
      <span class="timer ${s.secondsLeft <= 300 ? "low" : ""}" id="examTimer">${fmtTime(s.secondsLeft)}</span>
    </div>
    <div class="progress-track"><div style="width:${(answeredCount / s.items.length) * 100}%"></div></div>
    <div class="card q-card enter" id="examCard">
      ${questionHeadHtml(q, `${answeredCount} answered`)}
      ${exhibitHtml(q)}
      <div id="qBody"></div>
      <div class="btn-row">
        <button class="btn secondary" id="examPrev" ${s.index === 0 ? "disabled" : ""}>← Prev</button>
        <button class="flag-btn ${p.flagged ? "flagged" : ""}" id="examFlag">⚑ ${p.flagged ? "Flagged" : "Flag"}</button>
        <button class="btn secondary" id="examNext" ${s.index === s.items.length - 1 ? "disabled" : ""}>Next →</button>
      </div>
    </div>
    <div class="btn-row">
      <button class="btn secondary" id="toggleNav">${s.showNav ? "Hide" : "Show"} question grid</button>
      <button class="btn" id="submitExamBtn">Submit exam</button>
    </div>
    ${s.showNav ? `<div class="card" style="margin-top:1rem"><h3>Questions</h3>
      <div class="nav-grid">${s.items.map((it, i) =>
        `<button class="nav-cell ${examAnswered(it) ? "answered" : ""} ${i === s.index ? "current" : ""} ${it.flagged ? "flagged" : ""}"
          data-nav="${i}">${i + 1}</button>`).join("")}</div>
      <p class="muted small">Filled = answered · dot = flagged for review.</p></div>` : ""}`;

  const body = document.getElementById("qBody");
  if (q.type === "choice") {
    body.innerHTML = choiceHtml(p, false);
    const pick = (i) => {
      if (p.need === 1) p.selected = new Set([i]);
      else if (p.selected.has(i)) p.selected.delete(i);
      else if (p.selected.size < p.need) p.selected.add(i);
      renderExam(true);
    };
    s.pickOption = pick;
    body.querySelectorAll("[data-opt]").forEach((btn) => {
      btn.onclick = () => pick(parseInt(btn.dataset.opt, 10));
    });
  } else if (q.type === "matching") {
    s.pickOption = null;
    body.innerHTML = matchingHtml(p, false);
    wireMatching(body, p, () => renderExam(true));
  }
  // Swipe left/right to move between questions (ignoring drags on
  // answers, descriptions, buttons and exhibit images).
  const card = document.getElementById("examCard");
  let swipeX = null, swipeY = null;
  card.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button, img, input, textarea, select, [data-answer], [data-desc]")) return;
    swipeX = e.clientX; swipeY = e.clientY;
  });
  card.addEventListener("pointerup", (e) => {
    if (swipeX === null) return;
    const dx = e.clientX - swipeX, dy = e.clientY - swipeY;
    swipeX = null;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0 && s.index < s.items.length - 1) { s.index += 1; renderExam(); }
    else if (dx > 0 && s.index > 0) { s.index -= 1; renderExam(); }
  });
  document.getElementById("examPrev").onclick = () => { s.index -= 1; renderExam(); };
  document.getElementById("examNext").onclick = () => { s.index += 1; renderExam(); };
  document.getElementById("examFlag").onclick = () => { p.flagged = !p.flagged; renderExam(); };
  document.getElementById("toggleNav").onclick = () => { s.showNav = !s.showNav; renderExam(); };
  document.getElementById("submitExamBtn").onclick = confirmSubmitExam;
  document.getElementById("examExit").onclick = () => {
    if (!confirm("Leave the exam? Your answers in this attempt will be lost.")) return;
    stopAllTimers();
    session = null;
    returnTarget(s, "Exam", showExamSetup).fn();
  };
  $app.querySelectorAll("[data-nav]").forEach((btn) => {
    btn.onclick = () => { s.index = parseInt(btn.dataset.nav, 10); renderExam(); };
  });
  window.scrollTo(0, scrollY);
}
function confirmSubmitExam() {
  const s = session;
  const unanswered = s.items.filter((p) => !examAnswered(p)).length;
  const flagged = s.items.filter((p) => p.flagged).length;
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop"><div class="modal" role="dialog">
      <h2>Submit exam?</h2>
      <p class="muted">${unanswered ? `${unanswered} question${unanswered === 1 ? " is" : "s are"} unanswered. ` : "All questions answered. "}
      ${flagged ? `${flagged} flagged for review. ` : ""}You can't change answers after submitting.</p>
      <div class="btn-row">
        <button class="btn secondary" id="submitCancel">Keep going</button>
        <button class="btn" id="submitYes">Submit</button>
      </div>
    </div></div>`;
  document.getElementById("submitCancel").onclick = () => { root.innerHTML = ""; };
  document.getElementById("submitYes").onclick = () => { root.innerHTML = ""; submitExam(); };
}
async function submitExam() {
  const s = session;
  if (!s || s.kind !== "exam") return;
  stopExamTimer();
  const duration = Math.round((Date.now() - s.startedAt) / 1000);
  const breakdown = {};
  const changedKeys = [];
  let score = 0;
  for (const p of s.items) {
    p.answered = true;
    p.isCorrect = scorePrepared(p);
    if (p.isCorrect) score += 1;
    const ch = chapterOf(p.q);
    breakdown[ch] = breakdown[ch] || { total: 0, correct: 0 };
    breakdown[ch].total += 1;
    if (p.isCorrect) breakdown[ch].correct += 1;
    awardAnswer(p.isCorrect, 10, true);
    changedKeys.push(recordAnswer(p.q, p.isCorrect));
  }
  persistStats(changedKeys);
  const record = {
    taken_at: new Date().toISOString(),
    total: s.items.length, score, duration_s: duration, breakdown,
  };
  if (s.diagnostic) {
    // Diagnostic: record stats (done above) and test-out chapters, but keep
    // it out of exam history so it never counts toward the mock ladder/gate.
    const pct = Math.round((score / s.items.length) * 100);
    const perChapter = {};
    for (const p of s.items) {
      const ch = chapterOf(p.q);
      perChapter[ch] = perChapter[ch] || { sampled: 0, correct: 0 };
      perChapter[ch].sampled += 1;
      if (p.isCorrect) perChapter[ch].correct += 1;
    }
    const newTestedOut = pct >= 60
      ? Object.keys(perChapter).map(Number)
          .filter((ch) => perChapter[ch].sampled >= 1 &&
                          perChapter[ch].correct === perChapter[ch].sampled &&
                          !roadmap.testedOut.includes(ch))
      : [];
    roadmap.testedOut = [...new Set([...roadmap.testedOut, ...newTestedOut])].sort((a, b) => a - b);
    roadmap.diagnosticDone = true;
    roadmap.diagnosticScore = pct;
    persistRoadmap();
    showDiagnosticResults(s, record, newTestedOut);
    return;
  }
  await persistExam(record);
  showExamResults(s, record);
}
function showExamResults(s, record) {
  const pct = Math.round((record.score / record.total) * 100);
  const passed = pct >= PASS_MARK;
  const wrong = s.items.filter((p) => !p.isCorrect);
  const backTarget = returnTarget(s, "Exam", showExamSetup);
  const actions = [
    ...(wrong.length
      ? [{ label: `🎯 Practise my ${wrong.length} mistake${wrong.length === 1 ? "" : "s"}`,
           primary: true,
           fn: () => startPractice(shuffle(wrong.map((p) => p.q)), "My mistakes",
             { returnTo: { label: "Exam", fn: showExamSetup } }) }]
      : [{ label: "🎉 Perfect score — continue →", primary: true, fn: showHome }]),
    { label: "⏱️ Take another mock", fn: showExamSetup },
    { label: "🏆 Leaderboard", fn: () => showLeaderboard("best") },
    ...(backTarget.label !== "Exam"
      ? [{ label: `← ${backTarget.label}`, fn: () => backTarget.fn() }] : []),
    { label: "🏠 Home", fn: showHome },
  ];
  $app.innerHTML = `
    <div class="card score-hero">
      <div class="score">${record.score}/${record.total}</div>
      <p class="${passed ? "pass" : "fail"}">${pct}% — ${passed ? "PASS ✓" : `below the ${PASS_MARK}% pass mark`}</p>
      <p class="muted">Time used ${fmtTime(record.duration_s)} of ${fmtTime(record.total * SECONDS_PER_QUESTION)} · ⭐ ${s.xp || 0} XP earned</p>
    </div>
    ${summaryActionsHtml("examTop", actions)}
    <div class="card">
      <h2>Chapter breakdown</h2>
      ${Object.keys(record.breakdown).sort((a, b) => a - b).map((ch) => {
        const b = record.breakdown[ch];
        const p = Math.round((b.correct / b.total) * 100);
        const cls = p < 60 ? "low" : p < 80 ? "mid" : "high";
        return `<div class="chapter-row">
          <span class="chapter-name">Ch ${ch} · ${esc(CHAPTERS[ch] || "")}</span>
          <span class="chapter-meta">${b.correct}/${b.total} · ${p}%</span>
          <div class="bar"><div class="${cls}" data-width="${p}" style="width:0%"></div></div>
        </div>`;
      }).join("")}
    </div>
    <div class="card">
      <h2>Review every question</h2>
      ${s.items.map((p) => reviewItemHtml(p)).join("")}
    </div>
    ${summaryActionsHtml("examBottom", actions)}`;
  showSummaryTab("exam");
  wireSummaryActions("examTop", actions);
  wireSummaryActions("examBottom", actions);
  animateBars($app);
  checkStageCelebrations();
  window.scrollTo(0, 0);
}

/* ───────────────────────── flashcards ───────────────────────── */
function flashcardBackHtml(p) {
  const q = p.q;
  let answer = "";
  if (q.type === "choice") {
    answer = `<div class="options">${q.options.filter((o) => o.correct).map((o) =>
      `<div class="option correct"><span class="marker">✓</span>
        <span class="opt-body">${o.image ? `<img src="${esc(o.image)}" data-zoom="${esc(o.image)}" alt="Answer option image — tap to enlarge">` : ""}
        <span>${esc(o.text)}</span></span></div>`).join("")}</div>`;
  } else if (q.type === "matching") {
    answer = q.pairs.map((pair) =>
      `<p class="review-line">${esc(pair.description)} <span class="tag good">→ ${esc(pair.answer)}</span></p>`).join("");
  } else {
    answer = exhibitHtml(q, splitRevealImages(q).answer);
  }
  return `<div class="q-meta"><span>Answer</span><span>Q${q.num} · Ch ${chapterOf(q)}</span></div>
    ${answer}
    ${explainSimplyHtml(q)}
    ${q.explanation ? `<details class="full-explanation"><summary>Full explanation (exam words)</summary>
      <div class="explanation">${esc(q.explanation)}</div></details>` : ""}`;
}
function startFlashcards(pool, title, meta = {}) {
  stopAllTimers();
  setActiveTab(meta.tab || "learn");
  session = { kind: "flashcards", title, xp: 0, items: pool.map(prepare), index: 0,
              results: [], flipped: false, fromRoadmap: Boolean(meta.fromRoadmap),
              returnTo: meta.returnTo || null };
  renderFlashcard();
}
function renderFlashcard() {
  const s = session;
  const p = s.items[s.index];
  const q = p.q;
  const frontExhibits = q.type === "reveal" ? splitRevealImages(q).exhibits : q.images;
  $app.innerHTML = `
    <div class="q-meta"><span>${esc(s.title)}</span><span>Known: ${s.results.filter(Boolean).length}/${s.results.length} · ${sessionHudHtml()}</span></div>
    <div class="progress-track"><div style="width:${(s.index / s.items.length) * 100}%"></div></div>
    <div class="flashcard ${s.flipped ? "flipped" : ""}" id="flashcard">
      <div class="flashcard-inner">
        <section class="flash-face flash-front card">
          ${questionHeadHtml(q, `Card ${s.index + 1} of ${s.items.length}`)}
          ${exhibitHtml(q, frontExhibits)}
          ${q.type === "choice" ? `<div class="options">${p.options.map((o) =>
            `<div class="option"><span class="opt-body">${o.image ? `<img src="${esc(o.image)}" data-zoom="${esc(o.image)}" alt="Answer option image — tap to enlarge">` : ""}<span>${esc(o.text)}</span></span></div>`).join("")}</div>` : ""}
          ${q.type === "matching" ? q.pairs.map((pair) => `<p class="review-line">• ${esc(pair.description)}</p>`).join("") : ""}
          ${q.type === "reveal" && q.descriptions && q.descriptions.length
            ? q.descriptions.map((d) => `<p class="review-line">• ${esc(d)}</p>`).join("") : ""}
          <p class="muted small">Tap the card or press Space to flip.</p>
        </section>
        <section class="flash-face flash-back card">${flashcardBackHtml(p)}</section>
      </div>
    </div>
    <div class="btn-row" id="flashActions"></div>
    <button class="btn secondary block" id="quitSession" style="margin-top:.6rem">End session</button>`;
  const actions = document.getElementById("flashActions");
  const flip = () => { s.flipped = !s.flipped; renderFlashcard(); };
  document.getElementById("flashcard").addEventListener("click", (e) => {
    if (e.target.closest("[data-zoom]")) return;
    flip();
  });
  s.flipCard = flip;
  if (!s.flipped) {
    actions.innerHTML = `<button class="btn" id="flipBtn">Flip card</button>`;
    document.getElementById("flipBtn").onclick = flip;
  } else {
    actions.innerHTML = `
      <button class="btn secondary" id="dontKnowBtn">✕ Don't know</button>
      <button class="btn" id="knowBtn">✓ I knew it</button>`;
    const mark = (known) => {
      p.answered = true;
      p.isCorrect = known;
      s.results.push(known);
      awardAnswer(known, 5);
      persistStats([recordAnswer(q, known)]);
      if (s.index === s.items.length - 1) showFlashcardSummary();
      else { s.index += 1; s.flipped = false; renderFlashcard(); }
    };
    s.markCard = mark;
    document.getElementById("knowBtn").onclick = () => mark(true);
    document.getElementById("dontKnowBtn").onclick = () => mark(false);
  }
  document.getElementById("quitSession").onclick = () => {
    if (s.results.length) showFlashcardSummary();
    else returnTarget(s, "Learn", showLearn).fn();
  };
  window.scrollTo(0, 0);
}
function showFlashcardSummary() {
  const s = session;
  const attempted = s.items.slice(0, s.results.length);
  const known = s.results.filter(Boolean).length;
  const unknown = attempted.filter((p) => !p.isCorrect);
  const backTarget = returnTarget(s, "Learn", showLearn);
  const actions = [
    ...(unknown.length
      ? [{ label: "🎯 Practise the don't-knows", primary: true,
           fn: () => startPractice(shuffle(unknown.map((p) => p.q)), "My mistakes",
             { tab: s.returnTo && /^Chapter/.test(s.returnTo.label) ? "learn" : undefined,
               returnTo: s.returnTo }) }]
      : [{ label: "Continue →", primary: true, fn: showHome }]),
    { label: `← ${backTarget.label}`, fn: () => backTarget.fn() },
    { label: "🏠 Home", fn: showHome },
  ];
  $app.innerHTML = `
    <div class="card score-hero">
      <div class="score">${known}/${attempted.length}</div>
      <p class="muted">cards known · ⭐ ${s.xp || 0} XP earned</p>
      <p class="muted">${unknown.length
        ? `${unknown.length} card${unknown.length === 1 ? "" : "s"} added to My mistakes in Practice.`
        : "You knew them all. 🎉"}</p>
    </div>
    ${summaryActionsHtml("flashTop", actions)}
    ${summaryActionsHtml("flashBottom", actions)}`;
  showSummaryTab("learn");
  wireSummaryActions("flashTop", actions);
  wireSummaryActions("flashBottom", actions);
  checkStageCelebrations();
  window.scrollTo(0, 0);
}

/* ───────────────────────── speed round ───────────────────────── */
function showSpeedSetup() {
  const best = Number(localStorage.getItem(`ccna-speed-best-${cacheId()}`) || 0);
  $app.innerHTML = `
    <button class="btn secondary" id="speedBack" style="margin-bottom:.9rem">← Practice</button>
    <h1>Speed round</h1>
    <p class="muted">60 seconds. Single-answer questions, instant feedback, no explanations until the end.
    Every answer counts toward your progress and mistakes.${best ? ` Your best is <strong>${best} correct</strong>.` : ""}</p>
    <p>${exhibitBadgeHtml()}</p>
    <div class="card">
      <button class="btn block" id="startSpeedBtn">⚡ Start 60-second round</button>
    </div>`;
  setActiveTab("practice");
  document.getElementById("speedBack").onclick = showPractice;
  document.getElementById("startSpeedBtn").onclick = startSpeed;
  window.scrollTo(0, 0);
}
function startSpeed() {
  stopAllTimers();
  setActiveTab("practice");
  const pool = shuffle(QUESTIONS.filter((q) =>
    q.type === "choice" && q.options.filter((o) => o.correct).length === 1));
  session = {
    kind: "speed", xp: 0, queue: pool, pos: 0,
    current: prepare(pool[0]), attempted: 0, score: 0, wrong: [],
    secondsLeft: 60, locked: false, startedAt: Date.now(),
  };
  speedTimerId = setInterval(() => {
    if (!session || session.kind !== "speed") { stopAllTimers(); return; }
    session.secondsLeft = Math.max(0, 60 - (Date.now() - session.startedAt) / 1000);
    const t = document.getElementById("speedTimer");
    const bar = document.getElementById("speedBar");
    if (t) {
      t.textContent = `${Math.ceil(session.secondsLeft)}s`;
      t.classList.toggle("low", session.secondsLeft <= 10);
    }
    if (bar) bar.style.width = `${(session.secondsLeft / 60) * 100}%`;
    if (session.secondsLeft <= 0) finishSpeed();
  }, 100);
  renderSpeed();
}
function renderSpeed() {
  const s = session;
  const p = s.current;
  $app.innerHTML = `
    <div class="exam-head">
      <span>⚡ Speed round · ${s.score} correct / ${s.attempted} attempted</span>
      <span class="timer ${s.secondsLeft <= 10 ? "low" : ""}" id="speedTimer">${Math.ceil(s.secondsLeft)}s</span>
    </div>
    <div class="progress-track"><div id="speedBar" style="width:${(s.secondsLeft / 60) * 100}%"></div></div>
    <div class="q-meta"><span>${sessionHudHtml()}</span><span>Keys 1–${p.options.length} work too</span></div>
    <div class="card q-card enter">
      ${questionHeadHtml(p.q, "Answer fast")}
      ${exhibitHtml(p.q)}
      <div id="qBody">${choiceHtml(p, s.locked)}</div>
    </div>
    <button class="btn secondary block" id="quitSession">End round</button>`;
  const pick = (i) => {
    if (s.locked || s.secondsLeft <= 0) return;
    s.locked = true;
    p.selected = new Set([i]);
    p.answered = true;
    p.isCorrect = scorePrepared(p);
    s.attempted += 1;
    if (p.isCorrect) s.score += 1; else s.wrong.push(p);
    awardAnswer(p.isCorrect, 5);
    persistStats([recordAnswer(p.q, p.isCorrect)]);
    document.getElementById("qBody").innerHTML = choiceHtml(p, true);
    setTimeout(() => {
      if (!session || session.kind !== "speed" || session.secondsLeft <= 0) return;
      s.pos += 1;
      if (s.pos >= s.queue.length) { s.queue = shuffle(s.queue); s.pos = 0; }
      s.current = prepare(s.queue[s.pos]);
      s.locked = false;
      renderSpeed();
    }, p.isCorrect ? 380 : 850);
  };
  s.pickOption = pick;
  $app.querySelectorAll("[data-opt]").forEach((btn) => {
    btn.onclick = () => pick(parseInt(btn.dataset.opt, 10));
  });
  document.getElementById("quitSession").onclick = finishSpeed;
}
function finishSpeed() {
  const s = session;
  if (!s || s.kind !== "speed") return;
  stopAllTimers();
  const bestKey = `ccna-speed-best-${cacheId()}`;
  const best = Math.max(s.score, Number(localStorage.getItem(bestKey) || 0));
  try { localStorage.setItem(bestKey, String(best)); } catch (e) {}
  const accuracy = s.attempted ? Math.round((s.score / s.attempted) * 100) : 0;
  const actions = [
    { label: "⚡ Go again", primary: true, fn: startSpeed },
    ...(s.wrong.length
      ? [{ label: `🎯 Practise the ${s.wrong.length} you missed`,
           fn: () => startPractice(shuffle(s.wrong.map((p) => p.q)), "My mistakes",
             { returnTo: { label: "Practice", fn: showPractice } }) }]
      : []),
    { label: "← Practice", fn: showPractice },
    { label: "🏠 Home", fn: showHome },
  ];
  $app.innerHTML = `
    <div class="card score-hero">
      <div class="score">${s.score}</div>
      <p class="muted">correct in 60 seconds · ${s.attempted} attempted · ${accuracy}% accuracy</p>
      <p class="muted">⭐ ${s.xp || 0} XP earned · best round: ${best} correct</p>
    </div>
    ${summaryActionsHtml("speedTop", actions)}
    ${s.wrong.length ? `<div class="card"><h2>What you missed</h2>
      ${s.wrong.map((p, i) => reviewItemHtml(p, i)).join("")}</div>`
      : `<div class="card empty">🎉 No misses that round.</div>`}
    ${summaryActionsHtml("speedBottom", actions)}`;
  session = null;
  showSummaryTab("practice");
  wireSummaryActions("speedTop", actions);
  wireSummaryActions("speedBottom", actions);
  wireReviewAi(s.wrong);
  window.scrollTo(0, 0);
}

/* ───────────────────────── subnetting drill ───────────────────────── */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ipToInt = (ip) => ip.split(".").reduce((acc, part) => ((acc << 8) + Number(part)) >>> 0, 0);
const intToIp = (n) => [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join(".");
function subnetInfo(ipInt, prefix) {
  const mask = prefix === 0 ? 0 : (0xFFFFFFFF << (32 - prefix)) >>> 0;
  const network = (ipInt & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  const total = Math.pow(2, 32 - prefix);
  return {
    mask: intToIp(mask), network: intToIp(network), broadcast: intToIp(broadcast),
    first: intToIp(network + 1), last: intToIp(broadcast - 1),
    total, usable: Math.max(0, total - 2),
    blockSize: Math.pow(2, 32 - prefix),
  };
}
function generateSubnetQuestion(seed, difficulty = "medium") {
  const rng = mulberry32(seed);
  const ranges = { easy: [24, 30], medium: [16, 30], hard: [8, 30] };
  const [lo, hi] = ranges[difficulty] || ranges.medium;
  const prefix = lo + Math.floor(rng() * (hi - lo + 1));
  let octets;
  do {
    octets = [1 + Math.floor(rng() * 223), Math.floor(rng() * 256),
      Math.floor(rng() * 256), Math.floor(rng() * 256)];
  } while (octets[0] === 127);
  const ip = octets.join(".");
  const info = subnetInfo(ipToInt(ip), prefix);
  const types = ["network", "broadcast", "first", "last", "hosts", "mask", "prefix"];
  const type = types[Math.floor(rng() * types.length)];
  const prompts = {
    network: `What is the network address of ${ip}/${prefix}?`,
    broadcast: `What is the broadcast address of ${ip}/${prefix}?`,
    first: `What is the first usable host address in ${ip}/${prefix}?`,
    last: `What is the last usable host address in ${ip}/${prefix}?`,
    hosts: `How many usable host addresses are in a /${prefix} subnet?`,
    mask: `What is the subnet mask for /${prefix}?`,
    prefix: `What prefix length is the subnet mask ${info.mask}? (Answer like /24)`,
  };
  const answers = {
    network: info.network, broadcast: info.broadcast, first: info.first,
    last: info.last, hosts: String(info.usable), mask: info.mask,
    prefix: `/${prefix}`,
  };
  const explanation =
    `/${prefix} = mask ${info.mask}. The subnet has 2^(32−${prefix}) = ${info.total.toLocaleString()} addresses, ` +
    `so ${info.usable.toLocaleString()} usable hosts. Network ${info.network}, ` +
    `usable range ${info.first} – ${info.last}, broadcast ${info.broadcast}.`;
  return { seed, difficulty, type, ip, prefix, info,
    prompt: prompts[type], answer: answers[type], explanation };
}
function checkSubnetAnswer(question, input) {
  const norm = String(input || "").trim().toLowerCase().replace(/,/g, "").replace(/\s+/g, "");
  if (!norm) return false;
  if (question.type === "prefix") {
    return norm === `/${question.prefix}` || norm === String(question.prefix);
  }
  if (question.type === "hosts") return Number(norm) === question.info.usable;
  const parts = norm.split(".");
  if (parts.length !== 4 || parts.some((x) => !/^\d{1,3}$/.test(x) || Number(x) > 255)) return false;
  return parts.map(Number).join(".") === question.answer;
}
function showSubnetSetup() {
  let difficulty = "medium";
  let count = "10";
  setActiveTab("learn");
  $app.innerHTML = `
    <button class="btn secondary" id="subnetBack" style="margin-bottom:.9rem">← Subnetting tutor</button>
    <h1>Subnetting drill</h1>
    <p class="muted">Questions about subnetting. You see the steps for the answer after each question.
    New to subnetting? Read the tutor first.</p>
    <button class="btn secondary block" id="subnetTutorBtn" style="margin-bottom:1rem">📖 Subnetting tutor — learn the method first</button>
    <div class="card">
      <h3>Difficulty</h3>
      ${pillRow("subnetDifficulty", ["easy", "medium", "hard"], difficulty)}
      <p class="muted small">Easy /24–/30 · Medium /16–/30 · Hard /8–/30</p>
      <h3>How many questions?</h3>
      ${pillRow("subnetCount", ["10", "20", "40"], count)}
      <button class="btn block" id="startSubnetBtn">Start drill</button>
    </div>`;
  document.getElementById("subnetBack").onclick = showSubnetTutor;
  document.getElementById("subnetTutorBtn").onclick = showSubnetTutor;
  wirePills("subnetDifficulty", (v) => { difficulty = v; });
  wirePills("subnetCount", (v) => { count = v; });
  document.getElementById("startSubnetBtn").onclick = () =>
    startSubnet(difficulty, parseInt(count, 10),
      { returnTo: { label: "Subnetting tutor", fn: showSubnetTutor } });
  window.scrollTo(0, 0);
}
function startSubnet(difficulty, count, meta = {}) {
  stopAllTimers();
  setActiveTab("learn");
  const baseSeed = Math.floor(Math.random() * 1e9);
  session = {
    kind: "subnet", xp: 0, difficulty, total: count, index: 0,
    score: 0, results: [], baseSeed,
    current: generateSubnetQuestion(baseSeed, difficulty), answered: false,
    milestone: meta.milestone || null,
    fromRoadmap: Boolean(meta.fromRoadmap),
    returnTo: meta.returnTo || null,
  };
  renderSubnet();
}
function renderSubnet() {
  const s = session;
  const q = s.current;
  $app.innerHTML = `
    <div class="q-meta"><span>Subnetting drill · ${esc(s.difficulty)}</span>
      <span>${s.score}/${s.results.length} · ${sessionHudHtml()}</span></div>
    <div class="progress-track"><div style="width:${(s.index / s.total) * 100}%"></div></div>
    <div class="card q-card enter">
      <div class="q-meta"><span>Question ${s.index + 1} of ${s.total}</span><span>Generated drill</span></div>
      <div class="q-text">${esc(q.prompt)}</div>
      <form id="subnetForm">
        <input class="subnet-input" id="subnetInput" type="text" autocomplete="off"
          autocapitalize="off" spellcheck="false"
          inputmode="${q.type === "hosts" ? "numeric" : "text"}"
          placeholder="${q.type === "hosts" ? "e.g. 62" : q.type === "prefix" ? "e.g. /24" : "e.g. 192.168.1.64"}">
        <div id="qFeedback"></div>
        <div class="btn-row" id="qActions">
          <button class="btn" id="subnetCheck" type="submit">Check answer</button>
        </div>
      </form>
    </div>
    <button class="btn secondary block" id="quitSession">End drill</button>`;
  const input = document.getElementById("subnetInput");
  input.focus();
  document.getElementById("quitSession").onclick = () => {
    if (s.results.length) showSubnetSummary();
    else returnTarget(s, "Subnetting tutor", showSubnetTutor).fn();
  };
  document.getElementById("subnetForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!s.answered) {
      s.answered = true;
      const isCorrect = checkSubnetAnswer(q, input.value);
      s.results.push(isCorrect);
      if (isCorrect) s.score += 1;
      bumpDaily(1);
      const gained = awardAnswer(isCorrect);
      input.disabled = true;
      input.classList.add(isCorrect ? "input-good" : "input-bad");
      document.getElementById("qFeedback").innerHTML = `
        <div class="feedback ${isCorrect ? "good" : "bad"}">
          <div class="verdict">${isCorrect ? `✓ Correct${gained ? ` · +${gained} XP` : ""}` : `✕ Answer: ${esc(q.answer)}`}</div>
          <div class="explanation">${esc(q.explanation)}</div>
        </div>`;
      const last = s.index === s.total - 1;
      document.getElementById("qActions").innerHTML =
        `<button class="btn" id="nextBtn" type="submit">${last ? "See summary" : "Next question →"}</button>`;
      document.getElementById("nextBtn").focus();
    } else if (s.index === s.total - 1) {
      showSubnetSummary();
    } else {
      s.index += 1;
      s.answered = false;
      s.current = generateSubnetQuestion(s.baseSeed + s.index * 7919, s.difficulty);
      renderSubnet();
    }
  });
  window.scrollTo(0, 0);
}
function showSubnetSummary() {
  const s = session;
  const pct = s.results.length ? Math.round((s.score / s.results.length) * 100) : 0;
  let milestoneNote = "";
  const milestoneKey = s.milestone || (["medium", "hard"].includes(s.difficulty) ? s.difficulty : null);
  if (milestoneKey && !s.summaryRecorded) {
    s.summaryRecorded = true;
    if (s.results.length >= 10) {
      const prev = roadmap.subnetMilestones[milestoneKey] || 0;
      roadmap.subnetMilestones[milestoneKey] = Math.max(prev, pct);
      persistRoadmap();
      if (s.fromRoadmap || s.milestone) {
        milestoneNote = pct >= 80
          ? `🏁 ${milestoneKey} subnetting milestone hit at ${pct}%!`
          : `Milestone best is now ${roadmap.subnetMilestones[milestoneKey]}% — 80% on a 10-question ${milestoneKey} drill hits it.`;
      }
    } else if (s.fromRoadmap || s.milestone) {
      milestoneNote = "Finish a full 10-question drill for the milestone to count.";
    }
  }
  const difficulty = s.difficulty, total = s.total,
    meta = { milestone: s.milestone, fromRoadmap: s.fromRoadmap, returnTo: s.returnTo };
  const back = returnTarget(s, "Subnetting tutor", showSubnetTutor);
  const actions = [
    { label: "🔁 Drill again", primary: true, fn: () => startSubnet(difficulty, total, meta) },
    { label: `← ${back.label}`, fn: () => back.fn() },
    { label: "🏠 Home", fn: showHome },
  ];
  $app.innerHTML = `
    <div class="card score-hero">
      <div class="score">${s.score}/${s.results.length}</div>
      <p class="${pct >= PASS_MARK ? "pass" : "fail"}">${pct}%</p>
      <p class="muted">Subnetting drill (${esc(s.difficulty)}) · ⭐ ${s.xp || 0} XP earned</p>
      ${milestoneNote ? `<p class="muted"><strong>${esc(milestoneNote)}</strong></p>` : ""}
    </div>
    ${summaryActionsHtml("subnetTop", actions)}
    ${summaryActionsHtml("subnetBottom", actions)}`;
  session = null;
  showSummaryTab("learn");
  wireSummaryActions("subnetTop", actions);
  wireSummaryActions("subnetBottom", actions);
  checkStageCelebrations();
  window.scrollTo(0, 0);
}

/* ───────────────────────── keyboard shortcuts ───────────────────────── */
function handleKeyboard(e) {
  if (!session || e.metaKey || e.ctrlKey || e.altKey) return;
  const modal = document.getElementById("modalRoot");
  if (modal && modal.innerHTML) return;
  const tag = (e.target && e.target.tagName) || "";
  if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
  const key = e.key.toLowerCase();
  const optionIndex = /^[1-9]$/.test(key) ? Number(key) - 1
    : /^[a-h]$/.test(key) ? key.charCodeAt(0) - 97 : -1;

  if (session.kind === "practice") {
    const p = session.items[session.index];
    if (p.answered) {
      if (key === "enter") { e.preventDefault(); const b = document.getElementById("nextBtn"); if (b) b.click(); }
      return;
    }
    if (optionIndex >= 0 && session.pickOption && p.type === "choice" &&
        optionIndex < p.options.length) {
      e.preventDefault();
      session.pickOption(optionIndex);
    } else if (key === "enter") {
      e.preventDefault();
      const b = document.getElementById("checkBtn");
      if (b && !b.disabled) b.click();
    }
  } else if (session.kind === "exam") {
    const p = session.items[session.index];
    if (optionIndex >= 0 && session.pickOption && p.type === "choice" &&
        optionIndex < p.options.length) {
      e.preventDefault();
      session.pickOption(optionIndex);
    } else if (key === "arrowright" || key === "enter") {
      e.preventDefault();
      if (session.index < session.items.length - 1) { session.index += 1; renderExam(); }
    } else if (key === "arrowleft") {
      if (session.index > 0) { session.index -= 1; renderExam(); }
    } else if (key === "f") {
      p.flagged = !p.flagged;
      renderExam(true);
    }
  } else if (session.kind === "flashcards") {
    if (key === " " || key === "enter") {
      e.preventDefault();
      if (session.flipCard) session.flipCard();
    } else if (session.flipped && session.markCard && (key === "k" || key === "1")) {
      session.markCard(true);
    } else if (session.flipped && session.markCard && (key === "x" || key === "2")) {
      session.markCard(false);
    }
  } else if (session.kind === "speed") {
    if (optionIndex >= 0 && session.pickOption &&
        optionIndex < session.current.options.length) {
      e.preventDefault();
      session.pickOption(optionIndex);
    }
  }
}

/* ───────────────────────── practical labs ─────────────────────────
   Five Packet Tracer labs from data/labs.json. The actual build happens
   in Packet Tracer; this is the guide, worksheet checker and score tracker. */

function stopLabTimer() {
  if (labTimerId) { clearInterval(labTimerId); labTimerId = null; }
  if (labSession) labSession.running = false;
}
function prefixForHosts(hosts) {
  let bits = 2;
  while ((2 ** bits) - 2 < hosts) bits += 1;
  return 32 - bits;
}
function maskForPrefix(prefix) {
  return intToIp(prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0);
}
function computeLabAnswers(lab) {
  const parentIp = lab.parentNetwork.split("/")[0];
  const base = ipToInt(parentIp);
  const lan = (hosts, offset) => {
    const prefix = prefixForHosts(hosts);
    const size = 2 ** (32 - prefix);
    const network = (base + offset) >>> 0;
    return {
      hosts, prefix, mask: maskForPrefix(prefix), size,
      network: intToIp(network),
      first: intToIp(network + 1),
      last: intToIp(network + size - 2),
      broadcast: intToIp(network + size - 1),
      second: intToIp(network + 2),
    };
  };
  const lan1 = lan(lab.lan1Hosts, 0);
  const lan2 = lan(lab.lan2Hosts, lan1.size);
  return {
    lan1, lan2,
    devices: {
      routerLan1: { name: lab.devices.router, iface: "G0/0/1", ip: lan1.first, mask: lan1.mask, gateway: "—" },
      routerLan2: { name: lab.devices.router, iface: "G0/0/0", ip: lan2.first, mask: lan2.mask, gateway: "—" },
      switchVlan1: { name: lab.devices.switch, iface: "VLAN 1", ip: lan1.second, mask: lan1.mask, gateway: lan1.first },
      pcA: { name: lab.devices.pcA, iface: "Fa0", ip: lan1.last, mask: lan1.mask, gateway: lan1.first },
      pcB: { name: lab.devices.pcB, iface: "Fa0", ip: lan2.last, mask: lan2.mask, gateway: lan2.first },
    },
  };
}
/* Command matching: keyword tokens may be abbreviated to a prefix of
   3+ characters; value tokens (names, secrets, IPs, numbers) must match
   exactly, case-sensitive where flagged. */
function cmdToken(t, opts = {}) { return { t, exact: Boolean(opts.exact), cs: Boolean(opts.cs) }; }
function matchCommand(input, expected) {
  const tokens = String(input || "").trim().split(/\s+/).filter(Boolean);
  if (tokens.length !== expected.length) return false;
  return expected.every((exp, i) => {
    const got = tokens[i];
    if (exp.exact) return exp.cs ? got === exp.t : got.toLowerCase() === exp.t.toLowerCase();
    const g = got.toLowerCase(), e = exp.t.toLowerCase();
    return g === e || (g.length >= 2 && e.startsWith(g));
  });
}
function labCommandSpecs(lab, ans) {
  const s = lab.security, d = lab.devices;
  const V = (t) => cmdToken(t, { exact: true, cs: true });
  const N = (t) => cmdToken(t, { exact: true });
  return [
    { id: "cmd-hostname", part: 3, marks: 2,
      prompt: `On the router, set the hostname to ${d.router}`,
      display: `hostname ${d.router}`,
      expected: [cmdToken("hostname"), V(d.router)] },
    { id: "cmd-iface-ip", part: 3, marks: 3,
      prompt: `On ${d.router} G0/0/1 (LAN 1), set the IPv4 address from your worksheet`,
      display: `ip address ${ans.devices.routerLan1.ip} ${ans.devices.routerLan1.mask}`,
      expected: [cmdToken("ip"), cmdToken("address"), N(ans.devices.routerLan1.ip), N(ans.devices.routerLan1.mask)] },
    { id: "cmd-no-shutdown", part: 3, marks: 2,
      prompt: "Bring the router interface up",
      display: "no shutdown",
      expected: [cmdToken("no"), cmdToken("shutdown")] },
    { id: "cmd-switch-gateway", part: 3, marks: 2,
      prompt: `On ${d.switch}, set the default gateway to the LAN 1 router address`,
      display: `ip default-gateway ${ans.lan1.first}`,
      expected: [cmdToken("ip"), cmdToken("default-gateway"), N(ans.lan1.first)] },
    { id: "cmd-enable-secret", part: 4, marks: 3,
      prompt: `Set the enable secret to ${s.enableSecret}`,
      display: `enable secret ${s.enableSecret}`,
      expected: [cmdToken("enable"), cmdToken("secret"), V(s.enableSecret)] },
    { id: "cmd-console-password", part: 4, marks: 3,
      prompt: `Under line console 0, set the password to ${s.consolePassword} (type just the password command)`,
      display: `password ${s.consolePassword}`,
      expected: [cmdToken("password"), V(s.consolePassword)] },
    { id: "cmd-min-length", part: 4, marks: 2,
      prompt: `Set the minimum password length to ${s.minPasswordLength}`,
      display: `security passwords min-length ${s.minPasswordLength}`,
      expected: [cmdToken("security"), cmdToken("passwords"), cmdToken("min-length"), N(String(s.minPasswordLength))] },
    { id: "cmd-password-encryption", part: 4, marks: 3,
      prompt: "Encrypt all plaintext passwords in the configuration",
      display: "service password-encryption",
      expected: [cmdToken("service"), cmdToken("password-encryption")] },
    { id: "cmd-domain", part: 4, marks: 2,
      prompt: `Set the IP domain name to ${s.domain}`,
      display: `ip domain-name ${s.domain}`,
      expected: [cmdToken("ip"), cmdToken("domain-name"), V(s.domain)] },
    { id: "cmd-rsa", part: 4, marks: 3,
      prompt: `Generate RSA keys with a ${s.rsaModulus}-bit modulus for SSH`,
      display: `crypto key generate rsa modulus ${s.rsaModulus}`,
      expected: [cmdToken("crypto"), cmdToken("key"), cmdToken("generate"), cmdToken("rsa"),
                 cmdToken("modulus"), N(String(s.rsaModulus))],
      alsoAccept: [[cmdToken("crypto"), cmdToken("key"), cmdToken("generate"), cmdToken("rsa")]] },
    { id: "cmd-username", part: 4, marks: 3,
      prompt: `Create the SSH user ${s.sshUsername} with secret ${s.sshSecret}`,
      display: `username ${s.sshUsername} secret ${s.sshSecret}`,
      expected: [cmdToken("username"), V(s.sshUsername), cmdToken("secret"), V(s.sshSecret)],
      alsoAccept: [[cmdToken("username"), V(s.sshUsername), cmdToken("privilege"), N("15"),
                    cmdToken("secret"), V(s.sshSecret)]] },
    { id: "cmd-transport-ssh", part: 4, marks: 3,
      prompt: "Under line vty, allow SSH only (no Telnet)",
      display: "transport input ssh",
      expected: [cmdToken("transport"), cmdToken("input"), cmdToken("ssh")] },
  ];
}
function checkLabCommand(spec, input) {
  if (matchCommand(input, spec.expected)) return true;
  return (spec.alsoAccept || []).some((alt) => matchCommand(input, alt));
}
function labChecklist(lab, ans) {
  const d = lab.devices, s = lab.security;
  const link = (i) => lab.links[i];
  return [
    { id: "chk-place", part: 1, marks: 3,
      label: `Place ${d.pcA}, ${d.switch}, ${d.router} and ${d.pcB} in Packet Tracer` },
    { id: "chk-link-a", part: 1, marks: 3,
      label: `Cable ${link(0).a} ${link(0).aPort} → ${link(0).b} ${link(0).bPort}` },
    { id: "chk-link-sw", part: 1, marks: 3,
      label: `Cable ${link(1).a} ${link(1).aPort} → ${link(1).b} ${link(1).bPort}` },
    { id: "chk-link-b", part: 1, marks: 3,
      label: `Cable ${link(2).a} ${link(2).aPort} → ${link(2).b} ${link(2).bPort}` },
    { id: "chk-verify-links", part: 1, marks: 3,
      label: "Check every link shows green/up on the exact ports above" },
    { id: "chk-hostnames", part: 3, marks: 2,
      label: `Set hostnames: switch ${d.switch}, router ${d.router}` },
    { id: "chk-router-ifaces", part: 3, marks: 2,
      label: `Configure both router interfaces from the device table and bring them up (no shutdown)` },
    { id: "chk-switch-vlan", part: 3, marks: 2,
      label: `Configure ${d.switch} VLAN 1 SVI from the device table and bring it up` },
    { id: "chk-save-basic", part: 3, marks: 1,
      label: "Save the running config on both devices (copy running-config startup-config)" },
    { id: "chk-shutdown-unused", part: 4, marks: 3,
      label: `Shut down every unused ${d.switch} port — only ${lab.switchActivePorts.join(" and ")} stay up` },
    { id: "chk-verify-ssh", part: 4, marks: 3,
      label: `Verify SSH: log in to ${d.router} as ${s.sshUsername} and confirm Telnet is refused` },
    { id: "chk-verify-passwords", part: 4, marks: 2,
      label: `Verify console and enable passwords work, minimum length ${s.minPasswordLength} is enforced` },
    { id: "chk-ping-a-gw", part: 5, marks: 1,
      label: `From ${d.pcA}, ping its default gateway ${ans.lan1.first}` },
    { id: "chk-ping-b-gw", part: 5, marks: 1,
      label: `From ${d.pcB}, ping its default gateway ${ans.lan2.first}` },
    { id: "chk-ping-across", part: 5, marks: 1,
      label: `Ping across the router: ${d.pcA} → ${d.pcB} (${ans.lan2.last}) and back` },
    { id: "chk-final-save", part: 5, marks: 1,
      label: "Final save on switch and router; re-check hostnames, SSH and addressing" },
  ];
}
function labWorksheetFields(lab, ans) {
  const fields = [];
  const lanFields = (key, lan, label) => {
    fields.push(
      { id: `${key}-network`, part: 2, marks: 2, label: `${label} network`, expected: lan.network, kind: "ip" },
      { id: `${key}-prefix`, part: 2, marks: 2, label: `${label} prefix / mask`, expected: `/${lan.prefix}`, kind: "prefix", prefix: lan.prefix, mask: lan.mask },
      { id: `${key}-first`, part: 2, marks: 2, label: `${label} first usable`, expected: lan.first, kind: "ip" },
      { id: `${key}-last`, part: 2, marks: 2, label: `${label} last usable`, expected: lan.last, kind: "ip" },
      { id: `${key}-broadcast`, part: 2, marks: 2, label: `${label} broadcast`, expected: lan.broadcast, kind: "ip" },
    );
  };
  lanFields("lan1", ans.lan1, `LAN 1 (${lab.lan1Hosts} hosts)`);
  lanFields("lan2", ans.lan2, `LAN 2 (${lab.lan2Hosts} hosts)`);
  const devField = (key, dev, part, ipMarks) => {
    fields.push(
      { id: `${key}-ip`, part, marks: ipMarks, label: `${dev.name} ${dev.iface} IP`, expected: dev.ip, kind: "ip", device: key, col: "ip" },
      { id: `${key}-mask`, part, marks: 1, label: `${dev.name} ${dev.iface} mask`, expected: dev.mask, kind: "mask", device: key, col: "mask" },
    );
    if (dev.gateway !== "—") {
      fields.push({ id: `${key}-gateway`, part, marks: 1, label: `${dev.name} gateway`,
        expected: dev.gateway, kind: "ip", device: key, col: "gateway" });
    }
  };
  devField("routerLan1", ans.devices.routerLan1, 3, 2);
  devField("routerLan2", ans.devices.routerLan2, 3, 2);
  devField("switchVlan1", ans.devices.switchVlan1, 3, 1);
  devField("pcA", ans.devices.pcA, 5, 1);
  devField("pcB", ans.devices.pcB, 5, 1);
  return fields;
}
function checkWorksheetField(field, input) {
  const raw = String(input || "").trim();
  if (!raw) return false;
  if (field.kind === "prefix") {
    const p = raw.replace(/^\//, "");
    if (/^\d{1,2}$/.test(p)) return parseInt(p, 10) === field.prefix;
    return raw === field.mask;
  }
  if (field.kind === "mask") {
    if (raw === field.expected) return true;
    const p = raw.replace(/^\//, "");
    return /^\d{1,2}$/.test(p) && maskForPrefix(parseInt(p, 10)) === field.expected;
  }
  return raw.split("/")[0].trim() === field.expected;
}
function labElements(lab, ans) {
  return {
    checklist: labChecklist(lab, ans),
    fields: labWorksheetFields(lab, ans),
    commands: labCommandSpecs(lab, ans),
  };
}
function labScore(lab, elements, state) {
  let score = 0, total = 0;
  const byPart = {};
  const add = (part, marks, earned) => {
    total += marks;
    if (earned) score += marks;
    byPart[part] = byPart[part] || { score: 0, total: 0 };
    byPart[part].total += marks;
    if (earned) byPart[part].score += marks;
  };
  for (const item of elements.checklist) add(item.part, item.marks, Boolean(state.checks[item.id]));
  for (const f of elements.fields) add(f.part, f.marks, state.fieldResults[f.id] === true);
  for (const c of elements.commands) add(c.part, c.marks, state.commandResults[c.id] === true);
  return { score, total, byPart };
}
function blankLabState() {
  return { checks: {}, fields: {}, fieldResults: {}, commands: {}, commandResults: {},
           secondsLeft: 60 * 60, solutionShown: false,
           guideDone: {}, guideHints: {}, mode: "guide" };
}
async function persistLab(labId) {
  saveLocal();
  if (!SUPABASE_ON || !authSession) return;
  const p = labProgress[labId];
  if (!p) return;
  try {
    await sbFetch("lab_progress?on_conflict=user_id,lab_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify([{
        user_id: authSession.user.id, profile, lab_id: labId,
        best_score: Math.round(p.bestScore || 0),
        state: { ...p.state, completed: Boolean(p.completed), bestScore: p.bestScore },
        updated_at: new Date().toISOString(),
      }]),
    });
  } catch (e) {
    console.warn(e);
    toast("Couldn't save lab progress to Supabase — kept on this device. (Re-run supabase/schema.sql if the lab_progress table is missing.)");
  }
}
function saveLabSession() {
  if (!labSession) return;
  const { lab, elements, state } = labSession;
  const { score, total } = labScore(lab, elements, state);
  const prev = labProgress[lab.id] || {};
  labProgress[lab.id] = {
    bestScore: Math.max(prev.bestScore || 0, score),
    completed: Boolean(prev.completed) || score >= total,
    state: { ...state, secondsLeft: labSession.secondsLeft },
    updatedAt: new Date().toISOString(),
  };
  persistLab(lab.id);
  return score;
}
function showLabs() {
  stopAllTimers();
  session = null;
  setActiveTab("labs");
  updateChrome();
  $app.innerHTML = `
    <h1>Labs</h1>
    <p class="muted">5 labs in Packet Tracer. Each lab: 100 marks, 60 minutes.
    You build the network in Packet Tracer. This app helps you and checks your work.
    Tap a lab, then choose Guide or Exam.</p>
    ${LABS.length ? `<div class="lab-grid">${LABS.map((lab) => {
      const p = labProgress[lab.id];
      const guide = labGuideFor(lab.id);
      const guideTotal = guide ? (guide.parts || []).reduce((a, part) => a + part.steps.length, 0) : 0;
      const guideDone = p && p.state && p.state.guideDone
        ? Object.values(p.state.guideDone).filter(Boolean).length : 0;
      const badge = !p ? `<span class="lab-badge">Not started</span>`
        : p.completed ? `<span class="lab-badge done">✓ Completed · best ${Math.round(p.bestScore)}/100</span>`
        : `<span class="lab-badge progress">In progress · best ${Math.round(p.bestScore || 0)}/100</span>`;
      const guideBadge = guideTotal
        ? `<span class="lab-badge">Guide steps: ${guideDone}/${guideTotal} done</span>` : "";
      return `<button class="lab-card" data-lab="${lab.id}">
        <span class="lab-org">${esc(lab.title)} · ${esc(lab.org)}</span>
        <span class="lab-meta">${esc(lab.parentNetwork)} · LAN 1: ${lab.lan1Hosts} hosts · LAN 2: ${lab.lan2Hosts} hosts<br>
        ${esc(lab.devices.pcA)} · ${esc(lab.devices.switch)} · ${esc(lab.devices.router)} · ${esc(lab.devices.pcB)}</span>
        ${badge}${guideBadge}
        <span class="mode-cta" style="color:#16a34a;font-weight:800">${p ? "Resume lab →" : "Start lab →"}</span>
      </button>`;
    }).join("")}</div>`
    : `<div class="card empty"><h2>Labs didn't load</h2>
       <p>Make sure <code>data/labs.json</code> sits next to <code>index.html</code>.</p></div>`}`;
  $app.querySelectorAll("[data-lab]").forEach((btn) => {
    btn.onclick = () => showLabChoice(parseInt(btn.dataset.lab, 10));
  });
  checkStageCelebrations();
  window.scrollTo(0, 0);
}
/* Each lab opens with a clear Guide / Exam choice. */
function showLabChoice(labId) {
  const lab = LABS.find((l) => l.id === labId);
  if (!lab) return;
  stopAllTimers();
  session = null;
  setActiveTab("labs");
  updateChrome();
  const p = labProgress[labId];
  const guide = labGuideFor(labId);
  const guideTotal = guide ? (guide.parts || []).reduce((a, part) => a + part.steps.length, 0) : 0;
  const guideDone = p && p.state && p.state.guideDone
    ? Object.values(p.state.guideDone).filter(Boolean).length : 0;
  $app.innerHTML = `
    <button class="btn secondary" id="labChoiceBack" style="margin-bottom:.9rem">← Labs</button>
    <h1>${esc(lab.title)} · ${esc(lab.org)}</h1>
    <p class="muted">100 marks · 60 minutes in Packet Tracer.
    ${p ? `Best score: ${Math.round(p.bestScore || 0)}/100${p.completed ? " · ✓ completed" : ""}.` : "Not started yet."}
    ${guideTotal ? `Guide steps done: ${guideDone}/${guideTotal}.` : ""}</p>
    <h2 class="section-title">How do you want to do this lab?</h2>
    <div class="choice-list">
      <button class="big-choice" id="labGuideChoice">
        <span class="mode-ico" aria-hidden="true">📖</span>
        <span class="big-choice-main">
          <span class="mode-title">Guide mode</span>
          <span class="mode-sub">Step by step, with help. No timer. Best when you learn.</span>
        </span>
        <span class="lesson-go">→</span>
      </button>
      <button class="big-choice" id="labExamChoice">
        <span class="mode-ico" aria-hidden="true">⏱️</span>
        <span class="big-choice-main">
          <span class="mode-title">Exam mode</span>
          <span class="mode-sub">Timed, no help, like the real test. 60 minutes.</span>
        </span>
        <span class="lesson-go">→</span>
      </button>
    </div>`;
  document.getElementById("labChoiceBack").onclick = showLabs;
  document.getElementById("labGuideChoice").onclick = () => openLab(labId, "guide");
  document.getElementById("labExamChoice").onclick = () => openLab(labId, "exam");
  window.scrollTo(0, 0);
}
function openLab(labId, mode) {
  const lab = LABS.find((l) => l.id === labId);
  if (!lab) return;
  stopAllTimers();
  session = null;
  setActiveTab("labs");
  const answers = computeLabAnswers(lab);
  const elements = labElements(lab, answers);
  const saved = labProgress[labId];
  const state = { ...blankLabState(), ...(saved && saved.state ? saved.state : {}) };
  if (mode) state.mode = mode;
  if (!state.mode) state.mode = "guide";
  labSession = {
    lab, answers, elements, state,
    secondsLeft: typeof state.secondsLeft === "number" ? state.secondsLeft : lab.suggestedMinutes * 60,
    running: false,
  };
  renderLab();
}
function labPartScoreHtml(partN) {
  const { lab, elements, state } = labSession;
  const { byPart } = labScore(lab, elements, state);
  const p = byPart[partN] || { score: 0, total: 0 };
  return `${Math.round(p.score * 10) / 10}/${p.total}`;
}
function renderLab(preserveScroll = false) {
  setFocusMode();
  const { lab, answers: ans, elements, state } = labSession;
  const s = lab.security, d = lab.devices;
  const guideMode = state.mode !== "exam" && Boolean(labGuideFor(lab.id));
  const { score, total } = labScore(lab, elements, state);
  const scrollY = window.scrollY;
  const openParts = new Set([...$app.querySelectorAll("details.part[open]")].map((el) => el.dataset.part));

  const checklistHtml = (partN) => elements.checklist.filter((i) => i.part === partN).map((item) => `
    <button class="check-item ${state.checks[item.id] ? "done" : ""}" data-check="${item.id}" aria-pressed="${Boolean(state.checks[item.id])}">
      <span class="box">${state.checks[item.id] ? "✓" : ""}</span>
      <span>${esc(item.label)}</span>
      <span class="pts">${item.marks} mk</span>
    </button>`).join("");
  const fieldCell = (f) => {
    const result = state.fieldResults[f.id];
    const cls = result === true ? "correct" : result === false ? "wrong" : "";
    const mark = result === true ? `<span class="field-mark good">✓</span>`
      : result === false ? `<span class="field-mark bad">✕</span>` : "";
    return `<div class="cmd-flex">
      <input class="ws-input ${cls}" data-field="${f.id}" value="${esc(state.fields[f.id] || "")}"
        placeholder="${f.kind === "prefix" ? "/25 or mask" : "0.0.0.0"}"
        autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="decimal"
        aria-label="${esc(f.label)}">${mark}</div>`;
  };
  const lanRows = ["lan1", "lan2"].map((key) => {
    const f = (suffix) => elements.fields.find((x) => x.id === `${key}-${suffix}`);
    const lan = key === "lan1" ? ans.lan1 : ans.lan2;
    const hosts = key === "lan1" ? lab.lan1Hosts : lab.lan2Hosts;
    return `<tr><td><strong>${key === "lan1" ? "LAN 1" : "LAN 2"}</strong><br><span class="muted small">${hosts} hosts</span></td>
      <td>${fieldCell(f("network"))}</td><td>${fieldCell(f("prefix"))}</td>
      <td>${fieldCell(f("first"))}</td><td>${fieldCell(f("last"))}</td><td>${fieldCell(f("broadcast"))}</td></tr>`;
  }).join("");
  const deviceRows = ["routerLan1", "routerLan2", "switchVlan1", "pcA", "pcB"].map((key) => {
    const dev = ans.devices[key];
    const f = (col) => elements.fields.find((x) => x.id === `${key}-${col}`);
    return `<tr><td><strong>${esc(dev.name)}</strong><br><span class="muted small">${esc(dev.iface)}</span></td>
      <td>${fieldCell(f("ip"))}</td><td>${fieldCell(f("mask"))}</td>
      <td>${dev.gateway === "—" ? '<span class="muted">—</span>' : fieldCell(f("gateway"))}</td></tr>`;
  }).join("");
  const commandsHtml = (partN) => elements.commands.filter((c) => c.part === partN).map((c) => {
    const result = state.commandResults[c.id];
    const cls = result === true ? "correct" : result === false ? "wrong" : "";
    return `<div class="cmd-row">
      <div class="cmd-prompt">${esc(c.prompt)} <span class="pts">· ${c.marks} marks</span></div>
      <div class="cmd-flex">
        <input class="cmd-input ${cls}" data-command="${c.id}" value="${esc(state.commands[c.id] || "")}"
          placeholder="Type the IOS command…" autocomplete="off" autocapitalize="off" spellcheck="false"
          aria-label="${esc(c.prompt)}">
        <button class="btn secondary" data-check-command="${c.id}">Check</button>
      </div>
      ${result === true ? `<div class="cmd-feedback"><span class="tag good">✓ Correct</span> <code class="mono">${esc(c.display)}</code></div>`
        : result === false ? `<div class="cmd-feedback"><span class="tag bad">✕ Not quite</span> — check spelling, values and word order. Abbreviations like <code class="mono">serv pass</code> are accepted. Try again.</div>` : ""}
    </div>`;
  }).join("");
  const partSection = (part, inner) => `
    <details class="part" data-part="${part.n}" ${openParts.size ? (openParts.has(String(part.n)) ? "open" : "") : (part.n === 1 ? "open" : "")}>
      <summary><span class="chev">›</span> Part ${part.n} · ${esc(part.title)}
        <span class="part-marks">${labPartScoreHtml(part.n)} of ${part.marks} marks</span></summary>
      <div class="part-body">${inner}</div>
    </details>`;

  $app.innerHTML = `
    <button class="btn secondary" id="labBack" style="margin-bottom:.9rem">✕ Exit to labs</button>
    <section class="lab-head">
      <h1>${esc(lab.title)} · ${esc(lab.org)}</h1>
      <p class="muted">Parent network <strong>${esc(lab.parentNetwork)}</strong> · LAN 1 needs ${lab.lan1Hosts} hosts · LAN 2 needs ${lab.lan2Hosts} hosts · ${lab.totalMarks} marks · ${lab.suggestedMinutes} minutes</p>
      <div class="lab-head-row">
        <div><div class="lab-score" id="labScore">${Math.round(score)}<small>/${total}</small></div>
        <div class="small" style="color:rgba(255,255,255,.87)">Live score${labProgress[lab.id] ? ` · best ${Math.round(labProgress[lab.id].bestScore || 0)}` : ""}</div></div>
        <div><div class="lab-timer" id="labTimer">${guideMode ? "—" : fmtTime(labSession.secondsLeft)}</div>
        <div class="small" style="color:rgba(255,255,255,.87)">${guideMode ? "Guide mode. No timer." : "Lab timer"}</div></div>
        ${guideMode ? "" : `<div class="btn-row" style="flex:1 1 14rem;min-width:0">
          <button class="btn secondary" id="labTimerToggle">${labSession.running ? "⏸ Pause" : "▶ Start timer"}</button>
          <button class="btn secondary" id="labTimerReset">↺ Reset timer</button>
        </div>`}
      </div>
    </section>

    <div class="card mode-toggle-card">
      <div class="choice-row" style="margin:0">
        <button class="pill ${guideMode ? "selected" : ""}" id="modeGuide">📖 Guide mode — learn step by step</button>
        <button class="pill ${guideMode ? "" : "selected"}" id="modeExam">⏱️ Exam mode — timer, no help</button>
      </div>
      <p class="muted small" style="margin:.6rem 0 0">${guideMode
        ? "Guide mode: follow each step in Packet Tracer. Tap “I need help” if you get stuck. There is no timer."
        : "Exam mode: like the real test. 60 minutes. Use the checklist, the worksheet and the command checks."}</p>
      ${guideMode && labGuideFor(lab.id) && labGuideFor(lab.id).intro
        ? `<div class="guide-intro">${richText(labGuideFor(lab.id).intro)}</div>` : ""}
    </div>

    <div class="card">
      <h2>Topology — cable exactly these ports</h2>
      <div class="table-scroll"><table class="topo-table">
        <thead><tr><th>Device</th><th>Port</th><th></th><th>Device</th><th>Port</th></tr></thead>
        <tbody>${lab.links.map((l) => `<tr>
          <td><strong>${esc(l.a)}</strong></td><td><code>${esc(l.aPort)}</code></td><td>⟷</td>
          <td><strong>${esc(l.b)}</strong></td><td><code>${esc(l.bPort)}</code></td></tr>`).join("")}
        </tbody></table></div>
      <p class="muted small" style="margin-top:.7rem">Build it in Packet Tracer; tick each step here as you finish it.
      Switch ports that stay up: <strong>${lab.switchActivePorts.map(esc).join(", ")}</strong> — shut down all others in Part 4.</p>
      <div class="kv-grid">
        <div class="kv"><div class="k">Enable secret</div><div class="v mono">${esc(s.enableSecret)}</div></div>
        <div class="kv"><div class="k">Console password</div><div class="v mono">${esc(s.consolePassword)}</div></div>
        <div class="kv"><div class="k">Min password length</div><div class="v">${s.minPasswordLength}</div></div>
        <div class="kv"><div class="k">Domain</div><div class="v mono">${esc(s.domain)}</div></div>
        <div class="kv"><div class="k">SSH user</div><div class="v mono">${esc(s.sshUsername)}</div></div>
        <div class="kv"><div class="k">SSH secret</div><div class="v mono">${esc(s.sshSecret)}</div></div>
        <div class="kv"><div class="k">RSA modulus</div><div class="v">${s.rsaModulus}</div></div>
      </div>
    </div>

    ${partSection(lab.parts[0], (guideMode ? labGuidePartHtml(lab, 1) : "") + checklistHtml(1))}
    ${partSection(lab.parts[1], (guideMode ? labGuidePartHtml(lab, 2) : "") + `
      <p class="muted small">Subnet ${esc(lab.parentNetwork)}: smallest subnet that fits each LAN,
      LAN 1 first, LAN 2 next. Router takes the first usable address, switch the second usable on LAN 1,
      PCs the last usable. Fill the worksheet, then check it — wrong fields can be retried.</p>
      <div class="table-scroll"><table class="ws-table">
        <thead><tr><th>LAN</th><th>Network</th><th>Prefix / mask</th><th>First usable</th><th>Last usable</th><th>Broadcast</th></tr></thead>
        <tbody>${lanRows}</tbody></table></div>
      <h3 style="margin-top:1.1rem">Device addressing</h3>
      <div class="table-scroll"><table class="ws-table">
        <thead><tr><th>Device</th><th>IP address</th><th>Mask</th><th>Gateway</th></tr></thead>
        <tbody>${deviceRows}</tbody></table></div>
      <div class="btn-row" style="margin-top:1rem">
        <button class="btn" id="checkWorksheet">Check worksheet</button>
        <button class="btn secondary" id="retryWorksheet">Clear wrong fields</button>
        <button class="btn secondary" id="showSolution">${state.solutionShown ? "Hide solution" : "Show worked solution"}</button>
      </div>
      <div id="solutionBox">${state.solutionShown ? `<div class="solution-box">${esc(labSolutionText(lab, ans))}</div>` : ""}</div>
    `)}
    ${partSection(lab.parts[2], (guideMode ? labGuidePartHtml(lab, 3) : "") + checklistHtml(3) + `<h3 style="margin:.9rem 0 .6rem">Type the command</h3>` + commandsHtml(3))}
    ${partSection(lab.parts[3], (guideMode ? labGuidePartHtml(lab, 4) : "") + `<h3 style="margin-bottom:.6rem">Type the command</h3>` + commandsHtml(4) + checklistHtml(4))}
    ${partSection(lab.parts[4], (guideMode ? labGuidePartHtml(lab, 5) : "") + checklistHtml(5) + `
      <p class="muted small">Configure ${esc(d.pcA)} and ${esc(d.pcB)} from the device table in Part 2, then run the ping tests.</p>`)}

    <div class="card">
      <h2>Finish</h2>
      <p class="muted">Your checklist, worksheet, command checks, timer and best score are saved
      ${SUPABASE_ON ? "in Supabase" : "on this device"} as you go — leave and resume any time.</p>
      <div class="btn-row">
        <button class="btn secondary" id="labReset">Reset this lab</button>
        <button class="btn secondary" id="labHome">🏠 Home</button>
        ${LABS.some((l) => l.id === lab.id + 1)
          ? `<button class="btn" id="labNext">Save &amp; next lab →</button>` : ""}
        <button class="btn" id="labDone">Save &amp; back to labs</button>
      </div>
    </div>`;

  document.getElementById("labBack").onclick = () => { saveLabSession(); stopLabTimer(); showLabs(); };
  document.getElementById("labDone").onclick = () => {
    const finalScore = saveLabSession();
    stopLabTimer();
    toast(`Lab saved — ${Math.round(finalScore)}/${total}.`);
    showLabs();
  };
  document.getElementById("labHome").onclick = () => {
    saveLabSession(); stopLabTimer(); showHome();
  };
  const labNextBtn = document.getElementById("labNext");
  if (labNextBtn) labNextBtn.onclick = () => {
    const finalScore = saveLabSession();
    stopLabTimer();
    toast(`Lab saved — ${Math.round(finalScore)}/${total}.`);
    showLabChoice(lab.id + 1);
  };
  document.getElementById("labReset").onclick = () => {
    if (!confirm(`Reset ${lab.title} (${lab.org})? Checklist, worksheet and timer go back to blank. Best score is kept.`)) return;
    stopLabTimer();
    labSession.state = blankLabState();
    labSession.secondsLeft = lab.suggestedMinutes * 60;
    saveLabSession();
    renderLab();
  };
  const modeGuideBtn = document.getElementById("modeGuide");
  if (modeGuideBtn) modeGuideBtn.onclick = () => {
    state.mode = "guide"; stopLabTimer(); saveLabSession(); renderLab();
  };
  const modeExamBtn = document.getElementById("modeExam");
  if (modeExamBtn) modeExamBtn.onclick = () => {
    state.mode = "exam"; saveLabSession(); renderLab();
  };
  if (guideMode) wireLabGuide();
  const timerToggle = document.getElementById("labTimerToggle");
  if (timerToggle) timerToggle.onclick = toggleLabTimer;
  const timerReset = document.getElementById("labTimerReset");
  if (timerReset) timerReset.onclick = () => {
    stopLabTimer();
    labSession.secondsLeft = lab.suggestedMinutes * 60;
    saveLabSession();
    renderLab(true);
  };
  $app.querySelectorAll("[data-check]").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.check;
      state.checks[id] = !state.checks[id];
      saveLabSession();
      renderLab(true);
    };
  });
  $app.querySelectorAll("[data-field]").forEach((input) => {
    input.oninput = () => {
      state.fields[input.dataset.field] = input.value;
      delete state.fieldResults[input.dataset.field];
      input.classList.remove("correct", "wrong");
    };
    input.onchange = () => saveLabSession();
  });
  const checkWs = document.getElementById("checkWorksheet");
  if (checkWs) checkWs.onclick = () => {
    let right = 0;
    for (const f of elements.fields) {
      state.fieldResults[f.id] = checkWorksheetField(f, state.fields[f.id]);
      if (state.fieldResults[f.id]) right += 1;
    }
    saveLabSession();
    playTone(right === elements.fields.length);
    toast(`Worksheet: ${right}/${elements.fields.length} fields correct.`);
    renderLab(true);
  };
  const retryWs = document.getElementById("retryWorksheet");
  if (retryWs) retryWs.onclick = () => {
    for (const f of elements.fields) {
      if (state.fieldResults[f.id] === false) {
        state.fields[f.id] = "";
        delete state.fieldResults[f.id];
      }
    }
    saveLabSession();
    renderLab(true);
  };
  const solBtn = document.getElementById("showSolution");
  if (solBtn) solBtn.onclick = () => {
    state.solutionShown = !state.solutionShown;
    saveLabSession();
    renderLab(true);
  };
  $app.querySelectorAll("[data-command]").forEach((input) => {
    input.oninput = () => { state.commands[input.dataset.command] = input.value; };
    input.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const btn = $app.querySelector(`[data-check-command="${input.dataset.command}"]`);
        if (btn) btn.click();
      }
    };
  });
  $app.querySelectorAll("[data-check-command]").forEach((btn) => {
    btn.onclick = () => {
      const spec = elements.commands.find((c) => c.id === btn.dataset.checkCommand);
      const input = $app.querySelector(`[data-command="${spec.id}"]`);
      state.commands[spec.id] = input.value;
      state.commandResults[spec.id] = checkLabCommand(spec, input.value);
      saveLabSession();
      playTone(state.commandResults[spec.id]);
      renderLab(true);
      const again = $app.querySelector(`[data-command="${spec.id}"]`);
      if (again && !state.commandResults[spec.id]) again.focus();
    };
  });
  updateChrome();
  if (preserveScroll) window.scrollTo(0, scrollY); else window.scrollTo(0, 0);
}
function toggleLabTimer() {
  if (!labSession) return;
  if (labSession.running) {
    stopLabTimer();
    saveLabSession();
    renderLab(true);
    return;
  }
  labSession.running = true;
  labTimerId = setInterval(() => {
    if (!labSession) { stopLabTimer(); return; }
    labSession.secondsLeft = Math.max(0, labSession.secondsLeft - 1);
    const t = document.getElementById("labTimer");
    if (t) t.textContent = fmtTime(labSession.secondsLeft);
    if (labSession.secondsLeft % 10 === 0) saveLabSession();
    if (labSession.secondsLeft <= 0) {
      stopLabTimer();
      saveLabSession();
      toast("60 minutes up — keep going if you're practising, or finish and check your score.");
      renderLab(true);
    }
  }, 1000);
  renderLab(true);
}
function labSolutionText(lab, ans) {
  const lanLine = (label, lan, hosts) =>
    `${label} (${hosts} hosts): needs ${lan.size - 2} usable → /${lan.prefix} (${lan.mask})\n` +
    `  network ${lan.network} · first ${lan.first} · last ${lan.last} · broadcast ${lan.broadcast}`;
  const devLine = (dev) =>
    `${dev.name} ${dev.iface}: ${dev.ip} ${dev.mask}${dev.gateway !== "—" ? ` gw ${dev.gateway}` : ""}`;
  return [
    `Parent ${lab.parentNetwork} — LAN 1 first, LAN 2 next available.`,
    lanLine("LAN 1", ans.lan1, lab.lan1Hosts),
    lanLine("LAN 2", ans.lan2, lab.lan2Hosts),
    "",
    "Devices (router = first usable, switch = second usable LAN 1, PCs = last usable):",
    ...Object.values(ans.devices).map(devLine),
  ].join("\n");
}


/* ───────────────────────── roadmap: 0% → exam ready ─────────────────────────
   A guided path from knowing nothing to exam-ready. Chapter mastery is
   derived from question_stats; roadmap state (daily goal, tested-out
   chapters, checkpoint bests, subnet milestones, celebrated stages) and
   daily activity counts persist per profile (Supabase or localStorage). */
const CHAPTER_LEARN = {
  1: "How networks connect us: LANs, WANs, the internet, and trends like cloud, BYOD and security threats.",
  2: "IOS access, hostnames, passwords, banners, basic IP addressing and saving configurations.",
  3: "Protocol suites and standards, the OSI vs TCP/IP models, encapsulation and addressing.",
  4: "Copper, fibre and wireless media, cabling standards, and bandwidth vs throughput.",
  5: "Binary, decimal and hexadecimal conversions — the maths behind IP addressing.",
  6: "Frames, MAC addressing, the LLC/MAC sublayers and media access control.",
  7: "Ethernet frame fields, MAC address tables, switch forwarding methods and duplex.",
  8: "IP packets, IPv4/IPv6 headers, how routing works and the default gateway.",
  9: "ARP and IPv6 Neighbor Discovery — mapping IP addresses to MAC addresses.",
  10: "Configuring router interfaces with IPv4/IPv6, descriptions and verification commands.",
  11: "IPv4 subnetting, VLSM, public vs private addressing and planning address schemes.",
  12: "IPv6 address types, SLAAC, DHCPv6 and subnetting IPv6 networks.",
  13: "ICMP messages, ping and traceroute for testing connectivity.",
  14: "TCP vs UDP, port numbers, reliability, flow control and session management.",
  15: "DNS, DHCP, HTTP, FTP, email protocols and how application services work.",
  16: "Network threats and malware, plus device hardening: passwords, SSH and port security basics.",
  17: "Designing, addressing, securing and troubleshooting a small network end to end.",
};
const ROADMAP_STAGES = [
  { id: 0, title: "Start here", blurb: "Set your daily goal, see how the path works, and optionally take a diagnostic to test out of chapters you already know.", items: [] },
  { id: 1, title: "Foundations", blurb: "What networks are, how to configure Cisco devices, and the models everything else hangs on.",
    items: [1, 2, 3].map((ch) => ({ kind: "chapter", ch })) },
  { id: 2, title: "How data moves on a LAN", blurb: "Cables and signals up through frames, MAC addresses and Ethernet switching.",
    items: [4, 5, 6, 7].map((ch) => ({ kind: "chapter", ch })) },
  { id: 3, title: "Routing between networks", blurb: "IP packets, address resolution and your first router configuration.",
    items: [8, 9, 10].map((ch) => ({ kind: "chapter", ch })) },
  { id: 4, title: "IP addressing mastery", blurb: "IPv4 and IPv6 addressing until subnetting is automatic — then prove it in Lab 01.",
    items: [...[11, 12, 13].map((ch) => ({ kind: "chapter", ch })),
            { kind: "subnet", difficulty: "medium" },
            { kind: "subnet", difficulty: "hard" },
            { kind: "lab", labId: 1 }] },
  { id: 5, title: "Upper layers & services", blurb: "TCP/UDP and the application protocols, with two more practical labs.",
    items: [...[14, 15].map((ch) => ({ kind: "chapter", ch })),
            { kind: "lab", labId: 2 }, { kind: "lab", labId: 3 }] },
  { id: 6, title: "Security & building networks", blurb: "Harden devices, then design and build a complete small network.",
    items: [...[16, 17].map((ch) => ({ kind: "chapter", ch })),
            { kind: "lab", labId: 4 }, { kind: "lab", labId: 5 }] },
  { id: 7, title: "Exam ready", blurb: "Clear every mistake, mix it up, climb the mock ladder and pass the gate: two mocks at 85%+, at least one with 60+ questions.",
    items: [{ kind: "mistakes" }, { kind: "mixed" },
            { kind: "mock", count: 40 }, { kind: "mock", count: 60 },
            { kind: "mock", count: 100 }, { kind: "gate" }] },
];
function defaultRoadmap() {
  return {
    dailyGoal: 20, goalChosen: false,
    diagnosticDone: false, diagnosticScore: null,
    testedOut: [], checkpointBest: {},
    subnetMilestones: {}, celebratedStages: [],
    skippedAhead: [], mixedCount: 0, lessonsRead: [],
  };
}
function roadmapNodes() {
  const nodes = [];
  for (const stage of ROADMAP_STAGES) {
    if (stage.id === 0) continue;
    for (const item of stage.items) {
      nodes.push({ ...item, stageId: stage.id, stageTitle: stage.title });
    }
  }
  return nodes;
}
function nodeId(node) {
  if (node.kind === "chapter") return `ch${node.ch}`;
  if (node.kind === "subnet") return `subnet-${node.difficulty}`;
  if (node.kind === "lab") return `lab-${node.labId}`;
  if (node.kind === "mock") return `mock-${node.count}`;
  return node.kind; // mistakes | mixed | gate
}
function chapterMastery(ch) {
  const qs = QUESTIONS.filter((q) => chapterOf(q) === ch);
  let seenUnique = 0, attempts = 0, correct = 0;
  for (const q of qs) {
    const s = stats[qkey(q)];
    if (s) { seenUnique += 1; attempts += s.seen; correct += s.correct; }
  }
  const accuracy = attempts ? (correct / attempts) * 100 : null;
  const checkpointBest = roadmap.checkpointBest[ch] || 0;
  const testedOut = roadmap.testedOut.includes(ch);
  const complete = testedOut ||
    (qs.length > 0 && seenUnique === qs.length && accuracy >= 80 && checkpointBest >= 80);
  const progress = complete ? 1
    : 0.5 * (qs.length ? seenUnique / qs.length : 0)
      + 0.25 * Math.min((accuracy || 0) / 80, 1)
      + 0.25 * Math.min(checkpointBest / 80, 1);
  return { ch, total: qs.length, seenUnique, attempts, correct, accuracy,
           checkpointBest, testedOut, complete, progress };
}
function mockGate() {
  const pcts = exams.map((e) => ({ pct: (e.score / e.total) * 100, total: e.total }));
  const bestMock = pcts.length ? Math.max(...pcts.map((e) => e.pct)) : null;
  const qualifying = pcts.filter((e) => e.pct >= 85);
  const has60 = qualifying.some((e) => e.total >= 60);
  return { bestMock, qualifying: qualifying.length, has60,
           passed: qualifying.length >= 2 && has60 };
}
function nodeComplete(node) {
  if (node.kind === "chapter") return chapterMastery(node.ch).complete;
  if (node.kind === "subnet") return (roadmap.subnetMilestones[node.difficulty] || 0) >= 80;
  if (node.kind === "lab") return Boolean(labProgress[node.labId] && labProgress[node.labId].completed);
  if (node.kind === "mistakes") {
    return mistakesPool().length === 0 &&
      Object.values(stats).reduce((a, s) => a + s.seen, 0) > 0;
  }
  if (node.kind === "mixed") return (roadmap.mixedCount || 0) >= 40;
  if (node.kind === "mock") return exams.some((e) => e.total >= node.count);
  if (node.kind === "gate") return mockGate().passed;
  return false;
}
function nodeProgress(node) {
  if (nodeComplete(node)) return 1;
  if (node.kind === "chapter") return chapterMastery(node.ch).progress;
  if (node.kind === "subnet") return Math.min((roadmap.subnetMilestones[node.difficulty] || 0) / 80, 1);
  if (node.kind === "lab") {
    const p = labProgress[node.labId];
    return p ? Math.min((p.bestScore || 0) / 100, 1) : 0;
  }
  if (node.kind === "mistakes") {
    return Object.values(stats).reduce((a, s) => a + s.seen, 0) > 0 ? 0.4 : 0;
  }
  if (node.kind === "mixed") return Math.min((roadmap.mixedCount || 0) / 40, 1);
  if (node.kind === "mock") return exams.length ? 0.3 : 0;
  if (node.kind === "gate") {
    const g = mockGate();
    return Math.min(g.qualifying, 2) / 2 * 0.8 + (g.has60 ? 0.2 : 0);
  }
  return 0;
}
function nodeLabel(node) {
  if (node.kind === "chapter") return `Chapter ${node.ch} · ${CHAPTERS[node.ch]}`;
  if (node.kind === "subnet") return `Subnetting drill · ${node.difficulty}`;
  if (node.kind === "lab") {
    const lab = LABS.find((l) => l.id === node.labId);
    return lab ? `${lab.title} · ${lab.org}` : `Practical Lab ${node.labId}`;
  }
  if (node.kind === "mistakes") return "My mistakes";
  if (node.kind === "mixed") return "Mixed practice · 40 questions";
  if (node.kind === "mock") return `Mock exam · ${node.count} questions`;
  if (node.kind === "gate") return "Exam gate · two mocks at 85%+";
  return node.kind;
}
function nodeSub(node) {
  if (node.kind === "chapter") {
    const m = chapterMastery(node.ch);
    if (m.testedOut) return "Tested out in the diagnostic ✓";
    if (m.complete) return `Mastered · ${Math.round(m.accuracy)}% accuracy · checkpoint ${m.checkpointBest}%`;
    if (!m.seenUnique) return `${m.total} questions · start with the lesson`;
    return `${m.seenUnique}/${m.total} seen · ${m.accuracy === null ? "—" : Math.round(m.accuracy) + "%"} accuracy · checkpoint best ${m.checkpointBest || "—"}%`;
  }
  if (node.kind === "subnet") {
    const best = roadmap.subnetMilestones[node.difficulty] || 0;
    return best >= 80 ? `Milestone hit · best ${best}%`
      : `Score 80%+ on a 10-question ${node.difficulty} drill${best ? ` · best so far ${best}%` : ""}`;
  }
  if (node.kind === "lab") {
    const p = labProgress[node.labId];
    return p && p.completed ? `Completed · best ${Math.round(p.bestScore)}/100`
      : p ? `In progress · best ${Math.round(p.bestScore || 0)}/100`
      : "Packet Tracer practical · 100 marks · 60 min";
  }
  if (node.kind === "mistakes") {
    const n = mistakesPool().length;
    return n ? `${n} mistake${n === 1 ? "" : "s"} still to clear` : "Mistakes list is empty ✓";
  }
  if (node.kind === "mixed") return `${Math.min(roadmap.mixedCount || 0, 40)}/40 mixed questions answered`;
  if (node.kind === "mock") {
    const done = exams.filter((e) => e.total >= node.count);
    return done.length
      ? `Best ${Math.max(...done.map((e) => Math.round((e.score / e.total) * 100)))}% at this length`
      : `Timed at ${SECONDS_PER_QUESTION}s per question`;
  }
  if (node.kind === "gate") {
    const g = mockGate();
    return g.passed ? "Gate passed ✓"
      : `${g.qualifying}/2 mocks at 85%+${g.has60 ? " · 60+ done ✓" : " · one must be 60+ questions"}`;
  }
  return "";
}
function currentNodeIndex() {
  const nodes = roadmapNodes();
  const idx = nodes.findIndex((n) => !nodeComplete(n));
  return idx === -1 ? nodes.length : idx;
}
function nodeState(node, index) {
  if (nodeComplete(node)) {
    return node.kind === "chapter" && chapterMastery(node.ch).testedOut
      ? "tested-out" : "complete";
  }
  const current = currentNodeIndex();
  if (index === current) return "current";
  if (nodeProgress(node) > 0) return "in-progress";
  if (index > current && !roadmap.skippedAhead.includes(nodeId(node))) return "locked";
  return "available";
}
function readiness() {
  const chapters = Object.keys(CHAPTERS).map((ch) => chapterMastery(Number(ch)));
  const chaptersMastered = chapters.filter((c) => c.complete).length;
  const chapterPoints = chapters.reduce((a, c) => a + c.progress, 0) / 17 * 60;
  const labsDone = LABS.filter((l) => labProgress[l.id] && labProgress[l.id].completed).length;
  const labPoints = LABS.reduce((a, l) =>
    a + Math.min((labProgress[l.id] && labProgress[l.id].bestScore) || 0, 100) / 100, 0) / 5 * 15;
  const gate = mockGate();
  const gatePoints = gate.passed ? 25
    : 25 * (0.6 * Math.min((gate.bestMock || 0) / 85, 1)
            + 0.4 * Math.min(gate.qualifying, 2) / 2);
  const mistakes = mistakesPool().length;
  const pathComplete = roadmapNodes().every(nodeComplete);
  let pct = Math.round(chapterPoints + labPoints + gatePoints);
  if (!(pathComplete && gate.passed && mistakes === 0)) pct = Math.min(pct, 99);
  pct = Math.max(0, Math.min(100, pct));
  return { pct, chaptersMastered, labsDone, bestMock: gate.bestMock,
           mistakes, gate, pathComplete,
           points: { chapters: chapterPoints, labs: labPoints, gate: gatePoints } };
}
function readinessBreakdownText(r) {
  return `Chapters mastered ${r.chaptersMastered}/17 · Labs ${r.labsDone}/5 · ` +
    `Best mock ${r.bestMock === null ? "—" : Math.round(r.bestMock) + "%"} · ` +
    `${r.mistakes} mistake${r.mistakes === 1 ? "" : "s"} remaining`;
}
/* One recommended next action, deep-linking into the right mode. */
function nextUp() {
  const nodes = roadmapNodes();
  const node = nodes.find((n) => !nodeComplete(n));
  if (!node) {
    return { kind: "mock", count: 100, title: "You're exam ready 🎉",
             sub: "Whole path complete and the gate passed. Keep sharp with a full 100-question mock.",
             cta: "Start 100-question mock →" };
  }
  if (node.kind === "chapter") {
    const m = chapterMastery(node.ch);
    if (!m.seenUnique && !lessonsRead().includes(node.ch)) {
      return { kind: "lesson", chapter: node.ch,
               title: `Learn Chapter ${node.ch}: ${CHAPTERS[node.ch]}`,
               sub: `Start with the short lesson, then practise. ${CHAPTER_LEARN[node.ch]}`,
               cta: "Read the lesson →" };
    }
    if (!m.seenUnique) {
      return { kind: "flashcards", chapter: node.ch,
               title: `Learn Chapter ${node.ch}: ${CHAPTERS[node.ch]}`,
               sub: CHAPTER_LEARN[node.ch], cta: "Start flashcards →" };
    }
    if (m.seenUnique < m.total || (m.accuracy || 0) < 80) {
      return { kind: "practice", chapter: node.ch,
               title: `Practise Chapter ${node.ch}: ${CHAPTERS[node.ch]}`,
               sub: `${m.seenUnique}/${m.total} seen · ${m.accuracy === null ? "—" : Math.round(m.accuracy) + "%"} accuracy — master it at 80%+ with every question seen.`,
               cta: "Practise now →" };
    }
    return { kind: "checkpoint", chapter: node.ch,
             title: `Checkpoint quiz · Chapter ${node.ch}`,
             sub: `Score 80%+ to master ${CHAPTERS[node.ch]}. Best so far: ${m.checkpointBest || "—"}%.`,
             cta: "Take checkpoint →" };
  }
  if (node.kind === "subnet") {
    return { kind: "subnet", difficulty: node.difficulty,
             title: `Subnetting milestone · ${node.difficulty}`,
             sub: `Score 80%+ on a 10-question ${node.difficulty} drill.`,
             cta: "Start drill →" };
  }
  if (node.kind === "lab") {
    const lab = LABS.find((l) => l.id === node.labId);
    return { kind: "lab", labId: node.labId,
             title: lab ? `${lab.title}: ${lab.org}` : `Practical Lab ${node.labId}`,
             sub: "Guide mode teaches you step by step in Packet Tracer. Exam mode is like the real test.",
             cta: "Open lab guide →" };
  }
  if (node.kind === "mistakes") {
    return { kind: "mistakes", title: "Clear your mistakes",
             sub: `${mistakesPool().length} questions still wrong — drill them to zero.`,
             cta: "Drill mistakes →" };
  }
  if (node.kind === "mixed") {
    return { kind: "mixedPractice", title: "Mixed practice",
             sub: `${Math.min(roadmap.mixedCount || 0, 40)}/40 mixed questions — every chapter shuffled together, like the real thing.`,
             cta: "Start mixed practice →" };
  }
  if (node.kind === "mock") {
    return { kind: "mock", count: node.count,
             title: `Mock exam · ${node.count} questions`,
             sub: `Timed at ${SECONDS_PER_QUESTION}s per question. Pass mark ${PASS_MARK}%, gate standard 85%.`,
             cta: `Start ${node.count}-question mock →` };
  }
  // gate
  const g = mockGate();
  const count = g.has60 ? 40 : 60;
  return { kind: "mock", count, title: "Pass the mock gate",
           sub: `Two mocks at 85%+, at least one with 60+ questions. You're at ${g.qualifying}/2${g.has60 ? " with the 60+ done" : ""}.`,
           cta: `Start ${count}-question mock →` };
}
function runNextUp(action) {
  const home = { label: "Home", fn: showHome };
  if (action.kind === "lesson") return showLesson(action.chapter);
  if (action.kind === "flashcards") return startChapterFlashcards(action.chapter, { returnTo: home });
  if (action.kind === "practice") return startChapterPractice(action.chapter, { returnTo: home });
  if (action.kind === "checkpoint") return startCheckpoint(action.chapter, { returnTo: home });
  if (action.kind === "subnet") return startSubnet(action.difficulty, 10,
    { milestone: action.difficulty, fromRoadmap: true, returnTo: home });
  if (action.kind === "lab") return showLabChoice(action.labId);
  if (action.kind === "mistakes") {
    if (!mistakesPool().length) { toast("No mistakes — nice work."); return; }
    return startPractice(shuffle(mistakesPool()), "My mistakes", { fromRoadmap: true, returnTo: home });
  }
  if (action.kind === "mixedPractice") {
    return startPractice(shuffle(QUESTIONS.slice()).slice(0, 40), "Mixed practice",
      { mixed: true, fromRoadmap: true, returnTo: home });
  }
  if (action.kind === "mock") {
    const pool = shuffle(QUESTIONS.filter((q) => q.type !== "reveal")).slice(0, action.count);
    return startExam(pool, { fromRoadmap: true, returnTo: home });
  }
}
function chapterReturn(ch) {
  return { label: `Chapter ${ch}`, fn: () => showChapter(ch) };
}
function startChapterFlashcards(ch, meta = {}) {
  const pool = shuffle(QUESTIONS.filter((q) => chapterOf(q) === ch));
  startFlashcards(pool, `Chapter ${ch} flashcards`,
    { fromRoadmap: true, returnTo: meta.returnTo || chapterReturn(ch) });
}
function startChapterPractice(ch, meta = {}) {
  const pool = shuffle(QUESTIONS.filter((q) => chapterOf(q) === ch));
  startPractice(pool, `Chapter ${ch} practice`,
    { fromRoadmap: true, tab: "learn", returnTo: meta.returnTo || chapterReturn(ch) });
}
function startCheckpoint(ch, meta = {}) {
  const pool = shuffle(QUESTIONS.filter((q) => chapterOf(q) === ch)).slice(0, 10);
  startPractice(pool, `Chapter ${ch} checkpoint quiz`,
    { checkpointChapter: ch, fromRoadmap: true, tab: "learn",
      returnTo: meta.returnTo || chapterReturn(ch) });
}
function startDiagnostic() {
  const examPool = QUESTIONS.filter((q) => q.type !== "reveal");
  const byCh = {};
  for (const q of examPool) (byCh[chapterOf(q)] = byCh[chapterOf(q)] || []).push(q);
  const pool = [];
  for (const ch of Object.keys(CHAPTERS)) {
    const qs = shuffle(byCh[ch] || []);
    if (qs.length) pool.push(qs[0]);
    byCh[ch] = qs.slice(1);
  }
  // Top up to 20 from the biggest chapters.
  const biggest = Object.keys(CHAPTERS)
    .sort((a, b) => (byCh[b] || []).length - (byCh[a] || []).length);
  for (const ch of biggest) {
    if (pool.length >= 20) break;
    if (byCh[ch] && byCh[ch].length) pool.push(byCh[ch][0]);
  }
  startExam(shuffle(pool).slice(0, 20),
    { diagnostic: true, fromRoadmap: true, returnTo: { label: "Learn", fn: showLearn } });
}

/* ───────────────────── daily goal + activity ───────────────────── */
function todayKey(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function todayCount() { return dailyActivity[todayKey()] || 0; }
function goalStreak() {
  let days = 0;
  const d = new Date();
  if (todayCount() < roadmap.dailyGoal) d.setDate(d.getDate() - 1);
  while ((dailyActivity[todayKey(d)] || 0) >= roadmap.dailyGoal) {
    days += 1;
    d.setDate(d.getDate() - 1);
  }
  return days;
}
let dailyPersistTimer = null;
function bumpDaily(n = 1) {
  const k = todayKey();
  dailyActivity[k] = (dailyActivity[k] || 0) + n;
  saveLocal();
  if (dailyPersistTimer) clearTimeout(dailyPersistTimer);
  dailyPersistTimer = setTimeout(persistDaily, 800);
}
async function persistDaily() {
  if (!SUPABASE_ON || !authSession) return;
  try {
    await sbFetch("daily_activity?on_conflict=user_id,day", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify([{ user_id: authSession.user.id, profile, day: todayKey(), count: todayCount() }]),
    });
  } catch (e) {
    console.warn("daily_activity unavailable (re-run supabase/schema.sql):", e);
  }
}
let roadmapSyncWarned = false;
async function persistRoadmap() {
  saveLocal();
  if (!SUPABASE_ON || !authSession) return;
  try {
    await sbFetch("roadmap_state?on_conflict=user_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify([{ user_id: authSession.user.id, profile, state: roadmap, updated_at: new Date().toISOString() }]),
    });
  } catch (e) {
    console.warn("roadmap_state unavailable (re-run supabase/schema.sql):", e);
    if (!roadmapSyncWarned) {
      roadmapSyncWarned = true;
      toast("Saving problem in Supabase — re-run supabase/schema.sql. Your progress is saved on this device for now.");
    }
  }
}
function dailyGoalHtml(idPrefix) {
  const done = todayCount();
  const goal = roadmap.dailyGoal;
  const pct = Math.min(100, Math.round((done / goal) * 100));
  const gs = goalStreak();
  return `<div class="daily-goal">
    <div class="daily-head">
      <strong>🎯 Daily goal · ${done}/${goal} questions today</strong>
      <span class="muted small">${done >= goal ? "Goal smashed ✓" : `${goal - done} to go`}${gs ? ` · ${gs}-day goal streak 🔥` : ""}</span>
    </div>
    <div class="bar daily-bar"><div class="${done >= goal ? "high" : ""}" data-width="${pct}" style="width:0%"></div></div>
    <div class="choice-row" id="${idPrefix}GoalPills">
      ${[10, 20, 30, 50].map((n) =>
        `<button class="pill ${n === goal ? "selected" : ""}" data-goal="${n}">${n}/day</button>`).join("")}
    </div>
  </div>`;
}
function wireDailyGoal(idPrefix, rerender) {
  const row = document.getElementById(`${idPrefix}GoalPills`);
  if (!row) return;
  row.querySelectorAll("[data-goal]").forEach((btn) => {
    btn.onclick = () => {
      roadmap.dailyGoal = parseInt(btn.dataset.goal, 10);
      roadmap.goalChosen = true;
      persistRoadmap();
      toast(`Daily goal set to ${roadmap.dailyGoal} questions.`);
      if (rerender) rerender();
    };
  });
}
/* ───────────────────── stage celebration ───────────────────── */
let celebrating = false;
function stageComplete(stage) {
  return stage.items.length > 0 && stage.items.every((item) =>
    nodeComplete({ ...item, stageId: stage.id }));
}
function checkStageCelebrations() {
  if (celebrating || !profile || !QUESTIONS.length) return;
  const newly = ROADMAP_STAGES.filter((s) => s.id >= 1 &&
    stageComplete(s) && !roadmap.celebratedStages.includes(s.id));
  if (!newly.length) return;
  celebrating = true;
  for (const s of newly) roadmap.celebratedStages.push(s.id);
  const bonus = newly.length * 100;
  streak.xp += bonus;
  saveStreak();
  persistRoadmap();
  updateChrome();
  confettiLite();
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop"><div class="modal celebration" role="dialog">
      <div class="celebration-ico" aria-hidden="true">🏆</div>
      <h2>${newly.map((s) => `Stage ${s.id} complete: ${esc(s.title)}`).join("<br>")}</h2>
      <p class="muted">+${bonus} XP bonus. Exam readiness is now <strong>${readiness().pct}%</strong>.</p>
      <div class="btn-row">
        <button class="btn secondary" id="celebrateClose">Keep going</button>
        <button class="btn" id="celebrateRoadmap">See your path in Learn</button>
      </div>
    </div></div>`;
  document.getElementById("celebrateClose").onclick = () => { root.innerHTML = ""; celebrating = false; };
  document.getElementById("celebrateRoadmap").onclick = () => {
    root.innerHTML = ""; celebrating = false; showLearn();
  };
}
function confettiLite() {
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const root = document.createElement("div");
  root.className = "confetti-root";
  root.setAttribute("aria-hidden", "true");
  const colours = ["#0b5cad", "#16a34a", "#f59e0b", "#db2777", "#7c3aed", "#0891b2"];
  for (let i = 0; i < 48; i++) {
    const piece = document.createElement("span");
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = colours[i % colours.length];
    piece.style.animationDelay = `${Math.random() * 0.5}s`;
    piece.style.transform = `rotate(${Math.random() * 360}deg)`;
    root.appendChild(piece);
  }
  document.body.appendChild(root);
  setTimeout(() => root.remove(), 2800);
}

/* ───────────────────── roadmap screen + node sheet ───────────────────── */
function nodeIcon(node, state) {
  if (state === "complete") return "✓";
  if (state === "tested-out") return "⚡";
  if (state === "locked") return "🔒";
  if (node.kind === "chapter") return String(node.ch);
  if (node.kind === "subnet") return "🧮";
  if (node.kind === "lab") return "🖧";
  if (node.kind === "mistakes") return "🎯";
  if (node.kind === "mixed") return "🔀";
  if (node.kind === "mock") return "⏱️";
  if (node.kind === "gate") return "🏁";
  return "•";
}
/* Learn tab: tools at the top, then your path from Chapter 1 to exam-ready. */
function showLearn() {
  stopAllTimers();
  session = null;
  setActiveTab("learn");
  updateChrome();
  const nodes = roadmapNodes();
  const currentIdx = currentNodeIndex();
  let nodeCursor = -1;

  const stageHtml = ROADMAP_STAGES.map((stage) => {
    if (stage.id === 0) {
      return `<section class="rm-stage" id="rm-stage-0">
        <div class="rm-stage-head">
          <span class="rm-stage-num">0</span>
          <div><h2>Start here</h2>
          <p class="muted small">Follow the path in order. For each chapter: read the lesson,
          flip the flashcards, practise the questions, then pass the checkpoint quiz.
          A locked step can be skipped — tap it and confirm — but the path order is fastest.</p></div>
        </div>
        <div class="card">
          ${roadmap.diagnosticDone
            ? `<p class="muted small" style="margin:0">⚡ Diagnostic test done${roadmap.diagnosticScore !== null ? ` · scored ${roadmap.diagnosticScore}%` : ""}${roadmap.testedOut.length ? ` · tested out of Chapter${roadmap.testedOut.length === 1 ? "" : "s"} ${roadmap.testedOut.join(", ")}` : " · no chapters tested out"}. <button class="link-btn" id="retakeDiagnostic">Retake</button></p>`
            : `<p class="muted small">Know some of this already? Take the 20-question diagnostic test.
               Chapters you know well are marked done for you.</p>
               <button class="btn secondary block" id="startDiagnostic">⚡ Diagnostic test (20 questions)</button>`}
        </div>
      </section>`;
    }
    const stageNodes = stage.items.map((item) => ({ ...item, stageId: stage.id, stageTitle: stage.title }));
    const doneCount = stageNodes.filter(nodeComplete).length;
    const complete = doneCount === stageNodes.length;
    const nodesHtml = stageNodes.map((node) => {
      nodeCursor += 1;
      const idx = nodeCursor;
      const state = nodeState(node, idx);
      const progress = Math.round(nodeProgress(node) * 100);
      const isCurrent = idx === currentIdx;
      return `<button class="rm-node ${state}${isCurrent ? " current" : ""}"
          data-node="${nodeId(node)}" ${isCurrent ? 'id="rm-current"' : ""}
          aria-label="${esc(nodeLabel(node))} — ${state}">
        <span class="rm-node-rail"><span class="rm-node-dot"
          style="--p:${progress}"><span>${nodeIcon(node, state)}</span></span></span>
        <span class="rm-node-body">
          <span class="rm-node-title">${esc(nodeLabel(node))}
            ${isCurrent ? `<span class="rm-here">📍 You are here</span>` : ""}
            ${state === "tested-out" ? `<span class="rm-chip">Tested out</span>` : ""}
            ${state === "complete" ? `<span class="rm-chip done">Done</span>` : ""}
            ${state === "locked" ? `<span class="rm-chip">Locked · tap to skip ahead</span>` : ""}
          </span>
          <span class="rm-node-sub">${esc(nodeSub(node))}</span>
          ${state === "in-progress" || isCurrent
            ? `<span class="bar rm-node-bar"><span data-width="${progress}" style="width:0%"></span></span>` : ""}
        </span>
        <span class="rm-node-chev" aria-hidden="true">›</span>
      </button>`;
    }).join("");
    return `<section class="rm-stage${complete ? " complete" : ""}" id="rm-stage-${stage.id}">
      <div class="rm-stage-head">
        <span class="rm-stage-num">${complete ? "✓" : stage.id}</span>
        <div>
          <h2>Stage ${stage.id} · ${esc(stage.title)}</h2>
          <p class="muted small">${esc(stage.blurb)}</p>
        </div>
        <span class="rm-stage-count">${doneCount}/${stageNodes.length}</span>
      </div>
      <div class="rm-path">${nodesHtml}</div>
    </section>`;
  }).join("");

  $app.innerHTML = `
    <h1>Learn</h1>
    <p class="muted">Your path from Chapter 1 to exam-ready. Follow the steps in order.</p>
    <h2 class="section-title">Tools</h2>
    <div class="tools-row">
      <button class="tool-card" id="goGlossary">
        <span class="mode-ico" aria-hidden="true">🔑</span>
        <span class="mode-title">Key words</span>
        <span class="mode-sub">Networking terms, explained clearly.</span>
      </button>
      <button class="tool-card" id="goCommands">
        <span class="mode-ico" aria-hidden="true">⌨️</span>
        <span class="mode-title">Commands</span>
        <span class="mode-sub">All lab commands. What each one does.</span>
      </button>
      <button class="tool-card" id="goSubnetTutor">
        <span class="mode-ico" aria-hidden="true">🧮</span>
        <span class="mode-title">Subnetting tutor</span>
        <span class="mode-sub">Learn subnetting step by step, then drill it.</span>
      </button>
    </div>
    <h2 class="section-title">Your path</h2>
    ${stageHtml}`;
  document.getElementById("goGlossary").onclick = showGlossary;
  document.getElementById("goCommands").onclick = showCommands;
  document.getElementById("goSubnetTutor").onclick = showSubnetTutor;
  const diag = document.getElementById("startDiagnostic");
  if (diag) diag.onclick = startDiagnostic;
  const retake = document.getElementById("retakeDiagnostic");
  if (retake) retake.onclick = startDiagnostic;
  $app.querySelectorAll("[data-node]").forEach((btn) => {
    btn.onclick = () => {
      const node = nodes.find((n) => nodeId(n) === btn.dataset.node);
      if (node) openNode(node);
    };
  });
  animateBars($app);
  checkStageCelebrations();
  window.scrollTo(0, 0);
}
/* Chapters open their chapter page; other steps open a small sheet.
   Locked steps ask first (skip ahead), exactly as before. */
function openNode(node) {
  const nodes = roadmapNodes();
  const idx = nodes.findIndex((n) => nodeId(n) === nodeId(node));
  if (node.kind === "chapter" && nodeState(node, idx) !== "locked") {
    showChapter(node.ch);
    return;
  }
  showNodeSheet(node);
}
/* One page per chapter: Lesson → Flashcards → Practice → Checkpoint quiz. */
function showChapter(ch) {
  stopAllTimers();
  session = null;
  setActiveTab("learn");
  updateChrome();
  const m = chapterMastery(ch);
  const lesson = lessonFor(ch);
  const lessonDone = lessonsRead().includes(ch);
  const flashDone = m.total > 0 && m.seenUnique === m.total;
  const practiceDone = flashDone && (m.accuracy || 0) >= 80;
  const checkpointDone = m.checkpointBest >= 80;
  const section = (n, id, icon, title, sub, done) => `
    <button class="big-choice" id="${id}">
      <span class="today-num">${done ? "✓" : n}</span>
      <span class="big-choice-main">
        <span class="mode-title">${icon} ${title} ${done ? `<span class="count-badge done-badge">Done</span>` : ""}</span>
        <span class="mode-sub">${sub}</span>
      </span>
      <span class="lesson-go">→</span>
    </button>`;
  $app.innerHTML = `
    <button class="btn secondary" id="chapterBack" style="margin-bottom:.9rem">← Learn</button>
    <h1>Chapter ${ch} · ${esc(CHAPTERS[ch] || "")}</h1>
    <p class="muted">${esc(CHAPTER_LEARN[ch] || "")}</p>
    ${m.testedOut ? `<p class="tag good">⚡ You tested out of this chapter in the diagnostic test. It counts as done.</p>`
      : m.complete ? `<p class="tag good">✓ Chapter mastered. Good work!</p>`
      : `<p class="muted small">Do the 4 steps in order. The chapter is done when you have seen every
         question, your accuracy is 80% or more, and your checkpoint quiz is 80% or more.</p>`}
    <div class="choice-list">
      ${section(1, "chLesson", "📖", "Lesson",
        lesson ? `Read this first. It takes about ${lesson.minutes || 4} minutes.` : "Lesson did not load.",
        lessonDone)}
      ${section(2, "chFlashcards", "🃏", "Flashcards",
        `Flip each card. Say the answer, then check. ${m.seenUnique}/${m.total} questions seen.`,
        flashDone)}
      ${section(3, "chPractice", "📚", "Practice questions",
        `${m.total} questions, with an explanation after each one.${m.accuracy === null ? "" : ` Accuracy now: ${Math.round(m.accuracy)}%.`}`,
        practiceDone)}
      ${section(4, "chCheckpoint", "🏁", "Checkpoint quiz",
        `${Math.min(10, m.total)} questions. Get 80% or more to finish the chapter.${m.checkpointBest ? ` Best so far: ${m.checkpointBest}%.` : ""}`,
        checkpointDone)}
    </div>`;
  document.getElementById("chapterBack").onclick = showLearn;
  document.getElementById("chLesson").onclick = () => showLesson(ch);
  document.getElementById("chFlashcards").onclick = () => startChapterFlashcards(ch);
  document.getElementById("chPractice").onclick = () => startChapterPractice(ch);
  document.getElementById("chCheckpoint").onclick = () => startCheckpoint(ch);
  window.scrollTo(0, 0);
}
function criteriaHtml(rows) {
  return `<ul class="criteria">${rows.map(([ok, text]) =>
    `<li class="${ok ? "ok" : ""}"><span>${ok ? "✓" : "○"}</span>${esc(text)}</li>`).join("")}</ul>`;
}
function showNodeSheet(node) {
  const nodes = roadmapNodes();
  const idx = nodes.findIndex((n) => nodeId(n) === nodeId(node));
  const state = nodeState(node, idx);
  const locked = state === "locked";
  let learn = "", criteria = [], numbers = "", actions = "";

  if (node.kind === "chapter") {
    const m = chapterMastery(node.ch);
    learn = CHAPTER_LEARN[node.ch];
    criteria = [
      [m.testedOut, "Tested out in the diagnostic"],
      [m.seenUnique === m.total, `See every question (${m.seenUnique}/${m.total})`],
      [(m.accuracy || 0) >= 80, `Reach 80% chapter accuracy (now ${m.accuracy === null ? "—" : Math.round(m.accuracy) + "%"})`],
      [m.checkpointBest >= 80, `Pass the checkpoint quiz at 80%+ (best ${m.checkpointBest || "—"}%)`],
    ];
    numbers = `${m.attempts} attempts · ${m.correct} correct`;
    actions = `<button class="btn" data-act="chapter">Open Chapter ${node.ch} →</button>`;
  } else if (node.kind === "subnet") {
    const best = roadmap.subnetMilestones[node.difficulty] || 0;
    learn = node.difficulty === "medium"
      ? "Subnetting across /16–/30: network and broadcast addresses, usable ranges, host counts and masks, without a calculator."
      : "Hard-mode subnetting across /8–/30, including classful-sized networks — exam-speed IPv4 maths.";
    criteria = [[best >= 80, `Score 80%+ on a 10-question ${node.difficulty} drill (best ${best || "—"}%)`]];
    actions = `<button class="btn secondary" data-act="tutor">📖 Subnetting tutor first</button>
      <button class="btn" data-act="subnet">🧮 Start ${node.difficulty} drill</button>`;
  } else if (node.kind === "lab") {
    const lab = LABS.find((l) => l.id === node.labId);
    const p = labProgress[node.labId];
    learn = lab
      ? `Build ${lab.org}'s two-LAN network in Packet Tracer: addressing design from ${lab.parentNetwork}, basic configuration, SSH security and connectivity testing.`
      : "Packet Tracer practical.";
    criteria = [
      [Boolean(p && p.bestScore > 0), `Start the lab${p ? ` (best ${Math.round(p.bestScore || 0)}/100)` : ""}`],
      [Boolean(p && p.completed), "Complete every part for 100/100"],
    ];
    actions = `<button class="btn" data-act="labGuide">📖 Guide mode — step by step, with help</button>
      <button class="btn secondary" data-act="lab">⏱️ Exam mode — timed, no help</button>`;
  } else if (node.kind === "mistakes") {
    const n = mistakesPool().length;
    learn = "Every question you've answered wrong, drilled until you get it right. Zero mistakes is part of the 100% readiness rule.";
    criteria = [[n === 0, `Mistakes list empty (now ${n})`]];
    actions = `<button class="btn" data-act="mistakes" ${n ? "" : "disabled"}>🎯 Practise my mistakes</button>`;
  } else if (node.kind === "mixed") {
    learn = "All chapters shuffled together, like the real exam — no chapter safety net.";
    criteria = [[(roadmap.mixedCount || 0) >= 40,
      `Answer 40 mixed-practice questions (${Math.min(roadmap.mixedCount || 0, 40)}/40)`]];
    actions = `<button class="btn" data-act="mixed">🔀 Start mixed practice</button>`;
  } else if (node.kind === "mock") {
    const done = exams.filter((e) => e.total >= node.count);
    learn = `A full timed mock at exam pace (${SECONDS_PER_QUESTION}s per question). Pass mark ${PASS_MARK}%; the gate standard is 85%.`;
    criteria = [[done.length > 0,
      `Complete a ${node.count}+ question mock${done.length ? ` (best ${Math.max(...done.map((e) => Math.round((e.score / e.total) * 100)))}%)` : ""}`]];
    actions = `<button class="btn" data-act="mock">⏱️ Start ${node.count}-question mock</button>`;
  } else if (node.kind === "gate") {
    const g = mockGate();
    learn = "The final quality bar before the real exam: consistency at 85%+, proven over a long paper too.";
    criteria = [
      [g.qualifying >= 2, `Two mocks at 85%+ (${g.qualifying}/2)`],
      [g.has60, "At least one of them 60+ questions"],
    ];
    actions = `<button class="btn" data-act="gate">⏱️ Start ${g.has60 ? 40 : 60}-question mock</button>`;
  }

  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop sheet-backdrop">
      <div class="modal sheet" role="dialog" aria-label="${esc(nodeLabel(node))}">
        <div class="sheet-grab" aria-hidden="true"></div>
        <p class="muted small" style="margin:0">Stage ${node.stageId} · ${esc(node.stageTitle)}${state === "tested-out" ? " · ⚡ tested out" : state === "complete" ? " · ✓ complete" : ""}</p>
        <h2>${esc(nodeLabel(node))}</h2>
        <p>${esc(learn)}</p>
        <h3>To finish this step</h3>
        ${criteriaHtml(criteria)}
        ${numbers ? `<p class="muted small">${esc(numbers)}</p>` : ""}
        ${locked ? `<div class="feedback">
            <div class="verdict">🔒 Locked for now</div>
            <p class="muted small" style="margin:0">The path order is the fastest route, but you can skip ahead if you already know this.</p>
          </div>
          <div class="btn-row">
            <button class="btn secondary" id="sheetClose">Stay on path</button>
            <button class="btn" id="sheetSkip">Skip ahead anyway</button>
          </div>`
        : `<div class="sheet-actions">${actions}</div>
           <button class="btn secondary block" id="sheetClose" style="margin-top:.6rem">Close</button>`}
      </div>
    </div>`;
  const close = () => { root.innerHTML = ""; };
  root.querySelector(".sheet-backdrop").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) close();
  });
  document.getElementById("sheetClose").onclick = close;
  const skip = document.getElementById("sheetSkip");
  if (skip) {
    skip.onclick = () => {
      if (!confirm(`Skip ahead to "${nodeLabel(node)}"? You can come back to the earlier steps any time.`)) return;
      if (!roadmap.skippedAhead.includes(nodeId(node))) roadmap.skippedAhead.push(nodeId(node));
      persistRoadmap();
      close();
      openNode(node);
    };
    return;
  }
  root.querySelectorAll("[data-act]").forEach((btn) => {
    btn.onclick = () => {
      close();
      const act = btn.dataset.act;
      const learn = { label: "Learn", fn: showLearn };
      if (act === "chapter") showChapter(node.ch);
      else if (act === "tutor") showSubnetTutor();
      else if (act === "labGuide") openLab(node.labId, "guide");
      else if (act === "subnet") startSubnet(node.difficulty, 10,
        { milestone: node.difficulty, fromRoadmap: true, returnTo: learn });
      else if (act === "lab") openLab(node.labId, "exam");
      else if (act === "mistakes") startPractice(shuffle(mistakesPool()), "My mistakes",
        { fromRoadmap: true, tab: "learn", returnTo: learn });
      else if (act === "mixed") startPractice(shuffle(QUESTIONS.slice()).slice(0, 40),
        "Mixed practice", { mixed: true, fromRoadmap: true, tab: "learn", returnTo: learn });
      else if (act === "mock") startExam(
        shuffle(QUESTIONS.filter((q) => q.type !== "reveal")).slice(0, node.count),
        { fromRoadmap: true, returnTo: learn });
      else if (act === "gate") startExam(
        shuffle(QUESTIONS.filter((q) => q.type !== "reveal")).slice(0, mockGate().has60 ? 40 : 60),
        { fromRoadmap: true, returnTo: learn });
    };
  });
}
function showDiagnosticResults(s, record, newTestedOut) {
  const pct = Math.round((record.score / record.total) * 100);
  const actions = [
    { label: "See your path in Learn →", primary: true, fn: showLearn },
    { label: "🏠 Home", fn: showHome },
  ];
  $app.innerHTML = `
    <div class="card score-hero">
      <div class="score">${record.score}/${record.total}</div>
      <p class="${pct >= PASS_MARK ? "pass" : "fail"}">Diagnostic · ${pct}%</p>
      <p class="muted">${newTestedOut.length
        ? `⚡ You tested out of Chapter${newTestedOut.length === 1 ? "" : "s"} ${newTestedOut.join(", ")} — marked done on your path in Learn.`
        : pct < 60
          ? "No chapters tested out — that's fine. Your path in Learn starts from the beginning and builds up."
          : "No chapters tested out this time — every chapter on the path will still be quick wins where you scored well."}</p>
      <p class="muted">Exam readiness is now <strong>${readiness().pct}%</strong>.</p>
    </div>
    ${summaryActionsHtml("diagTop", actions)}
    <div class="card"><h2>Review</h2>${s.items.map((p) => reviewItemHtml(p)).join("")}</div>
    ${summaryActionsHtml("diagBottom", actions)}`;
  showSummaryTab("learn");
  wireSummaryActions("diagTop", actions);
  wireSummaryActions("diagBottom", actions);
  animateBars($app);
  checkStageCelebrations();
  window.scrollTo(0, 0);
}



/* ───────────────────────── learning layer ─────────────────────────
   Lessons, question hints / "explain simply", lab guide mode, IOS
   command cheat sheet and the subnetting tutor. Content lives in
   data/lessons.json, data/hints.json, data/lab-guides.json,
   data/commands.json and data/subnetting.json — all optional: every
   screen degrades gracefully if a file is missing. */
let LESSONS = [];
let HINTS = {};
let LAB_GUIDES = {};
let COMMANDS = [];
let SUBNET_TUTOR = null;
let GLOSSARY = [];

async function loadLearningData() {
  const grab = async (path) => {
    try {
      const res = await fetch(path);
      return res.ok ? await res.json() : null;
    } catch (e) { console.warn(`${path} failed to load`, e); return null; }
  };
  const [lessons, hints, guides, commands, tutor, glossary] = await Promise.all([
    grab("data/lessons.json"), grab("data/hints.json"),
    grab("data/lab-guides.json"), grab("data/commands.json"),
    grab("data/subnetting.json"), grab("data/glossary.json"),
  ]);
  if (lessons && Array.isArray(lessons.lessons)) LESSONS = lessons.lessons;
  if (hints && hints.hints) HINTS = hints.hints;
  if (guides && Array.isArray(guides.labs)) {
    LAB_GUIDES = {};
    for (const g of guides.labs) LAB_GUIDES[g.labId] = g;
  }
  if (commands && Array.isArray(commands.commands)) COMMANDS = commands.commands;
  if (tutor) SUBNET_TUTOR = tutor;
  if (glossary && Array.isArray(glossary.terms)) GLOSSARY = glossary.terms;
}

/* Plain-text mini-markup: **bold**, `code`, blank line = new paragraph. */
function richText(s) {
  const inline = (line) => esc(line)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, '<code class="mono">$1</code>');
  return String(s ?? "").split(/\n\n+/).map((block) => {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return "";
    if (lines.every((l) => l.startsWith("- "))) {
      return `<ul class="simple-list">${lines.map((l) =>
        `<li>${inline(l.slice(2))}</li>`).join("")}</ul>`;
    }
    if (lines.every((l) => /^\d+[.)]\s/.test(l))) {
      return `<ol class="simple-list">${lines.map((l) =>
        `<li>${inline(l.replace(/^\d+[.)]\s/, ""))}</li>`).join("")}</ol>`;
    }
    return `<p>${lines.map(inline).join("<br>")}</p>`;
  }).join("");
}
function richInline(s) {
  return esc(s)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, '<code class="mono">$1</code>');
}
function dataTableHtml(table) {
  if (!table || !table.headers || !table.rows) return "";
  return `<div class="table-scroll"><table class="learn-table">
    <thead><tr>${table.headers.map((h) => `<th>${richInline(h)}</th>`).join("")}</tr></thead>
    <tbody>${table.rows.map((row) =>
      `<tr>${row.map((c) => `<td>${richInline(c)}</td>`).join("")}</tr>`).join("")}</tbody>
  </table></div>`;
}
const lessonFor = (ch) => LESSONS.find((l) => l.chapter === ch) || null;
const hintFor = (q) => HINTS[qkey(q)] || null;
function lessonsRead() {
  if (!Array.isArray(roadmap.lessonsRead)) roadmap.lessonsRead = [];
  return roadmap.lessonsRead;
}

/* "Explain simply" block shown after answering / in reviews / flashcards. */
function explainSimplyHtml(q, withLessonBtn = false) {
  const h = hintFor(q);
  if (!h) return "";
  const ch = chapterOf(q);
  return `<details class="explain-simply" open>
    <summary>💡 Explain simply</summary>
    <div class="explain-body">
      ${richText(h.simple)}
      ${h.trap ? `<p class="trap"><strong>Careful:</strong> ${richInline(h.trap)}</p>` : ""}
      ${withLessonBtn && lessonFor(ch)
        ? `<button class="btn secondary" data-lesson-modal="${ch}">📖 Read the Chapter ${ch} lesson</button>` : ""}
    </div>
  </details>`;
}
function wireLessonModalButtons(scope = document) {
  scope.querySelectorAll("[data-lesson-modal]").forEach((btn) => {
    btn.onclick = () => showLessonModal(parseInt(btn.dataset.lessonModal, 10));
  });
}

function lessonBodyHtml(lesson) {
  return `
    ${richText(lesson.intro)}
    ${lesson.cards.map((card, i) => `
      <section class="lesson-card">
        <div class="lesson-step">Part ${i + 1} / ${lesson.cards.length}</div>
        <h3>${esc(card.heading)}</h3>
        ${richText(card.body)}
        ${dataTableHtml(card.table)}
        ${card.example ? `<div class="example-box"><strong>Example:</strong>${richText(card.example)}</div>` : ""}
      </section>`).join("")}
    <section class="remember-box">
      <h3>📌 Remember</h3>
      <ul>${(lesson.remember || []).map((r) => `<li>${richInline(r)}</li>`).join("")}</ul>
    </section>`;
}

function showLesson(ch, backTo) {
  const lesson = lessonFor(ch);
  if (!lesson) { toast("That lesson did not load."); return; }
  stopAllTimers();
  session = null;
  setActiveTab("learn");
  updateChrome();
  const read = lessonsRead();
  const done = read.includes(ch);
  const linked = (lesson.questionKeys || [])
    .map((k) => QUESTIONS.find((q) => qkey(q) === k)).filter(Boolean);
  const next = lessonFor(ch + 1);
  $app.innerHTML = `
    <button class="btn secondary" id="lessonBack" style="margin-bottom:.9rem">← ${esc(backTo ? backTo.label : `Chapter ${ch}`)}</button>
    <div class="card">
      <p class="muted small" style="margin:0">Chapter ${ch} · ~${lesson.minutes || 4} minutes${done ? " · ✓ done" : ""}</p>
      <h1>${esc(lesson.title)}</h1>
      ${lessonBodyHtml(lesson)}
      <div class="btn-row" style="margin-top:1rem">
        <button class="btn ${done ? "secondary" : ""}" id="lessonDone">
          ${done ? "✓ Lesson done. Tap to undo" : "✓ I read this lesson"}</button>
      </div>
    </div>
    <div class="card">
      <h2>Now practise</h2>
      <p class="muted">Reading is not enough. You must answer questions too.
      Start with these ${linked.length} questions. Then do all chapter questions.</p>
      <div class="btn-row">
        ${linked.length ? `<button class="btn" id="lessonQuestions">📚 Lesson questions (${linked.length})</button>` : ""}
        <button class="btn secondary" id="lessonFlash">🃏 Flashcards</button>
      </div>
      <div id="lessonAi"></div>
      <button class="btn secondary block" id="lessonChapter" style="margin-top:.7rem">
        ← Back to Chapter ${ch} steps</button>
      ${next ? `<button class="btn secondary block" id="lessonNext" style="margin-top:.7rem">
        Next chapter: Chapter ${next.chapter} · ${esc(next.title)} →</button>` : ""}
    </div>`;
  document.getElementById("lessonBack").onclick =
    backTo ? backTo.fn : () => showChapter(ch);
  document.getElementById("lessonDone").onclick = () => {
    const list = lessonsRead();
    const i = list.indexOf(ch);
    if (i >= 0) list.splice(i, 1);
    else { list.push(ch); awardAnswer(true, 15); toast(`Chapter ${ch} lesson done. Now practise.`); }
    persistRoadmap();
    showLesson(ch, backTo);
  };
  const lq = document.getElementById("lessonQuestions");
  if (lq) lq.onclick = () => startPractice(linked.slice(), `Chapter ${ch} lesson questions`,
    { tab: "learn", returnTo: chapterReturn(ch) });
  document.getElementById("lessonFlash").onclick = () => startChapterFlashcards(ch);
  document.getElementById("lessonChapter").onclick = () => showChapter(ch);
  const nx = document.getElementById("lessonNext");
  if (nx) nx.onclick = () => showChapter(ch + 1);
  mountAiBox(document.getElementById("lessonAi"), {
    mode: "lesson",
    context: {
      chapter: `Chapter ${ch} · ${CHAPTERS[ch] || ""}`,
      lessonTitle: lesson.title || "",
    },
    placeholder: "Ask about this lesson…",
  });
  window.scrollTo(0, 0);
}

/* Lesson in a modal — used mid-practice so the session isn't lost. */
function showLessonModal(ch) {
  const lesson = lessonFor(ch);
  if (!lesson) return;
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop sheet-backdrop">
      <div class="modal sheet lesson-sheet" role="dialog" aria-label="Chapter ${ch} lesson">
        <div class="sheet-grab" aria-hidden="true"></div>
        <p class="muted small" style="margin:0">Chapter ${ch} lesson · ~${lesson.minutes || 4} minutes</p>
        <h2>${esc(lesson.title)}</h2>
        <div class="lesson-sheet-body">${lessonBodyHtml(lesson)}</div>
        <button class="btn block" id="lessonModalClose" style="margin-top:.8rem">Back to the question</button>
      </div>
    </div>`;
  const close = () => { root.innerHTML = ""; };
  root.querySelector(".sheet-backdrop").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) close();
  });
  document.getElementById("lessonModalClose").onclick = close;
}

/* ── IOS command cheat sheet ── */
function showCommands() {
  stopAllTimers();
  session = null;
  setActiveTab("learn");
  updateChrome();
  const categories = [...new Set(COMMANDS.map((c) => c.category))];
  $app.innerHTML = `
    <button class="btn secondary" id="cmdBack" style="margin-bottom:.9rem">← Learn</button>
    <h1>Commands</h1>
    <p class="muted">These are all the commands for the labs.
    <strong>Prompt</strong> means the text you see before you type, for example <code class="mono">Switch&gt;</code>.
    Each command works only in the correct mode. Mode means: where you are in the device.</p>
    <input class="cmd-search" id="cmdSearch" type="search" placeholder="Search. Example: ssh, hostname, shutdown"
      autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Search commands">
    <div id="cmdList"></div>`;
  const list = document.getElementById("cmdList");
  const render = (filter) => {
    const f = filter.trim().toLowerCase();
    const match = (c) => !f || [c.command, c.category, c.mode, c.does, c.example, c.notes]
      .join(" ").toLowerCase().includes(f);
    const html = categories.map((cat) => {
      const rows = COMMANDS.filter((c) => c.category === cat && match(c));
      if (!rows.length) return "";
      return `<div class="card"><h2>${esc(cat)}</h2>${rows.map((c) => `
        <div class="cmd-ref">
          <div class="cmd-ref-head">
            <code class="mono cmd-ref-name">${esc(c.command)}</code>
            <span class="tag">${esc(c.mode)}</span>
            <code class="mono muted small">${esc(c.prompt)}</code>
          </div>
          <p>${richInline(c.does)}</p>
          <div class="cmd-example mono">${esc(c.example)}</div>
          ${c.notes ? `<p class="muted small">${richInline(c.notes)}</p>` : ""}
        </div>`).join("")}</div>`;
    }).join("");
    list.innerHTML = html || `<div class="card empty">No command found for “${esc(filter)}”.</div>`;
  };
  render("");
  document.getElementById("cmdSearch").addEventListener("input", (e) => render(e.target.value));
  document.getElementById("cmdBack").onclick = showLearn;
  window.scrollTo(0, 0);
}

/* ── Subnetting tutor ── */
function showSubnetTutor() {
  stopAllTimers();
  session = null;
  setActiveTab("learn");
  updateChrome();
  const t = SUBNET_TUTOR;
  if (!t) {
    $app.innerHTML = `<div class="card empty"><h2>Tutor did not load</h2>
      <p>Make sure <code>data/subnetting.json</code> sits next to <code>index.html</code>.</p></div>`;
    return;
  }
  $app.innerHTML = `
    <button class="btn secondary" id="tutorBack" style="margin-bottom:.9rem">← Learn</button>
    <h1>Subnetting tutor</h1>
    <div class="card">${richText(t.intro)}</div>
    ${(t.method || []).map((step) => `
      <section class="lesson-card card">
        <h3>${esc(step.title)}</h3>
        ${richText(step.body)}
      </section>`).join("")}
    <div class="card"><h2>Learn this table</h2>${dataTableHtml(t.table)}
      <p class="muted small">Block size = the size of one subnet. Example: block size 128 means 128 addresses.
      Usable hosts = block size − 2. Two addresses are special. You cannot give them to a computer.</p></div>
    <h2 class="section-title">Examples from your labs</h2>
    ${(t.examples || []).map((ex) => `
      <div class="card"><h3>${esc(ex.title)}</h3>
        <div class="worked-lines">${(ex.lines || []).map((line) =>
          `<div>${richInline(line)}</div>`).join("")}</div></div>`).join("")}
    <section class="remember-box card">
      <h3>📌 Remember</h3>
      <ul>${(t.remember || []).map((r) => `<li>${richInline(r)}</li>`).join("")}</ul>
    </section>
    <div class="card"><h2>Common slips</h2>
      <ul class="mistake-list">${(t.mistakes || []).map((m) =>
        `<li>${richInline(m)}</li>`).join("")}</ul></div>
    <div class="card">
      <h2>Now drill it</h2>
      <p class="muted">First learn the method. Speed comes later.
      10 questions. You see the answer and the steps after each question.</p>
      <div class="btn-row">
        <button class="btn" id="tutorDrill">🧮 Start subnetting drill</button>
        <button class="btn secondary" id="tutorLesson">📖 Chapter 11 lesson</button>
      </div>
    </div>`;
  document.getElementById("tutorBack").onclick = showLearn;
  document.getElementById("tutorDrill").onclick = showSubnetSetup;
  document.getElementById("tutorLesson").onclick = () =>
    showLesson(11, { label: "Subnetting tutor", fn: showSubnetTutor });
  window.scrollTo(0, 0);
}


/* ── Key words glossary ── */
function showGlossary() {
  stopAllTimers();
  session = null;
  setActiveTab("learn");
  updateChrome();
  $app.innerHTML = `
    <button class="btn secondary" id="glossBack" style="margin-bottom:.9rem">← Learn</button>
    <h1>🔑 Key words</h1>
    <p class="muted">Important words for this course.
    Networking terms you need for this course, explained in clear English.</p>
    <input class="cmd-search" id="glossSearch" type="search"
      placeholder="Search a word. Example: gateway, password, cable"
      autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Search key words">
    <div id="glossList"></div>`;
  const list = document.getElementById("glossList");
  const render = () => {
    const f = document.getElementById("glossSearch").value.trim().toLowerCase();
    const rows = GLOSSARY.filter((t) => !f ||
      `${t.term} ${t.meaning}`.toLowerCase().includes(f));
    list.innerHTML = rows.length ? `<div class="card">${rows.map((t) => `
      <div class="gloss-row">
        <div class="gloss-head"><strong>${esc(t.term)}</strong>
          <span class="muted">${esc(t.meaning)}</span></div>
      </div>`).join("")}</div>`
      : `<div class="card empty">No word found for “${esc(f)}”.</div>`;
  };
  render();
  document.getElementById("glossSearch").addEventListener("input", render);
  document.getElementById("glossBack").onclick = showLearn;
  window.scrollTo(0, 0);
}

/* ── Lab guide mode ── */
function labGuideFor(labId) { return LAB_GUIDES[labId] || null; }

function labGuidePartHtml(lab, partN) {
  const guide = labGuideFor(lab.id);
  if (!guide) return "";
  const part = (guide.parts || []).find((p) => p.n === partN);
  if (!part) return "";
  const state = labSession.state;
  if (!state.guideDone) state.guideDone = {};
  if (!state.guideHints) state.guideHints = {};
  const doneCount = part.steps.filter((s) => state.guideDone[s.id]).length;
  return `
    <div class="guide-part">
      <p class="guide-goal"><strong>🎯 Goal:</strong> ${richInline(part.goal)}</p>
      ${(part.concepts || []).map((c) => `
        <details class="concept-card">
          <summary>🧠 ${esc(c.title)}</summary>
          <div class="concept-body">${richText(c.body)}</div>
        </details>`).join("")}
      <p class="muted small">Do one step in Packet Tracer. Then tap “Mark step done”.
      Stuck on a step? Tap “I need help” for a hint. Each tap gives more detail. (${doneCount}/${part.steps.length} steps done)</p>
      ${part.steps.map((step, i) => {
        const done = Boolean(state.guideDone[step.id]);
        const hintLevel = state.guideHints[step.id] || 0;
        return `<section class="guide-step ${done ? "done" : ""}" data-guide-step="${esc(step.id)}">
          <div class="guide-step-head">
            <span class="guide-step-num">${done ? "✓" : i + 1}</span>
            <h4>${esc(step.title)}</h4>
          </div>
          <div class="guide-do">${richText(step.do)}</div>
          ${step.commands && step.commands.length ? `
            <div class="cmd-block mono">${step.commands.map((c) => esc(c)).join("\n")}</div>
            <button class="btn secondary guide-copy" data-copy-step="${esc(step.id)}">Copy the commands</button>` : ""}
          <p class="guide-why"><strong>Why:</strong> ${richInline(step.why)}</p>
          <p class="guide-success"><strong>✓ You should see:</strong> ${richInline(step.success)}</p>
          ${hintLevel ? `<div class="hint-ladder">${step.hints.slice(0, hintLevel).map((h, hi) => `
            <p><strong>Hint ${hi + 1}:</strong> ${richInline(h)}</p>`).join("")}</div>` : ""}
          <div class="btn-row guide-actions">
            ${hintLevel < 3
              ? `<button class="btn secondary" data-stuck="${esc(step.id)}">🤔 I need help${hintLevel ? ` — more help (${hintLevel}/3)` : ""}</button>`
              : `<span class="muted small">You saw all 3 hints. Hint 3 is the full answer.</span>`}
            <button class="btn ${done ? "secondary" : ""}" data-guide-done="${esc(step.id)}"
              ${step.checkId ? `data-check-id="${esc(step.checkId)}"` : ""}>
              ${done ? "✓ Done. Tap to undo" : "Mark step done"}</button>
          </div>
        </section>`;
      }).join("")}
      ${part.mistakes && part.mistakes.length ? `
        <div class="mistakes-box">
          <h4>⚠️ Mistakes many students make here</h4>
          <ul class="mistake-list">${part.mistakes.map((m) =>
            `<li>${richInline(m)}</li>`).join("")}</ul>
        </div>` : ""}
    </div>`;
}

function wireLabGuide() {
  const state = labSession.state;
  if (!state.guideDone) state.guideDone = {};
  if (!state.guideHints) state.guideHints = {};
  $app.querySelectorAll("[data-stuck]").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.stuck;
      state.guideHints[id] = Math.min(3, (state.guideHints[id] || 0) + 1);
      saveLabSession();
      renderLab(true);
    };
  });
  $app.querySelectorAll("[data-guide-done]").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.guideDone;
      state.guideDone[id] = !state.guideDone[id];
      if (btn.dataset.checkId) {
        state.checks[btn.dataset.checkId] = state.guideDone[id];
      }
      if (state.guideDone[id]) playTone(true);
      saveLabSession();
      renderLab(true);
    };
  });
  $app.querySelectorAll("[data-copy-step]").forEach((btn) => {
    btn.onclick = async () => {
      const guide = labGuideFor(labSession.lab.id);
      let text = "";
      for (const part of guide.parts || []) {
        const step = part.steps.find((s) => s.id === btn.dataset.copyStep);
        if (step) text = (step.commands || []).join("\n");
      }
      try {
        await navigator.clipboard.writeText(text);
        toast("Commands copied. Paste them in the CLI. One line at a time.");
      } catch (e) {
        toast("Copy does not work here. Select the commands with your mouse.");
      }
    };
  });
}

/* ───────────────────────── tab bar navigation ─────────────────────────
   Five tabs: Home, Learn, Practice, Labs, Exam. Each tab opens its root
   screen. Exam/lab focus screens hide the tab bar (see setFocusMode). */
document.querySelectorAll("#tabbar .tab").forEach((tabBtn) => {
  tabBtn.onclick = () => {
    if (SUPABASE_ON && !authSession) return; // login gate
    const tab = tabBtn.dataset.tab;
    if (session && session.kind === "exam" && tab !== "exam") {
      if (!confirm("Leave the exam? Your answers in this attempt will be lost.")) return;
    }
    if (session && session.kind === "speed" && tab !== "practice") stopAllTimers();
    if (labSession && tab !== "labs") { saveLabSession(); stopLabTimer(); }
    if (tab === "home") showHome();
    else if (tab === "learn") showLearn();
    else if (tab === "practice") showPractice();
    else if (tab === "labs") showLabs();
    else if (tab === "exam") showExamSetup();
  };
});

/* ───────────────────────── boot ───────────────────────── */
document.getElementById("brandBtn").onclick = () => {
  if (SUPABASE_ON && !authSession) return; // login gate
  if (session && session.kind === "exam") {
    if (!confirm("Leave the exam? Your answers in this attempt will be lost.")) return;
  }
  stopAllTimers();
  showHome();
};
document.getElementById("profileBtn").onclick = () => {
  if (session && (session.kind === "exam" || session.kind === "speed")) {
    toast("Finish this session first.");
    return;
  }
  if (SUPABASE_ON) showAccountModal();
  else showProfileModal(false);
};
/* The header accuracy chip is display-only; accuracy lives on Home. */
const soundBtn = document.getElementById("soundBtn");
if (soundBtn) soundBtn.onclick = () => {
  muted = !muted;
  try { localStorage.setItem("ccna-muted", muted ? "1" : "0"); } catch (e) {}
  updateChrome();
  if (!muted) playTone(true);
  toast(muted ? "Sound off." : "Sound on.");
};

(async function boot() {
  updateChrome();
  $app.innerHTML = `<div class="card empty">Loading questions…</div>`;
  try {
    const res = await fetch("data/questions.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    QUESTIONS = await res.json();
    try {
      const labRes = await fetch("data/labs.json");
      if (labRes.ok) LABS = await labRes.json();
    } catch (e) { console.warn("labs.json failed to load", e); }
    await loadLearningData();
  } catch (e) {
    $app.innerHTML = `<div class="card empty">
      <h2>Couldn't load the questions</h2>
      <p>Make sure <code>data/questions.json</code> sits next to <code>index.html</code>,
      and open the site through a web server (GitHub Pages or a local server) rather than as a file.</p>
    </div>`;
    return;
  }
  if (SUPABASE_ON) {
    authSession = restoreAuthSession();
    if (authSession && await ensureFreshSession()) {
      scheduleAuthRefresh();
      await enterApp();
    } else {
      authSession = null;
      saveAuthSession();
      showAuth("signin");
    }
  } else if (!profile) {
    showProfileModal(true);
    showHome();
  } else {
    rememberProfile(profile);
    await loadProgress();
    showHome();
  }
})();
