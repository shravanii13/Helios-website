import type { Metadata } from "next";
import { ActionForm, Flash, PageTitle, Panel, Table, Text, words, type SearchParams } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { addStaff, removeStaff } from "./actions";

export const instant = false;
export const metadata: Metadata = { title: "Staff" };

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin();
  const people = await db.user.findMany({ where: { role: { in: ["ADMIN", "STAFF"] } }, orderBy: [{ role: "asc" }, { email: "asc" }] });
  return (
    <>
      <PageTitle>Staff</PageTitle>
      <Flash searchParams={searchParams} />
      <Table
        caption="People with admin access"
        head={["Name", "Email", "Role", ""]}
        rows={people.map((p) => ({
          key: p.id,
          cells: [p.name || "—", p.email, words(p.role), p.role === "STAFF" ? <ActionForm key="x" action={removeStaff} back="/admin/staff" hidden={{ id: p.id }} submit="Remove access" variant="secondary" label={`Remove ${p.email}`} /> : null],
        }))}
      />
      <div className="mt-8">
        <Panel title="Add a staff member">
          <ActionForm action={addStaff} back="/admin/staff" submit="Add and email a sign-in link" label="Add a staff member" className="grid max-w-md gap-3">
            <Text label="Name" name="name" required maxLength={80} />
            <Text label="Email" name="email" type="email" required />
          </ActionForm>
        </Panel>
      </div>
    </>
  );
}
