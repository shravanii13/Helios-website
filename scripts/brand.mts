/**
 * npm run brand
 *
 * Builds web-ready brand files from brand-assets/, assets-src/brand/ and the Fontsource packages:
 *   - src/app/fonts/*.woff2      self-hosted Latin fonts + a 1-glyph ₹ font
 *   - public/brand/*             sized logo files for the nav, footer and badges
 *   - src/app/icon.png, apple-icon.png   favicons (the "27" of the GT27 logo on asphalt)
 *   - src/app/opengraph-image.png        social-share image (GT27 logo on asphalt)
 *
 * Logos are only trimmed and resized, never recoloured. The white GT27 logo and
 * the 20-years logo (solid black background) are for dark surfaces only; the
 * colour GT27 logo is for light ones.
 *
 * Re-run it whenever brand-assets/ changes. Outputs are committed.
 */
import { mkdir, copyFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import subsetFont from "subset-font";

const root = path.resolve(import.meta.dirname, "..");
const nm = path.join(root, "node_modules");
const fontsOut = path.join(root, "src/app/fonts");
const brandOut = path.join(root, "public/brand");
const logos = path.join(root, "brand-assets/logos");
const gt27 = path.join(root, "assets-src/brand");

const ASPHALT = { r: 0x0b, g: 0x0b, b: 0x0b, alpha: 1 };

async function fonts() {
  await mkdir(fontsOut, { recursive: true });
  const copies: [string, string][] = [
    ["@fontsource/barlow-condensed/files/barlow-condensed-latin-800-italic.woff2", "barlow-condensed-800-italic.woff2"],
    ["@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2", "barlow-condensed-600.woff2"],
    ["@fontsource/chakra-petch/files/chakra-petch-latin-400-normal.woff2", "chakra-petch-400.woff2"],
    ["@fontsource/chakra-petch/files/chakra-petch-latin-600-normal.woff2", "chakra-petch-600.woff2"],
    ["@fontsource-variable/inter/files/inter-latin-wght-normal.woff2", "inter-variable.woff2"],
  ];
  for (const [from, to] of copies) await copyFile(path.join(nm, from), path.join(fontsOut, to));

  // Barlow Condensed has no ₹ and the Latin subsets of Inter / Chakra Petch don't either.
  // Subset the ₹ glyph out of Inter's latin-ext file (keeps the weight axis) so every
  // font stack can fall back to it via unicode-range.
  const interExt = await readFile(path.join(nm, "@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2"));
  const rupee = await subsetFont(interExt, "₹", { targetFormat: "woff2" });
  await writeFile(path.join(fontsOut, "rupee.woff2"), rupee);

  // The PDF renderer (fontkit) can't subset variable fonts, so the spec-sheet PDF
  // gets a static Inter Regular instance covering Latin-1 and common punctuation.
  const latin =
    String.fromCharCode(...Array.from({ length: 95 }, (_, i) => 32 + i), ...Array.from({ length: 96 }, (_, i) => 160 + i)) + "–—‘’“”•…·€™−";
  const interLatin = await readFile(path.join(nm, "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2"));
  const interStatic = await subsetFont(interLatin, latin, { targetFormat: "truetype", variationAxes: { wght: 400 } });
  await mkdir(path.join(fontsOut, "pdf"), { recursive: true });
  await writeFile(path.join(fontsOut, "pdf/inter-400.ttf"), interStatic);
  // react-pdf also fails on some WOFF2 files (Chakra Petch), so the PDF uses plain
  // TrueType re-encoded by harfbuzz for every family.
  for (const [src, out] of [
    ["barlow-condensed-800-italic.woff2", "barlow-800-italic.ttf"],
    ["barlow-condensed-600.woff2", "barlow-600.ttf"],
    ["chakra-petch-400.woff2", "chakra-400.ttf"],
    ["chakra-petch-600.woff2", "chakra-600.ttf"],
  ] as const) {
    await writeFile(path.join(fontsOut, "pdf", out), await subsetFont(await readFile(path.join(fontsOut, src)), latin, { targetFormat: "truetype" }));
  }
  await writeFile(path.join(fontsOut, "pdf/rupee.ttf"), await subsetFont(rupee, "₹", { targetFormat: "truetype", variationAxes: { wght: 600 } }));
  console.log(`fonts: ${copies.length} copied, rupee.woff2 ${rupee.length} B, PDF TrueType set in src/app/fonts/pdf/`);
}

/**
 * The shapes of a transparent logo that sit mostly in its right half, trimmed.
 * The letters lean into each other, so a straight crop would clip the "T".
 */
async function rightHalf(file: string) {
  const { data, info } = await sharp(file).trim().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const seen = new Uint8Array(width * height);
  const keep = Buffer.alloc(data.length);
  const solid = (i: number) => data[i * 4 + 3]! > 0;
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || !solid(start)) continue;
    const shape = [start];
    seen[start] = 1;
    let sumX = 0;
    for (let k = 0; k < shape.length; k++) {
      const i = shape[k]!;
      const x = i % width;
      sumX += x;
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j >= 0 && j < seen.length && !seen[j] && solid(j)) {
          seen[j] = 1;
          shape.push(j);
        }
      }
    }
    if (sumX / shape.length > width / 2) for (const i of shape) data.copy(keep, i * 4, i * 4, i * 4 + 4);
  }
  return sharp(keep, { raw: { width, height, channels: 4 } }).png().toBuffer().then((b) => sharp(b).trim().png().toBuffer());
}

