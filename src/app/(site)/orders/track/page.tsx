import type { Metadata } from "next";
import { SectionHeading } from "@/components/brand/brand";
import { TrackForm } from "@/components/shop/track-form";

export const metadata: Metadata = {
  title: "Track an order",
  description: "Track a Team Helios Racing parts or merchandise order with your order number and the email or phone you used.",
};

export default function TrackPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <SectionHeading as="h1" eyebrow="Parts & orders" title="Track an order" className="mb-10">
        <p>See where your order is: placed, confirmed, being made, shipped (with the courier&rsquo;s tracking link) or delivered.</p>
      </SectionHeading>
      <TrackForm />
    </div>
  );
}
