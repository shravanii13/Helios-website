import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Hazard, HudFrame, HudLabel, Price, SectionHeading } from "@/components/brand/brand";
import { SpecStat } from "@/components/brand/spec-stat";
import { DemoForm } from "./demo-form";

export const metadata: Metadata = {
  title: "Styleguide",
  robots: { index: false, follow: false },
};

const colours = [
  { token: "--helios-yellow", hex: "#F5D000", use: "Primary accent, CTAs. Asphalt text on it (13:1). Never as text on bone/white." },
  { token: "--asphalt", hex: "#0B0B0B", use: "Page background" },
  { token: "--carbon", hex: "#151515", use: "Cards, raised surfaces" },
  { token: "--graphite", hex: "#262626", use: "Decorative borders, dividers" },
  { token: "--bone", hex: "#F3F1EA", use: "Text on dark (17:1), light cards" },
  { token: "--gt-red", hex: "#D22B2B", use: "Fills only: sale, alerts. Bone text on it (4.5:1)" },
  { token: "--steel", hex: "#A8A59C", use: "Secondary text (8.3:1 on asphalt)" },
  { token: "--steel-line", hex: "#6B6860", use: "Form-control borders (3.5:1, WCAG 1.4.11)" },
  { token: "--gt-red-bright", hex: "#F0605A", use: "Red text on dark: errors (6.1:1)" },
];

function Block({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-6 border-t border-graphite pt-10">
      <h2 id={id} className="text-3xl">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function StyleguidePage() {
  return (
    <div className="mx-auto max-w-6xl space-y-14 px-4 py-12 md:px-6">
      <SectionHeading as="h1" eyebrow="Design system · noindex" title="Styleguide">
        <p>THR tokens, type, motifs and form controls. Everything on the site is built from these pieces.</p>
      </SectionHeading>

      <Block id="sg-colour" title="Colour">
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {colours.map((c) => (
            <li key={c.token} className="flex gap-4 border border-graphite bg-carbon p-4">
              <span aria-hidden="true" className="size-14 shrink-0 border border-graphite" style={{ background: c.hex }} />
              <span className="space-y-1">
                <span className="block font-hud text-sm">{c.token}</span>
                <span className="block font-hud text-xs text-steel">{c.hex}</span>
                <span className="block text-sm text-steel">{c.use}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="surface-bone grid gap-3 p-6 sm:grid-cols-2">
          <p className="font-semibold">Bone surface: asphalt text, asphalt focus ring, no yellow text.</p>
          <div className="flex flex-wrap gap-3">
            <Button>Primary on bone</Button>
            <Button variant="outline">Outline on bone</Button>
          </div>
        </div>
      </Block>

      <Block id="sg-type" title="Type">
        <div className="space-y-4">
          <p className="hud-label text-steel">Barlow Condensed 800 italic · headings and prices</p>
          <p className="font-display-x text-7xl leading-none">Helios Mining</p>
          <h3 className="text-4xl">Section heading (h3)</h3>
          <p className="hud-label text-steel">Chakra Petch · specs, HUD labels, part numbers</p>
          <p className="font-hud text-2xl">THR-PT-001 · 48 V · TBC</p>
          <p className="hud-label text-steel">Inter · body</p>
          <p className="max-w-prose text-lg">
            Body copy in Inter. Comfortable line length, 16px minimum, generous leading. Indian number grouping for money: the
            prices below use the ₹ glyph from a one-character subset because Barlow has none.
          </p>
          <div className="flex flex-wrap items-end gap-8">
            <Price paise={12345600} size="lg" />
            <Price paise={45000000} from size="md" />
            <Price paise={59950} size="sm" />
            <Price paise={null} size="sm" />
          </div>
        </div>
      </Block>

      <Block id="sg-buttons" title="Buttons">
        <div className="flex flex-wrap items-center gap-5">
          <Button size="lg">Book a test ride</Button>
          <Button>Primary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="destructive">Cancel booking</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="link">Text link</Button>
          <Button size="sm">Small</Button>
          <Button disabled>Disabled</Button>
        </div>
        <p className="text-sm text-steel">
          Skewed shapes sit on a pseudo-element, so labels stay upright and the focus ring follows the 12° skew. Tab through
          to check.
        </p>
      </Block>

      <Block id="sg-motifs" title="Motifs">
        <div className="grid gap-6 md:grid-cols-3">
          <HudFrame className="space-y-2">
            <HudLabel>HUD frame</HudLabel>
            <p>Thin corner brackets for panels, stats and the 3D viewer.</p>
          </HudFrame>
          <div className="space-y-3">
            <HudLabel>Hazard dividers</HudLabel>
            <Hazard />
            <Hazard thin />
          </div>
          <div className="space-y-2">
            <HudLabel>Skew mask</HudLabel>
            <div className="skew-mask grid h-28 place-items-center bg-gradient-to-br from-helios-yellow to-gt-red">
              <span className="font-display-x text-3xl text-asphalt">Image mask</span>
            </div>
          </div>
        </div>
      </Block>

      <Block id="sg-data" title="Data display">
        <div className="flex flex-wrap items-center gap-4">
          <Badge>Badge</Badge>
          <Badge variant="secondary">In stock</Badge>
          <Badge variant="destructive">Sale</Badge>
        </div>
        <dl className="grid max-w-2xl grid-cols-2 gap-6 sm:grid-cols-4">
          {[
            { key: "a", label: "Peak power", value: "10", unit: "kW" },
            { key: "b", label: "Battery", value: "4.5", unit: "kWh" },
            { key: "c", label: "Top speed", value: "55", unit: "km/h" },
            { key: "d", label: "Kerb weight", value: null, unit: "kg" },
          ].map((s) => (
            <div key={s.key}>
              <dt className="sr-only">{s.label}</dt>
              <dd>
                <SpecStat spec={s} />
              </dd>
            </div>
          ))}
        </dl>
      </Block>

      <Block id="sg-forms" title="Forms">
        <p className="max-w-prose text-steel">
          Calm by design: no motion, 44px targets, labels always visible, errors in words (not colour alone), consent never
          pre-ticked.
        </p>
        <DemoForm />
      </Block>
    </div>
  );
}
