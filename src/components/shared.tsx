import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import confetti from "canvas-confetti";
import { Sparkles, X, ZoomIn } from "lucide-react";
import { cn } from "@/lib/utils";
import { imgUrl, type Question } from "@/lib/types";

/** Fire a tasteful celebration. No-op when the user prefers reduced motion. */
export function celebrate(big = false) {
  if (typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const colors = ["#6d5cff", "#a78bfa", "#b8e62e", "#f5b83d", "#f472b6", "#38bdf8"];
  confetti({ particleCount: big ? 160 : 90, spread: big ? 85 : 65, startVelocity: 38,
    origin: { y: 0.25 }, colors, disableForReducedMotion: true, zIndex: 80 });
  if (big) {
    setTimeout(() => confetti({ particleCount: 70, angle: 60, spread: 60,
      origin: { x: 0, y: 0.4 }, colors, disableForReducedMotion: true, zIndex: 80 }), 220);
    setTimeout(() => confetti({ particleCount: 70, angle: 120, spread: 60,
      origin: { x: 1, y: 0.4 }, colors, disableForReducedMotion: true, zIndex: 80 }), 380);
  }
}

/** Animated progress ring with a counting centre value. */
export function Ring({ value, size = 132, stroke = 11, label, sub, tone = "brand", trackClassName }: {
  value: number; size?: number; stroke?: number; label?: string; sub?: string;
  tone?: "brand" | "lime" | "success" | "amber"; trackClassName?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? pct : 0);
  useEffect(() => {
    if (reduce) { setShown(pct); return; }
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 900);
      setShown(Math.round(pct * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [pct, reduce]);
  const gid = useRef(`ring-${Math.random().toString(36).slice(2, 8)}`).current;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img"
      aria-label={`${label || "Progress"} ${Math.round(pct)}%`}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={gid} x1="0%" y1="0%" x2="100%" y2="100%">
            {tone === "brand" && (<><stop offset="0%" stopColor="#8b7bff" /><stop offset="60%" stopColor="#a78bfa" /><stop offset="100%" stopColor="#b8e62e" /></>)}
            {tone === "lime" && (<><stop offset="0%" stopColor="#b8e62e" /><stop offset="100%" stopColor="#4ade80" /></>)}
            {tone === "success" && (<><stop offset="0%" stopColor="#22c55e" /><stop offset="100%" stopColor="#b8e62e" /></>)}
            {tone === "amber" && (<><stop offset="0%" stopColor="#f5b83d" /><stop offset="100%" stopColor="#f472b6" /></>)}
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke}
          className={trackClassName || "stroke-white/20"} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke}
          stroke={`url(#${gid})`} strokeLinecap="round" strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - pct / 100) }}
          transition={{ duration: reduce ? 0 : 1, ease: [0.22, 1, 0.36, 1] }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-3xl font-extrabold tabular-nums tracking-tight">{shown}%</span>
        {sub && <span className="hero-dim px-3 text-[0.7rem] font-semibold uppercase tracking-wider">{sub}</span>}
      </div>
    </div>
  );
}

