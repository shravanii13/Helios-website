/**
 * npm run photos
 *
 * assets-src/photos/* (any format) → public/photos/<name>-1600.webp and -800.webp.
 * Re-encoding with sharp drops all metadata, so EXIF (GPS location, camera serial,
 * timestamps) never reaches the site. New photos are appended to data/vehicle.json
 * › images with placeholder alt text, which you should rewrite before seeding.
 * Already-processed photos are skipped unless the source is newer.
 *
 * Files named variant-<slug>-<view> belong to a variant's gallery, so they are not
 * added to vehicle.json: list them in data/variants.json › gallery. Every photo also
 * gets a tiny blur-up placeholder in data/photo-blur.json.
 *
 * CAD screenshots, named variant-<slug>-cad, also have the empty space around the car
 * trimmed, are centred on the gallery panel's 16:10 shape and are saved at a higher quality, so thin lines keep their exact colours.
 */
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const src = path.resolve(root, arg("src") ?? "assets-src/photos");
const out = path.resolve(root, arg("out") ?? "public/photos");
const updateData = !process.argv.includes("--no-data");
const WIDTHS = [1600, 800] as const;

const files = existsSync(src) ? (await readdir(src)).filter((f) => /\.(jpe?g|png|webp|heic|heif|tiff?|avif)$/i.test(f)).sort() : [];
if (!files.length) {
  console.log("No photos in assets-src/photos yet. Add JPG/PNG/HEIC files there and rerun npm run photos.");
  process.exit(0);
}

await mkdir(out, { recursive: true });
/** The white these CAD screenshots have; the gallery panel (variant-gallery.tsx) uses the same one. */
const CAD_WHITE = "#fefefe";
const isCad = (name: string) => /^variant-.+-cad$/.test(name);
/** .rotate() applies the EXIF orientation before the metadata is dropped. */
async function load(input: string, name: string) {
  const image = sharp(input).rotate();
  if (!isCad(name)) return image;
  const car = await image.trim({ background: "#ffffff", threshold: 20 }).png().toBuffer({ resolveWithObject: true });
  // Exactly 16:10 with a small margin, so the picture and its blur-up copy both fill the panel and no edge shows.
  const { width, height } = car.info;
  const unit = Math.ceil(Math.max(width / 16, height / 10) * 1.08);
  const x = 16 * unit - width;
  const y = 10 * unit - height;
  const margin = { left: x >> 1, right: x - (x >> 1), top: y >> 1, bottom: y - (y >> 1) };
  return sharp(await sharp(car.data).extend({ ...margin, background: CAD_WHITE }).png().toBuffer());
}
const slugify = (f: string) =>
  path
    .parse(f)
    .name.toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "photo";

const vehicleFile = path.join(root, "data/vehicle.json");
const vehicle = JSON.parse(await readFile(vehicleFile, "utf8"));
const known = new Set<string>((vehicle.images as { src: string }[]).map((i) => i.src));
const blurFile = path.join(root, "data/photo-blur.json");
const blur: Record<string, string> = existsSync(blurFile) ? JSON.parse(await readFile(blurFile, "utf8")) : {};
const unlisted: string[] = [];
const listed = existsSync(path.join(root, "data/variants.json")) ? await readFile(path.join(root, "data/variants.json"), "utf8") : "";
let processed = 0;
let added = 0;

for (const f of files) {
  const name = slugify(f);
  const input = path.join(src, f);
  const big = path.join(out, `${name}-1600.webp`);
  const fresh = existsSync(big) && (await stat(big)).mtimeMs >= (await stat(input)).mtimeMs;
  const image = await load(input, name);
  if (!fresh) {
    const quality = isCad(name) ? { quality: 92, smartSubsample: true } : { quality: 80 };
    for (const w of WIDTHS) {
      await image.clone().resize({ width: w, withoutEnlargement: true }).webp(quality).toFile(path.join(out, `${name}-${w}.webp`));
    }
    processed++;
  }
  const url = `/photos/${name}-1600.webp`;
  const tiny = await image.clone().resize({ width: 24 }).webp({ quality: 40 }).toBuffer();
  blur[url] = `data:image/webp;base64,${tiny.toString("base64")}`;
  if (name.startsWith("variant-")) {
    if (!listed.includes(`"${url}"`)) unlisted.push(url);
  } else if (!known.has(url)) {
    vehicle.images.push({ src: url, alt: `TODO: describe this photo (${f})` });
    known.add(url);
    added++;
  }
}

if (updateData) await writeFile(blurFile, JSON.stringify(blur, null, 2) + "\n");
if (added && updateData) await writeFile(vehicleFile, JSON.stringify(vehicle, null, 2) + "\n");
console.log(`✔ ${files.length} photo(s): ${processed} processed, ${files.length - processed} already up to date. EXIF stripped.`);
if (added && updateData) console.log(`  Added ${added} to data/vehicle.json › images. Rewrite each "TODO: describe this photo" alt text, then npm run seed.`);
if (unlisted.length) console.log(`  Not in any gallery yet. Add to data/variants.json › gallery as { "file", "view", "alt" } (plus "kind": "cad" for CAD screenshots):\n    ${unlisted.join("\n    ")}`);
