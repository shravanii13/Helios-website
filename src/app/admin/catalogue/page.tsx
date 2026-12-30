import type { Metadata } from "next";
import { A, PageTitle } from "@/components/admin/ui";
import { CATALOGUE } from "@/lib/admin/catalogue";
import { requireStaff } from "@/lib/auth/session";

export const instant = false;
export const metadata: Metadata = { title: "Catalogue" };

export default async function Page() {
  await requireStaff();
  return (
    <>
      <PageTitle>Catalogue</PageTitle>
      <p className="mb-4 max-w-2xl text-steel">
        Changes here go live at once. Enter only confirmed facts; leave anything else empty and the site shows it as to be confirmed. Running <code>npm run seed</code> again overwrites edits with the files in data/.
      </p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {Object.entries(CATALOGUE).map(([k, r]) => (
          <li key={k} className="border border-border bg-carbon p-3">
            <A href={`/admin/catalogue/${k}`}>{r.title}</A>
          </li>
        ))}
      </ul>
    </>
  );
}
