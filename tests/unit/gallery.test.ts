import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadCatalogue } from "@/lib/catalogue/load";
import { galleryFor, imageLabel, smallSrc, type GalleryEntry } from "@/lib/gallery";

const root = path.resolve(import.meta.dirname, "../..");
const entry = (n: string): GalleryEntry => ({ file: `/photos/${n}-1600.webp`, view: "side", alt: n });

describe("galleryFor", () => {
  const gallery = [entry("a"), entry("b"), entry("c")];

  it("moves the hero image to the front and keeps the rest in order", () => {
    expect(galleryFor({ name: "X", heroImage: gallery[1].file, gallery }).map((g) => g.alt)).toEqual(["b", "a", "c"]);
  });

  it("adds a hero that isn't listed, and copes with no hero or no pictures", () => {
    const added = galleryFor({ name: "X", heroImage: "/photos/h-1600.webp", gallery });
    expect(added).toHaveLength(4);
    expect(added[0]).toMatchObject({ file: "/photos/h-1600.webp", view: null, alt: "X concept render" });
    expect(galleryFor({ name: "X", heroImage: null, gallery }).map((g) => g.alt)).toEqual(["a", "b", "c"]);
    expect(galleryFor({ name: "X", heroImage: null, gallery: [] })).toEqual([]);
  });

  it("labels a picture a concept render unless it is marked as CAD", () => {
    expect(imageLabel(entry("a"))).toBe("Concept render");
    expect(imageLabel(galleryFor({ name: "X", heroImage: null, gallery: [{ ...entry("a"), kind: "cad" }] })[0])).toBe("CAD view");
  });

  it("each variant shows its render first, then its CAD view, and the files' names match the kind", async () => {
    const { variants } = await loadCatalogue(path.join(root, "data"));
    for (const v of variants) {
      expect(galleryFor(v).map(imageLabel), v.slug).toEqual(["Concept render", "CAD view"]);
      for (const g of v.gallery) expect(g.kind === "cad", g.file).toBe(g.file.includes("-cad-"));
    }
  });

  it("every listed picture exists in both sizes and has a blur-up placeholder", async () => {
    const blur = JSON.parse(readFileSync(path.join(root, "data/photo-blur.json"), "utf8")) as Record<string, string>;
    const { variants } = await loadCatalogue(path.join(root, "data"));
    for (const v of variants) {
      for (const g of v.gallery) {
        for (const f of [g.file, smallSrc(g.file)]) expect(existsSync(path.join(root, "public", f)), f).toBe(true);
        expect(blur[g.file], g.file).toMatch(/^data:image\/webp;base64,/);
      }
    }
  });
});
