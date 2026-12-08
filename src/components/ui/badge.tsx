import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-vornix-accent/30 bg-vornix-accent/10 text-vornix-accent",
        secondary:
          "border-vornix-border bg-vornix-surface text-vornix-text-secondary",
        destructive:
          "border-transparent bg-vornix-rose/20 text-vornix-rose",
        outline: "text-vornix-text-secondary border-vornix-border",
        success:
          "border-transparent bg-vornix-emerald/20 text-vornix-emerald",
        warning:
          "border-transparent bg-vornix-amber/20 text-vornix-amber",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
