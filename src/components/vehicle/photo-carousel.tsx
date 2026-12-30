"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "cn";
import type { ImageRef } from "@/lib/catalogue/queries";

/**
 * Accessible photo carousel (fallback while no GLB exists). No autoplay; buttons
 * and arrow keys move between slides; the current slide is announced politely.
 */
export function PhotoCarousel({ images, className }: { images: ImageRef[]; className?: string }) {
  const [i, setI] = useState(0);
  const n = images.length;
  const go = (d: number) => setI((x) => (x + d + n) % n);
  const img = images[i];
  const small = img.src.replace(/-1600\.webp$/, "-800.webp");

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Helios photos"
      className={cn("relative h-full w-full overflow-hidden bg-carbon", className)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") go(-1);
        if (e.key === "ArrowRight") go(1);
      }}
    >
      <div aria-live="polite" className="h-full">
        <figure role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${n}`} className="h-full">
          {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized by npm run photos */}
          <img
            src={img.src}
            srcSet={small !== img.src ? `${small} 800w, ${img.src} 1600w` : undefined}
            sizes="(min-width: 1024px) 50vw, 100vw"
            alt={img.alt}
            className="h-full w-full object-cover"
          />
        </figure>
      </div>
      {n > 1 && (
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/70 to-transparent p-3">
          <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className="grid size-11 place-items-center bg-asphalt/80 text-bone hover:text-helios-yellow">
            <ChevronLeft aria-hidden="true" />
          </button>
          <p className="hud-label text-bone">
            {i + 1} / {n}
          </p>
          <button type="button" onClick={() => go(1)} aria-label="Next photo" className="grid size-11 place-items-center bg-asphalt/80 text-bone hover:text-helios-yellow">
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