async function images() {
  await mkdir(brandOut, { recursive: true });
  const bull = path.join(logos, "THR logo.png"); // yellow bull with black outline
  for (const w of [96, 192, 320]) {
    await sharp(bull).trim().resize({ width: w }).webp({ quality: 90 }).toFile(path.join(brandOut, `thr-bull-${w}.webp`));
  }
  for (const tone of ["white", "color"]) {
    for (const w of [400, 800]) {
      await sharp(path.join(gt27, `gt27-${tone}.webp`)).trim().resize({ width: w }).webp({ quality: 92, alphaQuality: 100 }).toFile(path.join(brandOut, `gt27-${tone}-${w}.webp`));
    }
  }
  await sharp(path.join(logos, "RVCE_white.png")).trim().resize({ width: 240 }).webp({ quality: 90 }).toFile(path.join(brandOut, "rvce-white-240.webp"));
  // PNGs for the server-rendered spec-sheet PDF (react-pdf reads PNG/JPEG only).
  await mkdir(path.join(brandOut, "pdf"), { recursive: true });
  await sharp(bull).trim().resize({ width: 240 }).png({ palette: true }).toFile(path.join(brandOut, "pdf/thr-bull.png"));
  await sharp(path.join(gt27, "gt27-color.webp")).trim().resize({ width: 600 }).png().toFile(path.join(brandOut, "pdf/gt27-color.png"));

  // 20-years logo: trim the empty black, keep a little clear space. Lossless, so
  // the background stays pure black and disappears into the black footer.
  const black = { r: 0, g: 0, b: 0 };
  const mark = await sharp(path.join(gt27, "20-years.png")).flatten({ background: black }).trim({ background: "#000000" }).extend({ top: 8, bottom: 8, left: 8, right: 8, background: black }).png().toBuffer();
  await sharp(mark).resize({ width: 400 }).webp({ lossless: true }).toFile(path.join(brandOut, "20y-400.webp"));

  // Favicons: the whole wordmark is unreadable at 32 px, so they use its "27".
  const digits = await rightHalf(path.join(gt27, "gt27-white.webp"));
  const icon = async (size: number, out: string) => {
    const inner = Math.round(size * 0.88);
    const art = await sharp(digits).resize({ width: inner, height: inner, fit: "inside" }).png().toBuffer();
    await sharp({ create: { width: size, height: size, channels: 4, background: ASPHALT } })
      .composite([{ input: art, gravity: "center" }])
      .png()
      .toFile(out);
  };
  await icon(512, path.join(root, "src/app/icon.png"));
  await icon(180, path.join(root, "src/app/apple-icon.png"));

  const wordmark = await sharp(path.join(gt27, "gt27-white.webp")).trim().resize({ width: 880 }).png().toBuffer();
  await sharp({ create: { width: 1200, height: 630, channels: 4, background: ASPHALT } })
    .composite([{ input: wordmark, gravity: "center" }])
    .png()
    .toFile(path.join(root, "src/app/opengraph-image.png"));
  console.log("images: public/brand, icons and share image written");
}

await fonts();
await images();
