import * as React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
const Progress = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { value?: number; tone?: "brand" | "lime" | "success" | "amber" }>(
  ({ className, value = 0, tone = "brand", ...props }, ref) => (
    <div ref={ref} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}
      className={cn("relative h-2.5 w-full overflow-hidden rounded-full bg-secondary", className)} {...props}>
      <motion.div className={cn("h-full rounded-full",
          tone === "brand" && "progress-gradient",
          tone === "lime" && "bg-lime",
          tone === "success" && "bg-success",
          tone === "amber" && "bg-amber")}
        initial={false} animate={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        transition={{ type: "spring", stiffness: 90, damping: 20 }} />
    </div>
  ));
Progress.displayName = "Progress";
export { Progress };
