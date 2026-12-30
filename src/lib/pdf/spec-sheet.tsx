import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { site } from "@data/site";
import type { VariantFull } from "@/lib/catalogue/queries";
import { imageLabel } from "@/lib/gallery";

/**
 * Branded, per-variant spec sheet (PROMPT.md §4.3), rendered on the server with
 * @react-pdf/renderer. Same SpecItem data as the web page, compare table and chatbot.
 * Paper is white, so yellow appears only as fills and rules, never as text.
 */
const fonts = path.join(process.cwd(), "src/app/fonts");
const brand = path.join(process.cwd(), "public/brand/pdf");
// Pass fonts and images as data, not paths: react-pdf treats "D:\…" as a URL with scheme "d:".
// The PDF uses a plain-TrueType copy of each font (src/app/fonts/pdf, made by
// `npm run brand`): react-pdf can't subset variable fonts and fails on some WOFF2s.
const fontData = (file: string) => `data:font/ttf;base64,${readFileSync(path.join(fonts, "pdf", file)).toString("base64")}`;
const png = (file: string) => ({ data: readFileSync(path.join(brand, file)), format: "png" as const });
let registered = false;
function registerFonts() {
  if (registered) return;
  Font.register({ family: "Barlow", fonts: [{ src: fontData("barlow-800-italic.ttf"), fontWeight: 800, fontStyle: "italic" }, { src: fontData("barlow-600.ttf"), fontWeight: 600 }] });
  Font.register({ family: "Chakra", fonts: [{ src: fontData("chakra-400.ttf"), fontWeight: 400 }, { src: fontData("chakra-600.ttf"), fontWeight: 600 }] });
  Font.register({ family: "Inter", src: fontData("inter-400.ttf") });
  // Barlow has no ₹; the one-glyph subset is used for the rupee sign only.
  Font.register({ family: "Rupee", src: fontData("rupee.ttf") });
  Font.registerHyphenationCallback((w) => [w]);
  registered = true;
}

const C = { asphalt: "#0B0B0B", carbon: "#151515", yellow: "#F5D000", bone: "#F3F1EA", grey: "#5A5850", line: "#D9D6CC" };

