import type { Metadata } from "next";
import { Suspense } from "react";
import { SectionHeading } from "@/components/brand/brand";
import { StatusForm } from "@/components/warranty/status-form";

export const metadata: Metadata = {
  title: "Check warranty status",
  description: "Check your Helios warranty cover per component with your VIN and registered phone number.",
};

export default function StatusPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <SectionHeading as="h1" eyebrow="Warranty" title="Check your cover" className="mb-10">
        <p>Enter the VIN and the mobile number you registered with. Both must match.</p>
      </SectionHeading>
      <Suspense fallback={null}>
        <StatusForm />
      </Suspense>
    </div>
  );
}
