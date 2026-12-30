import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { KeepForm } from "@/components/admin/keep-form";
import { A, Area, Check, Choice, Flash, PageTitle, Text, type SearchParams } from "@/components/admin/ui";
import { catalogueResource, type FieldDef } from "@/lib/admin/catalogue";
import { requireStaff } from "@/lib/auth/session";
import { saveEntry } from "../../actions";

export const instant = false;
export const metadata: Metadata = { title: "Edit" };

function Control({ f, fixed }: { f: FieldDef; fixed: boolean }) {
  // Carried along unchanged, to detect stock moving while the form was open.
  if (f.name === "stockWas") return <input type="hidden" name={f.name} value={String(f.value)} />;
  if (f.kind === "check") return <Check label={f.label} name={f.name} defaultChecked={f.value === true} />;
  if (f.kind === "multi") {
    return (
      <fieldset>
        <legend className="text-sm font-medium">{f.label}</legend>
        {f.options!.map(([v, l]) => (
          <Check key={v} label={l} name={f.name} value={v} defaultChecked={(f.value as string[]).includes(v)} />
        ))}
      </fieldset>
    );
  }
  const value = String(f.value);
  if (f.kind === "select") return <Choice label={f.label} name={f.name} defaultValue={value} options={f.options!} />;
  if (f.kind === "area") return <Area label={f.label} name={f.name} defaultValue={value} hint={f.hint} rows={f.rows} />;
  return <Text label={f.label} name={f.name} type={f.kind === "number" ? "number" : "text"} step="any" defaultValue={value} hint={f.hint} readOnly={fixed} />;
}

export default async function Page({ params, searchParams }: { params: Promise<{ resource: string; id: string }>; searchParams: SearchParams }) {
  await requireStaff();
  const { resource: key, id } = await params;
  const r = catalogueResource(key);
  const isNew = id === "new";
  if (!r || (isNew && !r.canCreate)) notFound();
  const fields = await r.form(isNew ? null : id);
  if (!fields) notFound();
  const back = `/admin/catalogue/${key}/${id}`;
  return (
    <>
      <PageTitle action={<A href={`/admin/catalogue/${key}`}>Back to {r.title.toLowerCase()}</A>}>{isNew ? `New: ${r.title}` : r.title}</PageTitle>
      <Flash searchParams={searchParams} />
      {/* Keyed so a saved form is rebuilt from what's now stored. */}
      <KeepForm key={JSON.stringify(fields)} action={saveEntry} back={back} hidden={{ resource: key, id: isNew ? "" : id }} submit="Save" label={r.title} className="grid max-w-3xl gap-4">
        {fields.map((f) => (
          <Control key={f.name} f={f} fixed={!isNew && f.name === "slug"} />
        ))}
      </KeepForm>
    </>
  );
}
