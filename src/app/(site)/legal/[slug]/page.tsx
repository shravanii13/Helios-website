import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { SectionHeading } from "@/components/brand/brand";
import { getLegalPage, legalPages } from "@/content/legal";

export function generateStaticParams() {
  return legalPages.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/legal/[slug]">): Promise<Metadata> {
  const page = getLegalPage((await params).slug);
  return page ? { title: page.title, description: page.summary } : {};
}

export default async function LegalPage({ params }: PageProps<"/legal/[slug]">) {
  const page = getLegalPage((await params).slug);
  if (!page) notFound();

  return (
    <article className="mx-auto max-w-3xl px-4 py-12 md:px-6 md:py-16">
      <SectionHeading as="h1" eyebrow="Legal" title={page.title}>
        <p>{page.summary}</p>
      </SectionHeading>
      <p className="hud-label mt-4 text-steel">Last updated {page.updated}</p>

      {!page.reviewed && (
        <div role="note" className="mt-8 flex gap-3 border-l-4 border-gt-red-bright bg-carbon p-4 text-sm">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-gt-red-bright" />
          <p>
            <strong>Template, not yet reviewed.</strong> Team Helios Racing must have this text reviewed by a lawyer before the site takes
            real orders. Details marked &ldquo;to be confirmed&rdquo; are still open.
          </p>
        </div>
      )}

      <div className="legal-prose mt-10">{page.body}</div>
    </article>
  );
}