const s = StyleSheet.create({
  page: { fontFamily: "Inter", fontSize: 9, color: C.asphalt, paddingBottom: 64 },
  header: { backgroundColor: C.asphalt, paddingHorizontal: 32, paddingVertical: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brandRow: { flexDirection: "row", alignItems: "center" },
  bull: { width: 44, height: 32, marginRight: 10 },
  brandName: { fontFamily: "Barlow", fontWeight: 800, fontStyle: "italic", fontSize: 14, color: C.bone, textTransform: "uppercase" },
  brandSub: { fontFamily: "Chakra", fontWeight: 600, fontSize: 7, color: C.yellow, letterSpacing: 1.5, textTransform: "uppercase" },
  stripe: { height: 5, backgroundColor: C.yellow },
  body: { paddingHorizontal: 32, paddingTop: 20 },
  eyebrow: { fontFamily: "Chakra", fontWeight: 600, fontSize: 8, letterSpacing: 1.5, textTransform: "uppercase", color: C.grey },
  title: { fontFamily: "Barlow", fontWeight: 800, fontStyle: "italic", fontSize: 30, textTransform: "uppercase", marginTop: 2 },
  tagline: { fontSize: 10, color: C.grey, marginTop: 4 },
  price: { fontFamily: "Barlow", fontWeight: 800, fontStyle: "italic", fontSize: 20, marginTop: 8 },
  note: { marginTop: 12, padding: 8, borderWidth: 1, borderColor: C.line, color: C.grey, fontFamily: "Chakra", fontWeight: 600, fontSize: 8, letterSpacing: 0.6 },
  render: { marginTop: 10, alignItems: "center" },
  renderImage: { width: "100%", height: 190, objectFit: "contain" },
  renderLabel: { fontFamily: "Chakra", fontWeight: 600, fontSize: 7, letterSpacing: 1, textTransform: "uppercase", color: C.grey, marginTop: 3 },
  stats: { flexDirection: "row", marginTop: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.line },
  stat: { flex: 1, paddingVertical: 8, paddingLeft: 8, borderLeftWidth: 3, borderLeftColor: C.yellow, marginRight: 6 },
  statValue: { fontFamily: "Chakra", fontWeight: 600, fontSize: 14 },
  statLabel: { fontFamily: "Chakra", fontSize: 6.5, letterSpacing: 1, textTransform: "uppercase", color: C.grey, marginTop: 2 },
  groups: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", marginTop: 14 },
  group: { width: "48.5%", marginBottom: 12 },
  groupTitle: { fontFamily: "Barlow", fontWeight: 800, fontStyle: "italic", fontSize: 12, textTransform: "uppercase", borderBottomWidth: 2, borderBottomColor: C.yellow, paddingBottom: 2, marginBottom: 2 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3.5, borderBottomWidth: 0.5, borderBottomColor: C.line },
  label: { color: C.grey, width: "58%" },
  value: { fontFamily: "Chakra", fontWeight: 600, textAlign: "right", width: "42%" },
  tbc: { fontFamily: "Chakra", color: C.grey, textAlign: "right", width: "42%" },
  footer: { position: "absolute", bottom: 18, left: 32, right: 32, borderTopWidth: 0.5, borderTopColor: C.line, paddingTop: 6, fontSize: 7, color: C.grey },
});

function Rupees({ text }: { text: string }) {
  // "₹4,50,000" → ₹ in the rupee font, digits in the surrounding font.
  if (!text.startsWith("₹")) return <Text>{text}</Text>;
  return (
    <Text>
      <Text style={{ fontFamily: "Rupee", fontStyle: "normal" }}>₹</Text>
      {text.slice(1)}
    </Text>
  );
}

export function SpecSheetPdf({
  variant,
  priceText,
  generatedAt,
  render,
}: {
  variant: VariantFull;
  priceText: string | null;
  generatedAt: string;
  /** The variant's hero picture as a JPEG, or null if it has none. */
  render: Buffer | null;
}) {
  registerFonts();
  return (
    <Document title={`${variant.name} spec sheet`} author="Team Helios Racing" subject="Vehicle specifications" creator="Helios Sales & Service">
      <Page size="A4" style={s.page}>
        <View style={s.header} fixed>
          <View style={s.brandRow}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
            <Image src={png("thr-bull.png")} style={s.bull} />
            <View>
              <Text style={s.brandName}>Team Helios Racing</Text>
              <Text style={s.brandSub}>Sales &amp; Service · Bengaluru</Text>
            </View>
          </View>
        </View>
        <View style={s.stripe} fixed />

        <View style={s.body}>
          <Text style={s.eyebrow}>Specification sheet</Text>
          <Text style={s.title}>{variant.name}</Text>
          <Text style={s.tagline}>{variant.tagline}</Text>
          {priceText && (
            <Text style={s.price}>
              From <Rupees text={priceText} />
            </Text>
          )}
          {variant.specGroups.length === 0 && <Text style={s.note}>Specifications are to be confirmed. They will be listed here as the team publishes them.</Text>}

          {render && (
            <View style={s.render}>
              {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
              <Image src={{ data: render, format: "jpg" }} style={s.renderImage} />
              <Text style={s.renderLabel}>{imageLabel(variant.gallery[0] ?? {})}</Text>
            </View>
          )}

          <View style={s.stats}>
            {variant.headline.map((h) => (
              <View key={h.key} style={s.stat}>
                <Text style={s.statValue}>{h.value ? `${h.value}${h.unit ? ` ${h.unit}` : ""}` : "TBC"}</Text>
                <Text style={s.statLabel}>{h.label}</Text>
              </View>
            ))}
          </View>

          <View style={s.groups}>
            {variant.specGroups.map((g) => (
              <View key={g.key} style={s.group} wrap={false}>
                <Text style={s.groupTitle}>{g.title}</Text>
                {g.items.map((i) => (
                  <View key={i.key} style={s.row}>
                    <Text style={s.label}>{i.label}</Text>
                    {i.value ? <Text style={s.value}>{`${i.value}${i.unit ? ` ${i.unit}` : ""}`}</Text> : <Text style={s.tbc}>TBC</Text>}
                  </View>
                ))}
              </View>
            ))}
          </View>
        </View>

        <View style={s.footer} fixed>
          <Text>
            {site.workshop.name}, {site.workshop.lines.join(", ")} · {site.email}
          </Text>
          <Text style={{ marginTop: 3 }} render={({ pageNumber, totalPages }) => `Generated ${generatedAt} · Specifications may change. TBC = not yet published. · Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
