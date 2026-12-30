import type { ReactNode } from "react";
import content from "@data/content.json";
import { site } from "@data/site";
import { providerLabel } from "@/lib/chat/provider";

/**
 * Legal page TEMPLATES (PROMPT.md §6). Razorpay asks for these pages before it
 * activates live mode. Every page is marked `reviewed: false` until the team has
 * checked it with a lawyer. Set reviewed: true to remove the
 * warning banner. Open items are listed in TODO.md.
 */
export type LegalPage = { slug: string; title: string; summary: string; reviewed: boolean; updated: string; body: ReactNode };

/** A value from data/content.json, or "to be confirmed" until the team supplies it. "-" removes the marker. */
function T({ k }: { k: keyof typeof content.legal }) {
  const { value } = content.legal[k];
  if (value) return value === "-" ? null : <>{value}</>;
  return <mark className="bg-transparent font-hud text-sm text-gt-red-bright">to be confirmed</mark>;
}

const contact = (
  <>
    {site.workshop.name}, {site.workshop.lines.join(", ")} · <a href={`mailto:${site.email}`}>{site.email}</a>
  </>
);

const chatAi = providerLabel(process.env);

export const legalPages: LegalPage[] = [
  {
    slug: "privacy",
    title: "Privacy Policy",
    summary: "What we collect, why, how long we keep it, and your rights under India's Digital Personal Data Protection Act, 2023.",
    reviewed: false,
    updated: "26 December 2026",
    body: (
      <>
        <h2>Who we are</h2>
        <p>
          This site is run by Team Helios Racing, based in Bengaluru (&ldquo;we&rdquo;).
          For the purposes of the Digital Personal Data Protection Act, 2023 (&ldquo;DPDP Act&rdquo;), the Data Fiduciary is{" "}
          <T k="legal_entity" />. Contact: {contact}.
        </p>

        <h2>What we collect, and why</h2>
        <p>We only ask for what each task needs. We never ask for Aadhaar, PAN, bank account, card or driving-licence numbers.</p>
        <ul>
          <li>
            <strong>Test rides:</strong> name, phone, email, riding experience, and your confirmation that you are 18+ and hold a
            valid licence. We check your licence in person; we don&rsquo;t store a copy.
          </li>
          <li>
            <strong>Service and warranty:</strong> name, phone, email, vehicle VIN, purchase date, your invoice, a description of
            the issue and any photos you upload. We strip location and camera data (EXIF) from photos. If a video would help, we may ask you to send one on WhatsApp.
          </li>
          <li>
            <strong>Orders and quotes:</strong> name, phone, email, delivery address and pincode, and what you ordered. Card, UPI
            and netbanking details go straight to Razorpay; we never see or store them.
          </li>
          <li>
            <strong>Finance and sales enquiries:</strong> name, phone, email, the option and configuration you&rsquo;re interested
            in. Documents a lender may need are listed on the site but never collected here.
          </li>
          <li>
            <strong>Chat assistant:</strong> what you type, and the assistant&rsquo;s replies. We delete transcripts after 30
            days. When the assistant runs on AI, your messages are processed by {chatAi}&rsquo;s AI, outside India, and may be
            retained by them. Don&rsquo;t share card, Aadhaar, PAN or password details in the chat.
          </li>
          <li>
            <strong>Account (optional):</strong> your email address, used to send sign-in links.
          </li>
          <li>
            <strong>Technical data:</strong> IP address (hashed where possible) for rate limiting and security; essential cookies
            for your cart and sign-in. We don&rsquo;t use advertising or tracking cookies.
          </li>
        </ul>

        <h2>Consent</h2>
        <p>
          Each form asks for your consent to use the details for that purpose. You can withdraw consent at any time by emailing
          us. Withdrawing doesn&rsquo;t affect anything we already did with your consent, but we may not be able to complete an
          open booking or order without the details.
        </p>

        <h2>Who we share it with</h2>
        <p>We use these service providers (Data Processors) only to run the site. Some of them process data outside India.</p>
        <ul>
          <li>Vercel (hosting) and Neon (database)</li>
          <li>Resend (transactional email)</li>
          <li>Razorpay (payments)</li>
          <li>
            {chatAi} (only while the chat assistant runs on AI). It receives what you type in the chat, including any order
            number, email or phone number you give for a lookup, and the answers we look up. It doesn&rsquo;t receive names,
            addresses or contact details from our records.
          </li>
          <li>
            Supabase or Cloudflare (private file storage for uploads) <T k="storage_provider" />
          </li>
          <li>Couriers, for delivery address and phone only <T k="couriers" /></li>
        </ul>
        <p>We don&rsquo;t sell personal data and we don&rsquo;t share it for marketing.</p>

        <h2>How long we keep it</h2>
        <ul>
          <li>Chat transcripts: 30 days on our side. {chatAi} may keep messages for a time under its own policy.</li>
          <li>
            Bookings, enquiries and quotes: <T k="retention_bookings" />.
          </li>
          <li>
            Orders and invoices: as long as tax and accounting law requires <T k="retention_orders" />.
          </li>
          <li>Warranty registrations: for the warranty period plus <T k="retention_warranty" />.</li>
        </ul>

        <h2>Your rights</h2>
        <p>Under the DPDP Act you can ask us to:</p>
        <ul>
          <li>tell you what personal data we hold about you and how we use it;</li>
          <li>correct, complete, update or erase it;</li>
          <li>nominate someone to act for you if you die or become unable to;</li>
          <li>and you can raise a grievance with us, and then with the Data Protection Board of India.</li>
        </ul>
        <p>
          Grievance Officer: <T k="grievance_officer" />. We aim to reply within{" "}
          <T k="grievance_reply_time" />.
        </p>

        <h2>Children</h2>
        <p>
          Test rides are for people aged 18 and over. We don&rsquo;t knowingly collect personal data from children; if you
          believe we have, contact us and we&rsquo;ll delete it.
        </p>

        <h2>Security</h2>
        <p>
          Data is encrypted in transit, uploads are stored privately and served only through short-lived links, and staff access
          is limited by role and logged.
        </p>

        <h2>Changes</h2>
        <p>We&rsquo;ll update the date at the top when this policy changes. Each consent records which version you agreed to.</p>
      </>
    ),
  },
  {
    slug: "terms",
    title: "Terms of Use",
    summary: "The rules for using this site, booking rides and services, and buying from Team Helios Racing.",
    reviewed: false,
    updated: "30 November 2026",
    body: (
      <>
        <h2>Concept demo</h2>
        <p>
          While the &ldquo;Concept demo&rdquo; banner is showing, nothing on this site is a real offer: no vehicles, parts or
          services are sold, payments run in test mode and bookings are not honoured. Anything shown as &ldquo;TBC&rdquo; or &ldquo;to be
          confirmed&rdquo; has not been decided or published yet.
        </p>

        <h2>Using the site</h2>
        <p>
          Don&rsquo;t misuse the site: no automated scraping, attempts to break security, or abuse of the chat assistant. We may
          limit or block access that looks like abuse.
        </p>

        <h2>Prices and information</h2>
        <p>
          Prices are in Indian rupees <T k="gst_status" />. We try to keep
          specifications, stock and lead times accurate but they can change; your order confirmation is what counts.
        </p>

        <h2>Test rides</h2>
        <p>
          Riders must be 18 or over and show a valid driving licence on arrival. Rides take place on a supervised track after a
          safety briefing, with a helmet and safety gear provided, and you sign a waiver on site. We may refuse or stop a ride
          for safety reasons. <T k="waiver" />
        </p>

        <h2>Service and warranty</h2>
        <p>
          Estimates are indicative; work priced &ldquo;on inspection&rdquo; is quoted before we start. Warranty cover is set out
          on the Warranty page; a claim is decided after inspection.
        </p>

        <h2>Orders</h2>
        <p>
          An order is accepted when we confirm it. Pre-orders and made-to-order parts show a lead time, which is an estimate.
          See the Refunds and Shipping pages for cancellations and delivery.
        </p>

        <h2>Chat assistant</h2>
        <p>
          The assistant answers from our published information and can make mistakes. It can&rsquo;t book anything without your
          confirmation, and it doesn&rsquo;t give financial advice. If in doubt, ask a person.
        </p>

        <h2>Liability</h2>
        <p>
          <T k="liability" />
        </p>

        <h2>Contact</h2>
        <p>{contact}</p>
      </>
    ),
  },
  {
    slug: "refunds",
    title: "Refunds & Cancellations",
    summary: "How to cancel bookings and orders, and when refunds are made.",
    reviewed: false,
    updated: "30 November 2026",
    body: (
      <>
        <h2>Test rides and service bookings</h2>
        <p>
          You can reschedule or cancel from the link in your confirmation email or from your account, up to{" "}
          <T k="booking_cancel_cutoff" />. Bookings are free, so there is nothing to refund.
        </p>

        <h2>Orders</h2>
        <ul>
          <li>You can cancel an order online until it ships. Once it has shipped, contact us.</li>
          <li>
            Refunds go back to the original payment method through Razorpay. Banks usually take{" "}
            <T k="refund_time" /> to show them.
          </li>
          <li>
            Made-to-order and custom (quoted) parts can&rsquo;t be cancelled once production starts{" "}
            <T k="custom_part_cancel_rule" />.
          </li>
          <li>
            Returns of unused parts: <T k="return_policy" />.
          </li>
          <li>Faulty or wrong items: contact us within <T k="fault_report_window" /> and we&rsquo;ll repair, replace or refund.</li>
        </ul>

        <h2>Pre-orders</h2>
        <p>
          &ldquo;Pay now&rdquo; pre-orders can be cancelled for a full refund until the part ships. &ldquo;Pay on
          confirmation&rdquo; pre-orders aren&rsquo;t charged until we confirm availability.
        </p>

        <h2>Contact</h2>
        <p>{contact}</p>
      </>
    ),
  },
  {
    slug: "shipping",
    title: "Shipping & Delivery",
    summary: "Where we deliver, how long it takes, and workshop pickup.",
    reviewed: false,
    updated: "30 November 2026",
    body: (
      <>
        <h2>Pickup at the workshop</h2>
        <p>
          Free. We&rsquo;ll email you when your order is ready to collect from {site.workshop.name}, {site.workshop.lines.join(", ")}.
          Bring your order number. <T k="pickup_hours" />
        </p>

        <h2>Delivery</h2>
        <ul>
          <li>
            We deliver within India <T k="delivery_area" />.
          </li>
          <li>
            Checkout shows an estimate for your pincode. In-stock parts usually ship within <T k="dispatch_time" />;
            made-to-order parts show their lead time on the product page.
          </li>
          <li>
            Delivery charges: <T k="delivery_charges" />.
          </li>
          <li>You&rsquo;ll get the courier name and a tracking link by email when your order ships, and on the Track order page.</li>
        </ul>

        <h2>Problems with delivery</h2>
        <p>
          If a parcel arrives damaged, photograph it before opening and contact us within <T k="damage_report_window" />.
        </p>

        <h2>Contact</h2>
        <p>{contact}</p>
      </>
    ),
  },
];

export function getLegalPage(slug: string) {
  return legalPages.find((p) => p.slug === slug);
}
