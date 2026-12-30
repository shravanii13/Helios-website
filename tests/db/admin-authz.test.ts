/**
 * Every admin page, server action and route handler, called directly as a
 * signed-out visitor, a customer and (for admin-only ones) a staff member.
 * Files are discovered from disk, so a new one is covered automatically.
 */
import { readdirSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, set: () => {} }) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));
vi.mock("@/lib/auth/server", () => ({
  MAGIC_LINK_MINUTES: 15,
  auth: () => ({ api: { getSession: async () => (session.userId ? { user: { id: session.userId } } : null) } }),
}));

const ADMIN_DIR = path.resolve(import.meta.dirname, "../../src/app/admin");
const files = (readdirSync(ADMIN_DIR, { recursive: true }) as string[]).map((f) => f.replace(/\\/g, "/"));
const load = (f: string) => import(/* @vite-ignore */ path.join(ADMIN_DIR, f));

const ADMIN_ONLY = /^staff\//;
const SIGN_IN = /NEXT_REDIRECT.*\/account\/sign-in/;
const NOT_FOUND = /NEXT_HTTP_ERROR_FALLBACK;404/;

/** The digest Next uses to carry redirects and 404s. */
async function refusal(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (e) {
    return String((e as { digest?: string }).digest ?? e);
  }
  return "it was allowed";
}

const ids = { CUSTOMER: randomUUID(), STAFF: randomUUID() };
let auditBefore = 0;

beforeAll(async () => {
  for (const [role, id] of Object.entries(ids)) await db.user.create({ data: { id, email: `${id}@authz.test`, name: role, role: role as "CUSTOMER" | "STAFF" } });
  auditBefore = await db.auditLog.count();
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(ids) } } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
});

const pages = files.filter((f) => f.endsWith("page.tsx"));
const actionFiles = files.filter((f) => f.endsWith("actions.ts"));
const routes = files.filter((f) => f.endsWith("route.ts"));
const props = () => ({ params: Promise.resolve({ id: "x", resource: "faq" }), searchParams: Promise.resolve({}) });

const cases: { name: string; file: string; call: () => Promise<() => unknown> }[] = [
  ...pages.map((f) => ({ name: f, file: f, call: async () => { const m = await load(f); return () => m.default(props()); } })),
  ...routes.map((f) => ({ name: f, file: f, call: async () => { const m = await load(f); return () => m.GET(new Request("http://localhost/admin")); } })),
];

async function actions() {
  const out: { name: string; file: string; run: () => unknown }[] = [];
  for (const file of actionFiles) {
    for (const [name, fn] of Object.entries((await load(file)) as Record<string, (...a: unknown[]) => unknown>)) {
      const fd = new FormData();
      fd.set("id", "x");
      out.push({ name: `${file} › ${name}`, file, run: () => (fn.length === 2 ? fn({}, fd) : fn(fd)) });
    }
  }
  return out;
}

it("finds the admin area", () => {
  expect(pages.length).toBeGreaterThan(15);
  expect(actionFiles.length).toBeGreaterThan(6);
});

describe.each([
  ["a signed-out visitor", null, SIGN_IN],
  ["a signed-in customer", ids.CUSTOMER, NOT_FOUND],
] as const)("%s is refused", (_who, userId, expected) => {
  it("on every page and route handler", async () => {
    session.userId = userId;
    for (const c of cases) expect(await refusal(await c.call()), c.name).toMatch(expected);
  });

  it("on every server action, and nothing is written", async () => {
    session.userId = userId;
    const all = await actions();
    expect(all.length).toBeGreaterThan(12);
    for (const a of all) expect(await refusal(a.run), a.name).toMatch(expected);
    expect(await db.auditLog.count()).toBe(auditBefore);
  });
});

describe("staff who are not admins", () => {
  it("cannot open the staff page or manage staff", async () => {
    session.userId = ids.STAFF;
    for (const c of cases.filter((x) => ADMIN_ONLY.test(x.file))) expect(await refusal(await c.call()), c.name).toMatch(NOT_FOUND);
    for (const a of (await actions()).filter((x) => ADMIN_ONLY.test(x.file))) expect(await refusal(a.run), a.name).toMatch(NOT_FOUND);
    expect(await db.user.count({ where: { id: ids.CUSTOMER, role: "CUSTOMER" } })).toBe(1);
  });
});
