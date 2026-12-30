import { z } from "zod";

/**
 * Field rules shared by every form (client hints and server validation use the
 * same schemas). We never ask for Aadhaar, PAN, bank, card or licence numbers.
 */

export const nameField = z
  .string()
  .trim()
  .min(2, "Enter your name.")
  .max(80, "That name is too long.");

/** Indian mobile: 10 digits starting 6–9, with an optional +91 / 0 prefix and spaces. Normalised to +91XXXXXXXXXX. */
export const phoneField = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s()-]/g, ""))
  .refine((s) => /^(?:\+91|91|0)?[6-9]\d{9}$/.test(s), "Enter a 10-digit Indian mobile number.")
  .transform((s) => `+91${s.slice(-10)}`);

export const emailField = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")).pipe(z.string().max(120));

/** The DPDP consent checkbox: must be ticked. Accepts the form-data value "on". */
export const consentField = z
  .union([z.literal("on"), z.literal("true"), z.literal(true)], { error: "Please agree before continuing." })
  .transform(() => true as const);

/** Hidden honeypot input: real people leave it empty. */
export const honeypotField = z.string().max(0).optional().or(z.literal(""));

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}
