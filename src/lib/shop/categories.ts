/**
 * Part categories (Product.subsystem). The built-in ones are stored as codes;
 * one the team adds through the catalogue sheet is stored as the name they typed.
 */
export const SUBSYSTEMS = [
  ["POWERTRAIN", "Powertrain"],
  ["ELECTRICAL", "Electrical"],
  ["SUSPENSION_STEERING", "Suspension & Steering"],
  ["BRAKES", "Brakes"],
  ["CHASSIS_BODY", "Chassis & Body"],
  ["SAFETY_GEAR", "Safety gear"],
  ["MERCHANDISE", "Merchandise"],
] as const;

const BUILTIN: Record<string, string> = Object.fromEntries(SUBSYSTEMS);
export const subsystemLabel = (s: string) => BUILTIN[s] ?? s;
export const subsystemSlug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** A typed category → the stored value: an existing code or name if it matches, else as typed. */
export function toSubsystem(typed: string, existing: Iterable<string> = []) {
  const key = subsystemSlug(typed);
  for (const s of [...SUBSYSTEMS.map(([code]) => code), ...existing]) {
    if (subsystemSlug(s) === key || subsystemSlug(subsystemLabel(s)) === key) return s;
  }
  return typed.trim();
}
