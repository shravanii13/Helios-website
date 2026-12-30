/**
 * Variant galleries. The list lives in data/variants.json › gallery; the hero image
 * is always shown first, whatever its position there. Client-safe: no data imports.
 */
export const GALLERY_VIEWS = ["front-three-quarter", "rear-three-quarter", "side", "front", "rear", "top", "in-use"] as const;
export type GalleryView = (typeof GALLERY_VIEWS)[number];

export const VIEW_LABEL: Record<GalleryView, string> = {
  "front-three-quarter": "Front three-quarter",
  "rear-three-quarter": "Rear three-quarter",
  side: "Side",
  front: "Front",
  rear: "Rear",
  top: "Top-down",
  "in-use": "In use",
};

export const GALLERY_KINDS = ["render", "cad"] as const;
export type GalleryKind = (typeof GALLERY_KINDS)[number];

/** No image is a photo yet: say what each one is wherever it is shown. */
export const KIND_LABEL: Record<GalleryKind, string> = { render: "Concept render", cad: "CAD view" };

/** kind is left out for a concept render. */
export type GalleryEntry = { file: string; view: GalleryView; alt: string; kind?: GalleryKind };
export type GalleryImage = { file: string; view: GalleryView | null; alt: string; kind?: GalleryKind; blur: string | null };

export const imageLabel = (image: { kind?: GalleryKind }) => KIND_LABEL[image.kind ?? "render"];

export function galleryFor(
  v: { name: string; heroImage: string | null; gallery: GalleryEntry[] },
  blur: Record<string, string> = {},
): GalleryImage[] {
  const hero = v.heroImage
    ? (v.gallery.find((g) => g.file === v.heroImage) ?? { file: v.heroImage, view: null, alt: `${v.name} concept render` })
    : null;
  const all = hero ? [hero, ...v.gallery.filter((g) => g.file !== hero.file)] : v.gallery;
  return all.map((g) => ({ ...g, blur: blur[g.file] ?? null }));
}

export const smallSrc = (file: string) => file.replace(/-1600\.webp$/, "-800.webp");
