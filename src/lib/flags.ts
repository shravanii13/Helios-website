/**
 * Demo mode (PROMPT.md §0). One env var, DEMO_MODE, drives it. next.config.ts
 * copies it to NEXT_PUBLIC_DEMO_MODE so client components can read it too.
 * Anything other than the string "false" counts as demo, so demo is the default.
 */
export const DEMO_MODE = (process.env.NEXT_PUBLIC_DEMO_MODE ?? process.env.DEMO_MODE ?? "true") !== "false";
