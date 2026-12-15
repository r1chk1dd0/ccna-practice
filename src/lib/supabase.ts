import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const SUPABASE_ON = Boolean(url && anon);
export const supabase: SupabaseClient | null = SUPABASE_ON
  ? createClient(url!, anon!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  : null;

export const USERNAME_DOMAIN = "users.ccna-practice.app";
export const USERNAME_RE = /^[a-z0-9_.]{3,20}$/;
export const normalizeUsername = (v: string) => String(v || "").trim().toLowerCase();
export const usernameToEmail = (u: string) => `${normalizeUsername(u)}@${USERNAME_DOMAIN}`;
export function validateUsername(u: string): string {
  if (!u) return "Choose a username.";
  if (u.length < 3 || u.length > 20) return "Username must be 3–20 characters long.";
  if (!USERNAME_RE.test(u))
    return "Username can only use lowercase letters, numbers, underscores and dots — no spaces or @ symbols.";
  return "";
}
export function usernameOf(user: { email?: string; user_metadata?: Record<string, unknown> } | null): string {
  if (!user) return "";
  const meta = user.user_metadata || {};
  if (typeof meta.username === "string" && meta.username) return normalizeUsername(meta.username);
  const email = String(user.email || "");
  return email.endsWith(`@${USERNAME_DOMAIN}`) ? email.slice(0, -(USERNAME_DOMAIN.length + 1)) : "";
}
