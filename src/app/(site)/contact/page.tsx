import type { Metadata } from "next";
import Link from "next/link";
import { Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { site } from "@data/site";
import { HudFrame, SectionHeading } from "@/components/brand/brand";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Contact",
  description: "Reach Team Helios Racing's sales and service desk at Helios Workshop, Mysore Road, Bengaluru.",
};

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 md:px-6 md:py-16">
      <SectionHeading as="h1" eyebrow="Help" title="Contact">
        <p>For test rides, service and orders you can also use the booking pages directly; they confirm instantly.</p>
      </SectionHeading>

      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <HudFrame className="space-y-4">
          <h2 className="flex items-center gap-2 text-2xl">
            <MapPin aria-hidden="true" className="size-5 text-helios-yellow" /> Workshop
          </h2>
          <address className="not-italic leading-relaxed">
            {site.workshop.name}
            <br />
            {site.workshop.lines.map((l) => (
              <span key={l}>
                {l}
                <br />
              </span>
            ))}
          </address>
          {site.workshop.mapUrl && (
            <Button asChild variant="link">
              <a href={site.workshop.mapUrl}>Open in Maps ↗</a>
            </Button>
          )}
        </HudFrame>

        <HudFrame className="space-y-5">
          <h2 className="text-2xl">Get in touch</h2>
          <ul className="space-y-4">
            <li className="flex items-center gap-3">
              <Mail aria-hidden="true" className="size-5 shrink-0 text-helios-yellow" />
              <a href={`mailto:${site.email}`} className="underline decoration-helios-yellow underline-offset-4">
                {site.email}
              </a>
            </li>
            {site.phone && (
              <li className="flex items-center gap-3">
                <Phone aria-hidden="true" className="size-5 shrink-0 text-helios-yellow" />
                <a href={`tel:${site.phone}`}>{site.phone}</a>
              </li>
            )}
            {site.whatsapp && (
              <li className="flex items-center gap-3">
                <MessageCircle aria-hidden="true" className="size-5 shrink-0 text-helios-yellow" />
                <a href={`https://wa.me/${site.whatsapp}`} className="underline decoration-helios-yellow underline-offset-4">
                  WhatsApp us
                </a>
              </li>
            )}
          </ul>
        </HudFrame>
      </div>

      <div className="mt-12 flex flex-wrap gap-4">
        <Button asChild>
          <Link href="/test-ride">Book a test ride</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/service">Book a service</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/faq">Read the FAQs</Link>
        </Button>
      </div>
    </div>
  );
}
