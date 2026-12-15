import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-normal rounded-2xl text-base font-semibold tracking-[-0.01em] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-5 [&_svg]:shrink-0 active:scale-[0.97]",
  {
    variants: {
      variant: {
        default: "btn-primary-shadow bg-primary text-primary-foreground hover:brightness-110",
        lime: "bg-lime text-ink shadow-[0_10px_24px_-8px_oklch(0.82_0.19_128/0.7)] hover:brightness-105",
        secondary: "bg-secondary text-secondary-foreground hover:bg-accent",
        outline: "border-[1.5px] border-input bg-card hover:border-primary/50 hover:bg-accent/60",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        destructive: "bg-destructive text-white shadow-[0_10px_24px_-10px_oklch(0.577_0.215_27/0.7)] hover:brightness-110",
      },
      size: {
        default: "min-h-12 px-5 py-2.5",
        lg: "min-h-14 px-6 py-3 text-[1.05rem]",
        sm: "min-h-11 px-3.5 py-1.5 text-sm",
        icon: "size-11 rounded-full",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
);
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}
const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", ...props }, ref) => (
    <button type={type} className={cn(buttonVariants({ variant, size }), className)} ref={ref} {...props} />
  )
);
Button.displayName = "Button";
export { Button, buttonVariants };
