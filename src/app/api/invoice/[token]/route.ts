import { verifyLink } from "@/lib/links";
import { db } from "@/lib/db";
import { invoiceFor } from "@/lib/shop/orders";

/** GET /api/invoice/<order token> → invoice PDF, only for paid orders and a valid signed link. */
export async function GET(_req: Request, ctx: RouteContext<"/api/invoice/[token]">) {
  const p = verifyLink(decodeURIComponent((await ctx.params).token), "order");
  if (!p) return new Response("Link expired", { status: 403 });
  const o = await db.order.findUnique({ where: { id: p.i }, select: { id: true, number: true, paidAt: true, accessVersion: true } });
  if (!o || o.accessVersion !== p.v || !o.paidAt) return new Response("Not found", { status: 404 });
  const pdf = await invoiceFor(o.id);
  if (!pdf) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="Invoice-${o.number}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
