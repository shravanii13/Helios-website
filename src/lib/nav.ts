export type NavLink = { href: string; label: string; description?: string };
export type NavItem = NavLink | { label: string; children: NavLink[] };

/** Main navigation (PROMPT.md §6). The cart and account icons sit beside it. */
export const mainNav: NavItem[] = [
  {
    label: "Vehicle",
    children: [
      { href: "/vehicles", label: "Overview", description: "See the vehicle in 3D" },
      { href: "/vehicles/variants", label: "Variants", description: "Compare side by side" },
      { href: "/vehicles/specs", label: "Specs", description: "Full spec sheet" },
      { href: "/vehicles/configure", label: "Configure", description: "Build yours" },
    ],
  },
  { href: "/test-ride", label: "Test Ride" },
  { href: "/shop", label: "Shop" },
  { href: "/parts", label: "Parts" },
  {
    label: "Service & Warranty",
    children: [
      { href: "/service", label: "Book a service", description: "Pick a slot at the workshop" },
      { href: "/warranty", label: "Warranty cover", description: "What's covered and for how long" },
      { href: "/warranty/register", label: "Register your vehicle" },
      { href: "/warranty/status", label: "Check warranty status" },
      { href: "/warranty/claim", label: "Raise a claim" },
    ],
  },
  { href: "/finance", label: "Finance" },
];

export const footerNav: { title: string; links: NavLink[] }[] = [
  {
    title: "Vehicle",
    links: [
      { href: "/vehicles", label: "Overview" },
      { href: "/vehicles/variants", label: "Variants" },
      { href: "/vehicles/specs", label: "Specifications" },
      { href: "/vehicles/configure", label: "Configure" },
    ],
  },
  {
    title: "Own a Helios",
    links: [
      { href: "/test-ride", label: "Book a test ride" },
      { href: "/service", label: "Book a service" },
      { href: "/warranty", label: "Warranty" },
      { href: "/finance", label: "Finance" },
    ],
  },
  {
    title: "Parts & orders",
    links: [
      { href: "/shop", label: "Shop" },
      { href: "/parts", label: "Find a part" },
      { href: "/parts/quote", label: "Request a quote" },
      { href: "/orders/track", label: "Track an order" },
    ],
  },
  {
    title: "Help",
    links: [
      { href: "/faq", label: "FAQs" },
      { href: "/contact", label: "Contact" },
      { href: "/account", label: "Your account" },
    ],
  },
];

export const legalNav: NavLink[] = [
  { href: "/legal/privacy", label: "Privacy" },
  { href: "/legal/terms", label: "Terms" },
  { href: "/legal/refunds", label: "Refunds & cancellations" },
  { href: "/legal/shipping", label: "Shipping & delivery" },
];

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
