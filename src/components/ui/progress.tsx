import * as React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
const Progress = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { value?: number }>(
  ({ className, value = 0, ...props }, ref) => (
    <div ref={ref} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}
      className={cn("relative h-2 w-full overflow-hidden rounded-full bg-secondary", className)} {...props}>
      <motion.div className="h-full rounded-full bg-primary"
        initial={false} animate={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        transition={{ duration: 0.5, ease: "easeOut" }} />
    </div>
  ));
Progress.displayName = "Progress";
export { Progress };
