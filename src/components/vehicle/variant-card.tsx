import Link from "next/link";
import { cn } from "cn";
import { Price } from "@/components/brand/brand";
import { HeliosWordmark } from "@/components/brand/helios-wordmark";
import { SpecStat } from "@/components/brand/spec-stat";
import type { SpecValue } from "@/lib/catalogue/queries";
import { gstNote } from "@/lib/money";
import { imageLabel, smallSrc, type GalleryImage } from "@/lib/gallery";

export type VariantSummary = {
  slug: string;
  name: string;
  tagline: string;
  basePricePaise: number | null;
  priceConfirmed: boolean;
  gstIncluded: boolean | null;
  gallery: GalleryImage[];
  headline: SpecValue[];
};

/** Variant card: name, tagline, image (or placeholder), four headline specs, "from" price. */
export function VariantCard({
  v,
  href,
  headingLevel = "h3",
  showImage = false,
  children,
  className,
}: {
  v: VariantSummary;
  href?: string;
  headingLevel?: "h2" | "h3";
  showImage?: boolean;
  children?: React.ReactNode;
  className?: string;
}) {
  const H = headingLevel;
  const image = v.gallery[0];
  return (
    <article
      id={v.slug}
      className={cn(
        "group relative flex scroll-mt-28 flex-col border border-graphite bg-carbon transition-colors hover:border-helios-yellow/60",
        className,
      )}
    >
      {showImage && image && (
        <figure className="mx-6 mt-6">
          {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized by npm run photos */}
          <img src={smallSrc(image.file)} alt={image.alt} className="aspect-[16/10] w-full bg-white object-contain" loading="lazy" />
          <figcaption className="hud-label mt-2 text-steel">{imageLabel(image)}</figcaption>
        </figure>
      )}
      {showImage && !image && (
        <div className="skew-mask relative mx-6 mt-6 aspect-[16/9] overflow-hidden bg-graphite/50">
          <div className="grid h-full place-items-center">
            <HeliosWordmark className="text-5xl" />
            <span className="sr-only">Photo coming soon</span>
          </div>
        </div>
      )}
      <div className="flex flex-1 flex-col p-6">
        <div className="flex items-start justify-between gap-3">
          <H className="text-3xl">
            {href ? (
              <Link href={href} className="after:absolute after:inset-0">
                {v.name}
              </Link>
            ) : (
              v.name
            )}
          </H>
        </div>
        <p className="mt-2 text-sm text-steel">{v.tagline}</p>
        <dl className="mt-6 grid grid-cols-2 gap-4">
          {v.headline.map((s) => (
            <div key={s.key}>
              <dt className="sr-only">{s.label}</dt>
              <dd>
                <SpecStat spec={s} />
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-auto pt-6">
          <Price paise={v.basePricePaise} from lakh size="md" note={gstNote(v.gstIncluded)} />
        </div>
        {children && <div className="relative z-10 mt-5 flex flex-wrap gap-3">{children}</div>}
      </div>
    </article>
  );
}
