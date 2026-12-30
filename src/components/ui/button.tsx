import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

/**
 * THR buttons. The primary and outline variants use the 12° skew motif: the shape
 * is drawn by .skew-shape::before (globals.css), so the label stays upright and
 * the focus ring follows the skew. Minimum height is 44px (WCAG 2.5.8 / touch).
 */
const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-display font-semibold uppercase tracking-[0.08em] transition-[color,filter,background-color] outline-none select-none disabled:pointer-events-none disabled:opacity-50 aria-invalid:outline-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // Yellow skewed slab, asphalt label (13:1).
        default:
          "skew-shape text-primary-foreground [--skew-bg:var(--primary)] hover:before:brightness-110",
        // Bone outline, skewed. For secondary CTAs on dark.
        outline:
          "skew-shape text-foreground [--skew-bg:transparent] [--skew-border:var(--foreground)] hover:[--skew-bg:color-mix(in_oklab,var(--foreground)_10%,transparent)]",
        // GT red slab for sale / destructive confirmation. Bone on gt-red is 4.5:1.
        destructive: "skew-shape text-bone [--skew-bg:var(--gt-red)] hover:before:brightness-110",
        // Flat, quiet: toolbars, admin tables, icon buttons.
        secondary: "rounded-sm bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklab,var(--secondary),var(--foreground)_8%)]",
        ghost: "rounded-sm hover:bg-muted hover:text-foreground aria-expanded:bg-muted",
        link: "font-sans normal-case tracking-normal font-medium text-foreground underline underline-offset-4 decoration-[var(--primary)] decoration-2 hover:decoration-[3px]",
      },
      size: {
        default: "min-h-11 px-6 text-base",
        sm: "min-h-9 px-4 text-sm",
        lg: "min-h-14 px-9 text-lg",
        icon: "size-11",
        "icon-sm": "size-9",
      },
    },
    compoundVariants: [
      { variant: "link", size: ["default", "sm", "lg"], className: "min-h-0 px-0" },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
