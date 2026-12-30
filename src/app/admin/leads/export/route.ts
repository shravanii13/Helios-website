import { connection } from "next/server";
import { audit } from "@/lib/admin/audit";
import { toCsv } from "@/lib/admin/csv";
import { requireStaff } from "@/lib/auth/session";
import { formatIST, istDateKey } from "@/lib/booking/time";
import { db } from "@/lib/db";

export async function GET() {
  await connection();
  const user = await requireStaff();
  const leads = await db.lead.findMany({ include: { financeOption: { select: { name: true } } }, orderBy: { createdAt: "desc" } });
  await audit(user.id, { action: "lead.export", entity: "Lead", diff: { rows: leads.length } });
  const csv = toCsv(
    ["Received (IST)", "Type", "Status", "Name", "Phone", "Email", "Finance option", "Message", "Build"],
    leads.map((l) => [formatIST(l.createdAt, "yyyy-MM-dd HH:mm"), l.type, l.status, l.name, l.phone, l.email, l.financeOption?.name, l.message, l.config ? JSON.stringify(l.config) : ""]),
  );
  // The BOM makes Excel read the file as UTF-8 (₹ and names).
  return new Response("\uFEFF" + csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="thr-leads-${istDateKey(Date.now())}.csv"`, "Cache-Control": "no-store" },
  });
}
