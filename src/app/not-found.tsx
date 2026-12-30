import Link from "next/link";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { Button } from "@/components/ui/button";
import { Hazard } from "@/components/brand/brand";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <div className="mx-auto max-w-3xl px-4 py-20 text-center md:px-6">
          <p className="hud-label text-helios-yellow">Error 404 · off track</p>
          <h1 className="mt-4 text-6xl md:text-8xl">Wrong turn</h1>
          <p className="mx-auto mt-6 max-w-md text-steel">
            We couldn&rsquo;t find that page. It may have moved, or it may not be built yet.
          </p>
          <Hazard className="mx-auto mt-10 max-w-xs" />
          <div className="mt-10 flex flex-wrap justify-center gap-4">
            <Button asChild>
              <Link href="/">Back to start</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/faq">Help &amp; FAQs</Link>
            </Button>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
