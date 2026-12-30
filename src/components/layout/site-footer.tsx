import Link from "next/link";
import { site } from "@data/site";
import { footerNav, legalNav } from "@/lib/nav";
import { Hazard } from "@/components/brand/brand";


export function SiteFooter() {
  return (
    // Pure black, so the 20-years logo (black background) shows no box edge.
    <footer className="mt-auto border-t border-graphite bg-black">
      <Hazard />
      <div className="mx-auto grid max-w-7xl gap-12 px-4 py-14 md:px-6 lg:grid-cols-[1.2fr_2fr]">
        {/* Brand block */}
        <div className="space-y-6">
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized static asset */}
            <img src="/brand/thr-bull-192.webp" alt="Team Helios Racing bull logo" width={192} height={141} loading="lazy" className="h-16 w-auto" />
            <div>
              <p className="font-display text-2xl font-extrabold italic uppercase leading-none">Team Helios Racing</p>
              <p className="hud-label mt-1 text-helios-yellow">Sales &amp; Service</p>
            </div>
          </div>

          

          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized by npm run brand */}
            <img src="/brand/20y-400.webp" alt="20 years of Team Helios" width={400} height={157} loading="lazy" className="h-14 w-auto" />
            <p className="hud-label leading-relaxed text-bone">
              20 Years of Helios
              <br />
              <span className="text-steel">2006–2026</span>
            </p>
          </div>

          <address className="not-italic text-sm leading-relaxed text-steel">
            <span className="hud-label mb-1 block text-bone">Workshop</span>
            {site.workshop.name}
            <br />
            {site.workshop.lines.join(", ")}
            <br />
            <a href={`mailto:${site.email}`} className="text-bone underline decoration-graphite underline-offset-4 hover:decoration-helios-yellow">
              {site.email}
            </a>
          </address>

          {site.mainSiteUrl && (
            <p className="text-sm">
              <a href={site.mainSiteUrl} className="font-display font-semibold uppercase tracking-[0.08em] text-bone underline decoration-helios-yellow underline-offset-4">
                Visit the Team Helios Racing site ↗
              </a>
            </p>
          )}
        </div>

        {/* Link columns */}
        <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-4">
          {footerNav.map((col) => (
            <div key={col.title}>
              <h2 className="hud-label mb-3 text-steel not-italic">{col.title}</h2>
              <ul className="space-y-1">
                {col.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="inline-flex min-h-9 items-center text-sm text-bone/90 hover:text-helios-yellow">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      <div className="border-t border-graphite">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 text-xs text-steel md:flex-row md:items-center md:justify-between md:px-6">
          <ul className="flex flex-wrap gap-x-5 gap-y-1" aria-label="Legal">
            {legalNav.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="inline-flex min-h-9 items-center hover:text-bone">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-4">
            <p>© 2026 Team Helios Racing. All rights reserved.</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
