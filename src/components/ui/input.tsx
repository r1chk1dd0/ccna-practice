import * as React from "react";
import { cn } from "@/lib/utils";
const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input type={type} ref={ref}
      className={cn("flex min-h-13 w-full rounded-2xl border-[1.5px] border-input bg-card px-4 py-3 text-base shadow-[inset_0_1px_3px_oklch(0.25_0.06_278/0.05)] transition-colors placeholder:text-muted-foreground/70 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50", className)}
      {...props} />
  ));
Input.displayName = "Input";
export { Input };
