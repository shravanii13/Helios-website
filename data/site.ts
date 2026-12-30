/**
 * Site-wide contact and link details. Edit here, commit, redeploy.
 * Every `null` is a TODO the team still has to supply (also listed in TODO.md).
 */
import contact from "./contact.json";

export const site = {
  name: "Team Helios Racing",
  shortName: "THR",
  product: "Sales & Service",

  /** Contact details live in contact.json, filled in through the data sheet (npm run data:import). */
  email: contact.email,
  emailConfirmed: contact.emailConfirmed,
  phone: contact.phone as string | null,
  whatsapp: contact.whatsapp as string | null,
  workshop: contact.workshop as { name: string; lines: string[]; mapUrl: string | null },
  social: contact.social as { instagram: string | null; linkedin: string | null; youtube: string | null },

  /** Main (Astro) site. Set MAIN_SITE_URL in the environment; null hides the link. */
  mainSiteUrl: (process.env.MAIN_SITE_URL || null) as string | null,

  /** Bump when the privacy policy text changes; stored with every consent. */
  privacyVersion: "2026-11-30-draft",
} as const;

export type Site = typeof site;
