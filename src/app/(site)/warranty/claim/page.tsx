import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SectionHeading } from "@/components/brand/brand";
import { ClaimForm } from "@/components/warranty/claim-form";
import { ACCEPT, UPLOAD_RULES } from "@/lib/storage/uploads";

export const metadata: Metadata = {
  title: "Raise a warranty claim",
  description: "Raise a Helios warranty claim: describe the fault, add photos, and tell us when suits you.",
};

export default function ClaimPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <SectionHeading as="h1" eyebrow="Warranty" title="Raise a claim" className="mb-6">
        <p>
          Your vehicle needs to be{" "}
          <Link href="/warranty/register" className="underline decoration-helios-yellow underline-offset-4">
            registered
          </Link>{" "}
          first. We review every claim and email you at each step.
        </p>
      </SectionHeading>
      <Suspense fallback={null}>
        <ClaimForm accept={ACCEPT.CLAIM_MEDIA} uploadHint={UPLOAD_RULES.CLAIM_MEDIA.label} />
      </Suspense>
    </div>
  );
}
