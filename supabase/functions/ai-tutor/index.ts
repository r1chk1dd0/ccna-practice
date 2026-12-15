// CCNA Practice Test — AI tutor (Supabase Edge Function)
//
// What it does: the app sends a question (and, after answering, the
// student's answer) plus a short chat. This function checks the caller
// is a signed-in classmate, then asks Google Gemini for a simple-English
// explanation or hint and returns the text.
//
// Secrets (Supabase dashboard → Edge Functions → Secrets):
//   GEMINI_API_KEY   required — free key from Google AI Studio.
//                    NEVER put this key in GitHub, config.js or the app.
//   GEMINI_MODEL     optional — defaults to "gemini-3.5-flash-lite".
// SUPABASE_URL and SUPABASE_ANON_KEY are provided automatically.
//
// Deploy: dashboard → Edge Functions → Deploy a new function → name it
// "ai-tutor", paste this file, deploy. Keep "Verify JWT" ON (the app
// sends the signed-in user's token). See README for the full steps.

const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

// The app is served from GitHub Pages; the caller's Supabase JWT is
// required below, so a permissive CORS origin is acceptable here. If you
// later move the app to your own domain, you can narrow this to that
// origin (e.g. "https://r1chk1dd0.github.io").
const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_MESSAGES = 12; // chat turns kept per request
const MAX_MESSAGE_CHARS = 1000; // per chat message
const MAX_CONTEXT_CHARS = 6000; // question + options + explanation, total
const MAX_OUTPUT_TOKENS = 600;

// Simple in-memory per-user rate limit. Edge Function instances are
// recycled, so this resets from time to time — it is a polite guard
// against one person burning the class quota, not a hard wall. The real
// cap is Google's free tier (~500 requests/day for the whole class).
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_IN_WINDOW = 15;
const RATE_MAX_PER_DAY = 80;
const rateLog = new Map<string, number[]>();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function rateLimited(userId: string): boolean {
  const now = Date.now();
  const dayAgo = now - 24 * 60 * 60 * 1000;
  const hits = (rateLog.get(userId) ?? []).filter((t) => t > dayAgo);
  const inWindow = hits.filter((t) => t > now - RATE_WINDOW_MS).length;
  if (inWindow >= RATE_MAX_IN_WINDOW || hits.length >= RATE_MAX_PER_DAY) {
    rateLog.set(userId, hits);
    return true;
  }
  hits.push(now);
  rateLog.set(userId, hits);
  return false;
}

// Verify the caller's Supabase JWT and return their user id, or null.
// The anon key alone is NOT enough: a real signed-in user is required,
// so random visitors cannot spend the class Gemini quota.
async function verifiedUserId(req: Request): Promise<string | null> {
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || token === SUPABASE_ANON_KEY) return null;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    const user = await res.json().catch(() => null);
    return user && typeof user.id === "string" ? user.id : null;
  } catch {
    return null;
  }
}

type Mode = "hint" | "explain" | "chat" | "lesson";

interface TutorContext {
  chapter?: string;
  topic?: string;
  question?: string;
  options?: string[];
  correctAnswer?: string;
  yourAnswer?: string;
  explanation?: string;
  lessonTitle?: string;
}

interface ChatMessage {
  role: "user" | "model";
  content: string;
}

function clip(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function cleanContext(raw: unknown, mode: Mode): TutorContext {
  const c = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const options = Array.isArray(c.options)
    ? c.options.slice(0, 8).map((o) => clip(o, 500)).filter(Boolean)
    : [];
  const ctx: TutorContext = {
    chapter: clip(c.chapter, 120),
    topic: clip(c.topic, 40),
    question: clip(c.question, 2500),
    options,
    lessonTitle: clip(c.lessonTitle, 200),
  };
  // Hint mode = student has NOT answered yet. Never let the correct
  // answer, their pick or the official explanation reach the model,
  // even if a modified client sends them.
  if (mode !== "hint") {
    ctx.correctAnswer = clip(c.correctAnswer, 1500);
    ctx.yourAnswer = clip(c.yourAnswer, 1500);
    ctx.explanation = clip(c.explanation, 2500);
  }
  return ctx;
}

function cleanMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-MAX_MESSAGES)
    .map((m) => {
      const msg = (m && typeof m === "object" ? m : {}) as Record<
        string,
        unknown
      >;
      return {
        role: msg.role === "model" ? "model" as const : "user" as const,
        content: clip(msg.content, MAX_MESSAGE_CHARS).trim(),
      };
    })
    .filter((m) => m.content.length > 0);
}

