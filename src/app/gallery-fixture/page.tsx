import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { VariantGallery } from "@/components/vehicle/variant-gallery";
import { galleryFor, type GalleryEntry } from "@/lib/gallery";

/**
 * Test-only page: the real variants have two pictures each, so the E2E tests need
 * galleries with more and with only one. It shows the not-found page unless the test server sets E2E_FIXTURES=1.
 */
export const metadata: Metadata = { title: "Gallery fixture", robots: { index: false, follow: false } };

const shot = (slug: string, view: GalleryEntry["view"], alt: string): GalleryEntry => ({ file: `/photos/variant-${slug}-${view}-1600.webp`, view, alt });
const several = [
  shot("mining", "side", "Fixture picture one"),
  shot("defence", "front-three-quarter", "Fixture picture two"),
  shot("farming", "side", "Fixture picture three"),
];

async function Fixture() {
  await connection();
  if (process.env.E2E_FIXTURES !== "1") notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-10 px-4 py-10">
      <h1 className="text-4xl">Gallery fixture</h1>
      {/* The hero is listed second on purpose: it must still come first. */}
      <VariantGallery name="Several" images={galleryFor({ name: "Several", heroImage: several[1].file, gallery: several })} />
      <VariantGallery name="Single" images={galleryFor({ name: "Single", heroImage: null, gallery: several.slice(0, 1) })} />
    </div>
  );
}

export default function GalleryFixturePage() {
  return (
    <main>
      <Suspense>
        <Fixture />
      </Suspense>
    </main>
  );
}
