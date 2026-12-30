"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "cn";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { VIEW_LABEL, imageLabel, smallSrc, type GalleryImage } from "@/lib/gallery";

const SWIPE_PX = 40;
/** The exact background of the CAD screenshots (see scripts/photos.mts), so no edge shows around them. */
const CAD_PANEL = "bg-[#fefefe]";

/**
 * A set of separate pictures of one variant: main image, arrows, swipe, thumbnails
 * (dots on phones) and a lightbox. No autoplay. Images other than the one shown
 * aren't requested until asked for. Give it key={slug} so it resets per variant.
 */
export function VariantGallery({ name, images, className }: { name: string; images: GalleryImage[]; className?: string }) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const n = images.length;
  if (!n) return null;
  const i = Math.min(index, n - 1);
  const img = images[i];
  const many = n > 1;
  const go = (to: number) => setIndex((to + n) % n);
  const nameOf = (g: GalleryImage, k: number) => `Show image ${k + 1}${g.kind === "cad" ? " (CAD)" : ""}${g.view ? `: ${VIEW_LABEL[g.view]} view` : ""}`;

  const caption = (
    <div className="flex min-h-14 items-center justify-between gap-2 border-t border-graphite bg-carbon px-2 py-1.5">
      {many && <Arrow label="Previous image" onClick={() => go(i - 1)} icon={<ChevronLeft aria-hidden="true" />} />}
      <p className="flex flex-1 flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
        <span className="hud-label border border-helios-yellow px-2 py-0.5 text-helios-yellow">{imageLabel(img)}</span>
        {(img.view || many) && (
          <span className="hud-label text-steel">
            {img.view && `${VIEW_LABEL[img.view]} view`}
            {img.view && many && " · "}
            {many && `${i + 1} / ${n}`}
          </span>
        )}
      </p>
      {many && <Arrow label="Next image" onClick={() => go(i + 1)} icon={<ChevronRight aria-hidden="true" />} />}
    </div>
  );

  return (
    <section
      aria-label={`${name} images`}
      aria-roledescription={many ? "carousel" : undefined}
      className={cn("min-w-0", className)}
      // Also catches keys from the lightbox: React events bubble out of portals.
      onKeyDown={(e) => {
        if (!many) return;
        const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: n - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        go(to);
      }}
    >
      <div className="border border-graphite">
        <Stage image={img} onSwipe={many ? (d) => go(i + d) : undefined} onActivate={(from) => {
            opener.current = from;
            setOpen(true);
          }} />
        {caption}
      </div>

      {many && (
        <>
          <p role="status" className="sr-only">
            Image {i + 1} of {n}: {img.alt}
          </p>
          <ul aria-label="Thumbnails" className="mt-3 hidden flex-wrap gap-2 sm:flex">
            {images.map((g, k) => (
              <li key={g.file}>
                <button
                  type="button"
                  onClick={() => go(k)}
                  aria-label={nameOf(g, k)}
                  aria-current={k === i ? "true" : undefined}
                  className={cn("block h-16 w-24 border-2 bg-white", k === i ? "border-helios-yellow" : "border-graphite opacity-70 hover:opacity-100")}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized by npm run photos */}
                  <img src={smallSrc(g.file)} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" />
                </button>
              </li>
            ))}
          </ul>
          <ul aria-label="Choose image" className="mt-2 flex flex-wrap justify-center gap-1 sm:hidden">
            {images.map((g, k) => (
              <li key={g.file}>
                <button type="button" onClick={() => go(k)} aria-label={nameOf(g, k)} aria-current={k === i ? "true" : undefined} className="grid size-8 place-items-center">
                  <span aria-hidden="true" className={cn("size-2.5 rounded-full", k === i ? "bg-helios-yellow" : "bg-steel-line")} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          // No DialogTrigger here, so hand focus back to the picture ourselves.
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            opener.current?.focus();
          }}
          className="max-h-[calc(100dvh-1rem)] max-w-[calc(100%-1rem)] overflow-y-auto pt-12 sm:max-w-6xl">
          <DialogTitle>{name} images</DialogTitle>
          <DialogDescription className="sr-only">Larger view. {many ? "Use the arrow keys or swipe to change image." : ""}</DialogDescription>
          <div className="min-w-0 border border-graphite">
            <Stage image={img} large onSwipe={many ? (d) => go(i + d) : undefined} />
            {caption}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Arrow({ label, onClick, icon }: { label: string; onClick: () => void; icon: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="grid size-11 shrink-0 place-items-center border border-graphite hover:border-helios-yellow hover:text-helios-yellow">
      {icon}
    </button>
  );
}

/** The big picture, over a tiny blurred copy of itself until it has loaded. */
function Stage({
  image,
  large = false,
  onSwipe,
  onActivate,
}: {
  image: GalleryImage;
  large?: boolean;
  onSwipe?: (direction: 1 | -1) => void;
  onActivate?: (from: HTMLElement) => void;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const picture = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized by npm run photos */}
      <img
        key={image.file}
        src={image.file}
        srcSet={smallSrc(image.file) !== image.file ? `${smallSrc(image.file)} 800w, ${image.file} 1600w` : undefined}
        sizes={large ? "(min-width: 1152px) 1120px, 100vw" : "(min-width: 1024px) 60vw, 100vw"}
        alt={image.alt}
        draggable={false}
        decoding="async"
        className="h-full w-full object-contain"
      />
    </>
  );

  return (
    <div
      data-gallery-stage
      className={cn("aspect-[16/10] touch-pan-y select-none bg-white bg-contain bg-center bg-no-repeat", large && "max-h-[70dvh] w-full", image.kind === "cad" && CAD_PANEL)}
      style={image.blur ? { backgroundImage: `url("${image.blur}")` } : undefined}
      onPointerDown={(e) => {
        swiped.current = false;
        start.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerCancel={() => (start.current = null)}
      onPointerUp={(e) => {
        const from = start.current;
        start.current = null;
        if (!from || !onSwipe) return;
        const dx = e.clientX - from.x;
        if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(e.clientY - from.y)) return;
        swiped.current = true;
        onSwipe(dx < 0 ? 1 : -1);
      }}
    >
      {onActivate ? (
        // A swipe ends with a click; only a real tap or Enter opens the lightbox.
        <button type="button" className="block h-full w-full cursor-zoom-in focus-visible:-outline-offset-4 focus-visible:outline-asphalt" onClick={(e) => !swiped.current && onActivate(e.currentTarget)}>
          {picture}
          <span className="sr-only">(open larger view)</span>
        </button>
      ) : (
        picture
      )}
    </div>
  );
}
