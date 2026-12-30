import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { isStaffRole } from "@/lib/auth/roles";

/**
 * First gate on /admin, so a refusal is a real 307 or 404 (pages stream from a
 * prerendered shell, which would otherwise answer 200 before the check runs).
 * It is NOT the only check: server actions can be posted to any URL, so every
 * page, action and route handler calls requireStaff() / requireAdmin() itself.
 */
export async function proxy(request: NextRequest) {
  const session = await auth().api.getSession({ headers: request.headers });
  if (!session) {
    const url = new URL("/account/sign-in", request.url);
    url.searchParams.set("next", "/admin");
    return NextResponse.redirect(url, 307);
  }
  const user = await db.user.findUnique({ where: { id: session.user.id }, select: { role: true } });
  const path = request.nextUrl.pathname;
  const adminOnly = path === "/admin/staff" || path.startsWith("/admin/staff/");
  if (!user || !isStaffRole(user.role) || (adminOnly && user.role !== "ADMIN")) {
    return new NextResponse("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" } });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/admin", "/admin/:path*"] };
