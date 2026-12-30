import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { formatIST } from "@/lib/booking/time";

/** Server-rendered building blocks for the admin panel. Plain forms: no client JS needed. */

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;
export const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
export const words = (s: string) => {
  const t = s.replace(/_/g, " ").toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};
export const when = (d: Date | null | undefined) => (d ? formatIST(d, "d MMM yyyy, h:mm a") : "—");

export async function Flash({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const ok = one(sp.ok);
  const error = one(sp.error);
  return (
    <>
      {ok && (
        <p role="status" className="mb-4 border-l-4 border-ok-green bg-carbon p-3">
          {ok}
        </p>
      )}
      {error && (
        <p role="alert" className="mb-4 border-l-4 border-gt-red-bright bg-carbon p-3">
          {error}
        </p>
      )}
    </>
  );
}

export function PageTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="font-display text-3xl font-bold uppercase italic">{children}</h1>
      {action}
    </div>
  );
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="mb-8 space-y-3">
      <h2 className="font-display text-xl font-semibold uppercase italic">{title}</h2>
      {children}
    </section>
  );
}

export function Table({ caption, head, rows, empty = "Nothing here yet." }: { caption: string; head: string[]; rows: { key: string; cells: ReactNode[] }[]; empty?: string }) {
  if (!rows.length) return <p className="text-steel">{empty}</p>;
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={caption}>
      <table className="w-full min-w-[36rem] border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="border-b border-border px-2 py-2 text-left font-semibold text-steel">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="align-top">
              {r.cells.map((c, i) => (
                <td key={i} className="border-b border-border px-2 py-2">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function A({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} prefetch={false} className="inline-block py-1 underline decoration-helios-yellow decoration-2 underline-offset-4">
      {children}
    </Link>
  );
}

const control = "w-full rounded-sm border border-input bg-black/25 px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]";

export function Text({ label, hint, className, ...props }: ComponentProps<"input"> & { label: string; hint?: string }) {
  return (
    <label className={`block space-y-1 text-sm ${className ?? ""}`}>
      <span className="font-medium">{label}</span>
      <input {...props} className={`${control} h-11`} />
      {hint && <span className="block text-steel">{hint}</span>}
    </label>
  );
}

export function Area({ label, hint, rows = 4, ...props }: ComponentProps<"textarea"> & { label: string; hint?: string }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      <textarea {...props} rows={rows} className={control} />
      {hint && <span className="block text-steel">{hint}</span>}
    </label>
  );
}

export function Choice({ label, options, hint, ...props }: ComponentProps<"select"> & { label: string; hint?: string; options: readonly (readonly [string, string])[] }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      <select {...props} className={`${control} h-11 bg-carbon`}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      {hint && <span className="block text-steel">{hint}</span>}
    </label>
  );
}

export function Check({ label, ...props }: ComponentProps<"input"> & { label: ReactNode }) {
  return (
    <label className="flex min-h-9 items-center gap-2 text-sm">
      <input type="checkbox" {...props} className="size-5 accent-[var(--primary)]" />
      <span>{label}</span>
    </label>
  );
}

/** A server-action form. `back` is where the result message is shown. */
export function ActionForm({
  action,
  back,
  hidden = {},
  children,
  submit,
  variant = "default",
  className = "space-y-3",
  label,
}: {
  action: (fd: FormData) => Promise<void>;
  back: string;
  hidden?: Record<string, string>;
  children?: ReactNode;
  submit: string;
  variant?: ComponentProps<typeof Button>["variant"];
  className?: string;
  label?: string;
}) {
  return (
    <form action={action} className={className} aria-label={label}>
      <input type="hidden" name="_back" value={back} />
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      <Button type="submit" size="sm" variant={variant}>
        {submit}
      </Button>
    </form>
  );
}
