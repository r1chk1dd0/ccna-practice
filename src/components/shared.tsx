import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, ZoomIn } from "lucide-react";
import { cn } from "@/lib/utils";
import { imgUrl, type Question } from "@/lib/types";

/** Renders the simple markdown used in lessons/hints: **bold**, `code`, - bullets, line breaks. */
export function RichText({ text, className }: { text: string; className?: string }) {
  const blocks = String(text || "").split(/\n{2,}/);
  return (
    <div className={cn("space-y-3", className)}>
      {blocks.map((block, bi) => {
        const lines = block.split("\n").filter((l) => l.trim() !== "");
        if (lines.length && lines.every((l) => l.trim().startsWith("- ")))
          return (
            <ul key={bi} className="list-disc space-y-1.5 pl-5">
              {lines.map((l, i) => <li key={i}>{inline(l.trim().slice(2))}</li>)}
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
      return <strong key={i} className="font-semibold">{p.slice(2, -2)}</strong>;
    if (p.startsWith("`") && p.endsWith("`"))
      return <code key={i} className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[0.9em] [overflow-wrap:anywhere]">{p.slice(1, -1)}</code>;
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
        <pre className="overflow-x-auto rounded-md bg-secondary p-3 font-mono text-sm">{q.exhibit_text}</pre>
      )}
      {list.map((f) => (
        <button key={f} type="button" onClick={() => setZoom(f)}
          className="relative block w-full overflow-hidden rounded-md border bg-white"
          aria-label="Tap to enlarge exhibit">
          <img src={imgUrl(f)} alt="Exhibit" className="w-full" loading="lazy" />
          <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-xs text-white">
            <ZoomIn className="size-3.5" /> Enlarge
          </span>
        </button>
      ))}
      <AnimatePresence>
        {zoom && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-3"
            onClick={() => setZoom(null)}>
            <button className="absolute right-4 top-4 rounded-full bg-white/10 p-2.5 text-white" aria-label="Close">
              <X className="size-6" />
            </button>
            <img src={imgUrl(zoom)} alt="Exhibit enlarged"
              className="max-h-full max-w-full touch-pinch-zoom rounded bg-white object-contain" />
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
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-muted-foreground">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, ariaLabel }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; ariaLabel?: string;
}) {
  return (
    <div role="tablist" aria-label={ariaLabel}
      className="flex rounded-lg bg-secondary p-1">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "relative min-h-11 flex-1 rounded-md px-3 py-2 text-sm font-medium transition-colors",
            value === o.value ? "text-foreground" : "text-muted-foreground")}>
          {value === o.value && (
            <motion.span layoutId={undefined} className="absolute inset-0 rounded-md bg-card shadow-sm"
              initial={false} transition={{ type: "spring", stiffness: 500, damping: 40 }} />
          )}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed px-5 py-10 text-center">
      <p className="font-medium">{title}</p>
      {sub && <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{sub}</p>}
      {children && <div className="mt-4 flex justify-center">{children}</div>}
    </div>
  );
}
