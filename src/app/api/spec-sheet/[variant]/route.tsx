import { readFile } from "node:fs/promises";
import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import sharp from "sharp";
import { getVariantsFull } from "@/lib/catalogue/queries";
import { formatLakh, gstNote } from "@/lib/money";
import { SpecSheetPdf } from "@/lib/pdf/spec-sheet";

/** react-pdf can't read WebP, so hand it a JPEG. Only files made by npm run photos are read. */
async function renderJpeg(file: string | undefined) {
  const name = file?.match(/^\/photos\/([a-z0-9-]+\.webp)$/)?.[1];
  if (!name) return null;
  try {
    return await sharp(await readFile(path.join(process.cwd(), "public/photos", name))).flatten({ background: "#ffffff" }).jpeg({ quality: 85 }).toBuffer();
  } catch {
    return null; // a missing picture must not stop the spec sheet
  }
}

/** GET /api/spec-sheet/<variant-slug> → branded PDF spec sheet for that variant. */
export async function GET(_req: Request, ctx: RouteContext<"/api/spec-sheet/[variant]">) {
  const { variant: slug } = await ctx.params;
  const variants = await getVariantsFull();
  const variant = variants.find((v) => v.slug === slug);
  if (!variant) return new Response("Unknown variant", { status: 404 });

  const generatedAt = format(new TZDate(Date.now(), "Asia/Kolkata"), "d MMM yyyy, HH:mm 'IST'");
  const render = await renderJpeg(variant.gallery[0]?.file);
  const pdf = await renderToBuffer(
    <SpecSheetPdf variant={variant} priceText={variant.basePricePaise === null ? null : [formatLakh(variant.basePricePaise), gstNote(variant.gstIncluded)].filter(Boolean).join(" ")} generatedAt={generatedAt} render={render} />,
  );

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${variant.name.replace(/\s+/g, "-")}-spec-sheet.pdf"`,
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}
