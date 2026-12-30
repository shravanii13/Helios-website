import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { SectionHeading } from "@/components/brand/brand";
import { RegisterForm } from "@/components/warranty/register-form";
import { db } from "@/lib/db";
import { ACCEPT, UPLOAD_RULES } from "@/lib/storage/uploads";

export const metadata: Metadata = {
  title: "Register your vehicle",
  description: "Register your Helios for warranty with its VIN, purchase date and invoice.",
};

async function getVariants() {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  return db.variant.findMany({ where: { active: true }, select: { slug: true, name: true }, orderBy: { sort: "asc" } });
}

export default async function RegisterPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-10 md:px-6 md:pt-14">
      <SectionHeading as="h1" eyebrow="Warranty" title="Register your vehicle" className="mb-10">
        <p>Takes two minutes. You&rsquo;ll need the VIN, the purchase date and a copy of the invoice.</p>
      </SectionHeading>
      <RegisterForm variants={await getVariants()} accept={ACCEPT.INVOICE} uploadHint={UPLOAD_RULES.INVOICE.label} />
    </div>
  );
}