function systemPrompt(mode: Mode): string {
  const base = [
    "You are a friendly tutor for CCNA 1 (Introduction to Networks) students.",
    "English is not the student's first language. Use simple, common English words.",
    "Use correct, natural grammar. Never use complicated words when a simple word works.",
    "Keep technical words that are part of the course (for example: switch, router, subnet, packet), and explain them in simple words when you use them.",
    "Keep answers short: about 80 to 150 words. Use short sentences.",
    "You only help with networking and CCNA topics. If the student asks about something else, politely say you can only help with CCNA networking, and offer a networking topic instead.",
    "Never invent exam answers. If you are not sure, say so in simple words.",
    "Do not use tables. Simple lists with dashes are OK. You may use **bold** for key words.",
  ];
  if (mode === "hint") {
    base.push(
      "The student has NOT answered the question yet. Give a hint only.",
      "NEVER tell the correct answer, and never say which option is correct.",
      "Help the student think: ask a small guiding question, or remind them of the key idea.",
    );
  } else if (mode === "explain") {
    base.push(
      "The student already answered. Explain in simple words why the correct answer is correct.",
      "If the student picked a wrong answer, gently show where their thinking went wrong. Do not be rude about the mistake.",
      "Give one short real-life example (for example, a postman, a road, a house) to make the idea clear.",
      "End with one short line to remember.",
    );
  } else if (mode === "lesson") {
    base.push(
      "The student is reading a lesson and asks about it. Explain the idea in simple words with one short real-life example.",
    );
  } else {
    base.push(
      "The student already answered this question and asks a follow-up. You may explain fully, in simple words, with a short example if it helps.",
    );
  }
  return base.join("\n");
}

function contextText(ctx: TutorContext): string {
  const lines: string[] = [];
  if (ctx.chapter) lines.push(`Chapter: ${ctx.chapter}`);
  if (ctx.topic) lines.push(`Topic: ${ctx.topic}`);
  if (ctx.lessonTitle) lines.push(`Lesson: ${ctx.lessonTitle}`);
  if (ctx.question) lines.push(`Question:\n${ctx.question}`);
  if (ctx.options && ctx.options.length) {
    lines.push(
      "Options:\n" +
        ctx.options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`)
          .join("\n"),
    );
  }
  if (ctx.yourAnswer) lines.push(`Student's answer: ${ctx.yourAnswer}`);
  if (ctx.correctAnswer) lines.push(`Correct answer: ${ctx.correctAnswer}`);
  if (ctx.explanation) {
    lines.push(`Official explanation:\n${ctx.explanation}`);
  }
  return lines.join("\n\n").slice(0, MAX_CONTEXT_CHARS);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405);
  }
  if (!GEMINI_API_KEY) {
    // Function deployed but secret missing — the app shows a friendly
    // "not switched on yet" message for this code.
    return jsonResponse({ error: "not_configured" }, 501);
  }

  const userId = await verifiedUserId(req);
  if (!userId) return jsonResponse({ error: "unauthorized" }, 401);
  if (rateLimited(userId)) {
    return jsonResponse({ error: "rate_limited" }, 429);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: "bad_request" }, 400);
  }

  const modeRaw = typeof payload.mode === "string" ? payload.mode : "chat";
  const mode: Mode = (["hint", "explain", "chat", "lesson"] as const)
    .includes(modeRaw as Mode)
    ? (modeRaw as Mode)
    : "chat";
  const ctx = cleanContext(payload.context, mode);
  const messages = cleanMessages(payload.messages);
  if (!messages.length) {
    return jsonResponse({ error: "bad_request" }, 400);
  }

  const contents = [
    {
      role: "user",
      parts: [{ text: `Context for this conversation:\n\n${contextText(ctx)}` }],
    },
    {
      role: "model",
      parts: [{ text: "OK. I will help with this in simple English." }],
    },
    ...messages.map((m) => ({
      role: m.role,
      parts: [{ text: m.content }],
    })),
  ];

  let geminiRes: Response;
  try {
    geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${
        encodeURIComponent(GEMINI_MODEL)
      }:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": GEMINI_API_KEY,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt(mode) }] },
          contents,
          generationConfig: {
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            temperature: 0.4,
          },
        }),
      },
    );
  } catch {
    return jsonResponse({ error: "upstream_unreachable" }, 502);
  }

  if (geminiRes.status === 429) {
    // Free-tier quota for the day/minute is used up.
    return jsonResponse({ error: "quota_exhausted" }, 429);
  }
  if (!geminiRes.ok) {
    console.error("Gemini error", geminiRes.status, await geminiRes.text());
    return jsonResponse({ error: "upstream_error" }, 502);
  }

  const data = await geminiRes.json().catch(() => null);
  const parts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts.map((p: { text?: string }) => p.text ?? "").join("").trim()
    : "";
  if (!text) return jsonResponse({ error: "empty_reply" }, 502);

  return jsonResponse({ reply: text });
});
