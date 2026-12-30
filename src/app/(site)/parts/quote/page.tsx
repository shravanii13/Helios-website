import type { Metadata } from "next";
import { SectionHeading } from "@/components/brand/brand";
import { QuoteForm } from "@/components/shop/quote-form";
import { ACCEPT, UPLOAD_RULES } from "@/lib/storage/uploads";

export const metadata: Metadata = {
  title: "Request a quote",
  description: "Bulk or custom Helios parts: list what you need, add drawings, and get a quote you can accept and pay online.",
};

export default function QuotePage() {
  return (
    <div className="mx-auto max-w-4xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <SectionHeading as="h1" eyebrow="Parts & orders" title="Request a quote" className="mb-10">
        <p>For bulk orders and custom or made-to-order parts. We reply with a quote you can accept and pay online.</p>
      </SectionHeading>
      <QuoteForm accept={ACCEPT.RFQ_DRAWING} uploadHint={UPLOAD_RULES.RFQ_DRAWING.label} />
    </div>
  );
}

