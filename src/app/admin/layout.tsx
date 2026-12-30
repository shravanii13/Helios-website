import type { Metadata } from "next";
import Link from "next/link";
import { AdminNav } from "@/components/admin/nav";
import { Button } from "@/components/ui/button";
import { requireStaff } from "@/lib/auth/session";
import { signOut } from "../(site)/account/actions";

/** Admin pages are per-request and never indexed (also X-Robots-Tag and robots.txt). */
export const instant = false;
export const metadata: Metadata = { title: { default: "Admin", template: "%s · THR Admin" }, robots: { index: false, follow: false, nocache: true } };

/** This check only shapes the frame. Every page and action checks the role again itself. */
async function Shell({ children }: { children: React.ReactNode }) {
  const user = await requireStaff();
  const links = [
    ["/admin", "Dashboard"],
    ["/admin/calendar", "Calendar"],
    ["/admin/jobs", "Jobs"],
    ["/admin/claims", "Claims"],
    ["/admin/orders", "Orders"],
    ["/admin/quotes", "Quotes"],
    ["/admin/catalogue", "Catalogue"],
    ["/admin/leads", "Leads"],
    ["/admin/chat", "Chat"],
    ["/admin/outbox", "Outbox"],
    ["/admin/audit", "Audit"],
    ...(user.role === "ADMIN" ? [["/admin/staff", "Staff"]] : []),
  ].map(([href, label]) => ({ href, label }));
  return (
    <>
      <header className="border-b border-border bg-carbon">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2">
          <Link href="/admin" prefetch={false} className="font-display font-bold uppercase italic">
            THR Admin
          </Link>
          <div className="flex items-center gap-3 text-sm text-steel">
            <span className="max-w-[14rem] truncate">{user.email}</span>
            <Link href="/" className="underline">
              View site
            </Link>
            <form action={signOut}>
              <Button type="submit" size="sm" variant="secondary">
                Sign out
              </Button>
            </form>
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-2">
          <AdminNav links={links} />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none">
        {children}
      </main>
    </>
  );
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    // No Suspense on purpose: nothing is sent until the role is known, so a
    // refusal is a real 307 or 404 and no admin markup is prerendered.
    <Shell>{children}</Shell>
  );
}
