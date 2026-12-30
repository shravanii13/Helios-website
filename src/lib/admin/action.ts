import "server-only";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireAdmin, requireStaff, type CurrentUser } from "@/lib/auth/session";
import { audit, type AuditEntry } from "./audit";

/** A problem the staff member can fix; its message is shown to them. */
export class ActionError extends Error {}

export type Outcome = AuditEntry & { message: string; to?: string };

const safePath = (v: unknown) => (typeof v === "string" && /^\/admin(\/[\w\-/]*)?(\?[\w\-=&%.]*)?$/.test(v) ? v : null);

function flash(path: string, key: "ok" | "error", message: string) {
  const [base, query] = path.split("?");
  const q = new URLSearchParams(query);
  q.delete("ok");
  q.delete("error");
  q.set(key, message.slice(0, 600));
  return `${base}?${q}`;
}

/**
 * The only way an admin server action runs: role check first (on the server,
 * from the database), then the work, then the audit row, then back to the page.
 */
export async function runStaff(fd: FormData, fallback: string, body: (user: CurrentUser) => Promise<Outcome>, opts?: { admin?: boolean }): Promise<never>;
/** `stay`: on failure return the message instead of reloading, so a long form keeps what was typed. */
export async function runStaff(fd: FormData, fallback: string, body: (user: CurrentUser) => Promise<Outcome>, opts: { stay: true }): Promise<{ error: string }>;
export async function runStaff(fd: FormData, fallback: string, body: (user: CurrentUser) => Promise<Outcome>, opts: { admin?: boolean; stay?: boolean } = {}): Promise<{ error: string }> {
  const user = opts.admin ? await requireAdmin() : await requireStaff();
  const back = safePath(fd.get("_back")) ?? fallback;
  let target: string;
  try {
    const { message, to, ...entry } = await body(user);
    await audit(user.id, entry);
    target = flash(to ?? back, "ok", message);
  } catch (e) {
    unstable_rethrow(e);
    let problem: string;
    if (e instanceof z.ZodError) problem = e.issues.map((i) => `${i.path.join(".") || "value"}: ${i.message}`).join(" · ");
    else if (e instanceof ActionError) problem = e.message;
    else {
      console.error("admin action failed", e);
      problem = (e as { code?: string }).code === "P2002" ? "Something else already uses that slug, SKU or part number." : "That didn't work. Nothing may have been saved; check and try again.";
    }
    if (opts.stay) return { error: problem };
    target = flash(back, "error", problem);
  }
  redirect(target);
}

/** FormData → trimmed string ("" when missing). */
export const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
