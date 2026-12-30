/** Strip things we must never keep or send on: card, Aadhaar and PAN numbers. */
export function redact(text: string): string {
  return text
    .replace(/\b(?:\d[ -]?){13,19}\b/g, "[number removed] ")
    .replace(/\b\d{4}[ -]\d{4}[ -]\d{4}\b/g, "[number removed]")
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, "[number removed]")
    .trim();
}
