import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/brand/brand";
import { getFaqs } from "@/lib/catalogue/queries";

export const metadata: Metadata = {
  title: "FAQs",
  description: "Answers about Helios, test rides, service, warranty, parts, orders and finance from Team Helios Racing.",
};

export default async function FaqPage() {
  const faqs = await getFaqs();
  const categories = [...new Set(faqs.map((f) => f.category))];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs
      .map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 md:px-6 md:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <SectionHeading as="h1" eyebrow="Help" title="Frequently asked questions">
        <p>Can&rsquo;t find your answer? Ask the chat assistant or get in touch.</p>
      </SectionHeading>

      <nav aria-label="FAQ categories" className="mt-8">
        <ul className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <li key={c}>
              <a href={`#cat-${c.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`} className="hud-label inline-flex min-h-9 items-center border border-graphite px-3 hover:border-helios-yellow">
                {c}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {categories.map((c) => (
        <section key={c} aria-labelledby={`cat-${c.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`} className="mt-12">
          <h2 id={`cat-${c.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`} className="text-3xl">
            {c}
          </h2>
          <dl className="mt-4 divide-y divide-graphite border-y border-graphite">
            {faqs
              .filter((f) => f.category === c)
              .map((f) => (
                <div key={f.slug} id={f.slug} className="scroll-mt-28 py-5 target:bg-carbon target:px-4">
                  <dt className="font-display text-xl font-semibold uppercase tracking-[0.04em]">{f.question}</dt>
                  <dd className="mt-2 text-steel">
                    {f.answer}
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      ))}

      <div className="mt-14 flex flex-wrap gap-4">
        <Button asChild>
          <Link href="/contact">Contact the team</Link>
        </Button>
      </div>
    </div>
  );
}