const TILE_TONES = {
  violet: "bg-primary/12 text-primary",
  lime: "bg-lime/25 text-lime-ink",
  amber: "bg-amber/25 text-amber-ink",
  pink: "bg-pink/15 text-pink",
  sky: "bg-sky/15 text-sky",
  success: "bg-success-bg text-success",
} as const;
export function IconTile({ icon: Icon, tone = "violet", className }: {
  icon: React.ComponentType<{ className?: string }>;
  tone?: keyof typeof TILE_TONES; className?: string;
}) {
  return (
    <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-2xl", TILE_TONES[tone], className)}>
      <Icon className="size-6" />
    </span>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const hues = [276, 293, 350, 232, 152, 62];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 997;
  const hue = hues[h % hues.length];
  return (
    <span aria-hidden className={cn(
      "flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-extrabold uppercase text-white",
      className)}
      style={{ background: `linear-gradient(135deg, oklch(0.62 0.19 ${hue}), oklch(0.5 0.22 ${hue + 28}))` }}>
      {name.slice(0, 2)}
    </span>
  );
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <h2 className="text-xl font-extrabold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}

export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-hidden>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-3xl border border-border/60 bg-card p-4">
          <div className="skeleton size-12 rounded-2xl" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-4 w-2/3 rounded-full" />
            <div className="skeleton h-3.5 w-1/3 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Renders the simple markdown used in lessons/hints: **bold**, `code`, - bullets, line breaks. */
export function RichText({ text, className }: { text: string; className?: string }) {
  const blocks = String(text || "").split(/\n{2,}/);
  return (
    <div className={cn("space-y-3", className)}>
      {blocks.map((block, bi) => {
        const lines = block.split("\n").filter((l) => l.trim() !== "");
        if (lines.length && lines.every((l) => l.trim().startsWith("- ")))
          return (
            <ul key={bi} className="space-y-2">
              {lines.map((l, i) => (
                <li key={i} className="flex gap-2.5">
                  <span aria-hidden className="mt-[0.55em] size-1.5 shrink-0 rounded-full bg-primary" />
                  <span>{inline(l.trim().slice(2))}</span>
                </li>
              ))}
            </ul>
          );
        return (
          <p key={bi}>
            {lines.map((l, i) => (
              <React.Fragment key={i}>{i > 0 && <br />}{inline(l)}</React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
function inline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**"))
      return <strong key={i} className="font-bold">{p.slice(2, -2)}</strong>;
    if (p.startsWith("`") && p.endsWith("`"))
      return <code key={i} className="rounded-lg bg-ink px-1.5 py-0.5 font-mono text-[0.88em] font-medium text-lime [overflow-wrap:anywhere]">{p.slice(1, -1)}</code>;
    return <React.Fragment key={i}>{p}</React.Fragment>;
  });
}

export function Exhibit({ q, files }: { q: Question; files?: string[] }) {
  const list = files ?? (q.images || []).map((i) => i.file);
  const [zoom, setZoom] = useState<string | null>(null);
  if (!list.length && !q.exhibit_text) return null;
  return (
    <div className="space-y-3">
      {q.exhibit_text && (
        <pre className="overflow-x-auto rounded-2xl bg-ink p-4 font-mono text-sm leading-relaxed text-lime">{q.exhibit_text}</pre>
      )}
      {list.map((f) => (
        <button key={f} type="button" onClick={() => setZoom(f)}
          className="card-shadow relative block w-full overflow-hidden rounded-3xl border border-border/70 bg-white active:scale-[0.99]"
          aria-label="Tap to enlarge exhibit">
          <img src={imgUrl(f)} alt="Exhibit" className="w-full" loading="lazy" />
          <span className="glass absolute bottom-3 right-3 flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-foreground">
            <ZoomIn className="size-3.5" /> Enlarge
          </span>
        </button>
      ))}
      <AnimatePresence>
        {zoom && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/92 p-3 backdrop-blur-sm"
            onClick={() => setZoom(null)}>
            <button className="glass absolute right-4 top-[max(1rem,env(safe-area-inset-top))] flex size-12 items-center justify-center rounded-full text-foreground" aria-label="Close">
              <X className="size-6" />
            </button>
            <motion.img src={imgUrl(zoom)} alt="Exhibit enlarged"
              initial={{ scale: 0.94 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 26 }}
              className="max-h-full max-w-full touch-pinch-zoom rounded-2xl bg-white object-contain" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function PageTitle({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h1 className="text-[1.9rem] font-extrabold leading-tight tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-muted-foreground">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, ariaLabel }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; ariaLabel?: string;
}) {
  const id = useRef(`seg-${Math.random().toString(36).slice(2, 8)}`).current;
  return (
    <div role="tablist" aria-label={ariaLabel}
      className="flex rounded-full bg-secondary p-1.5">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "relative min-h-11 flex-1 rounded-full px-3 py-2 text-sm font-semibold transition-colors",
            value === o.value ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
          {value === o.value && (
            <motion.span layoutId={id} className="btn-primary-shadow absolute inset-0 rounded-full bg-primary"
              transition={{ type: "spring", stiffness: 480, damping: 38 }} />
          )}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ title, sub, children, icon: Icon = Sparkles }: {
  title: string; sub?: string; children?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="card-shadow rounded-3xl border border-border/70 bg-card px-5 py-10 text-center">
      <span className="floaty mx-auto flex size-16 items-center justify-center rounded-[1.4rem] bg-accent text-primary">
        <Icon className="size-8" />
      </span>
      <p className="mt-4 text-lg font-bold tracking-tight">{title}</p>
      {sub && <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{sub}</p>}
      {children && <div className="mt-5 flex justify-center">{children}</div>}
    </div>
  );
}
