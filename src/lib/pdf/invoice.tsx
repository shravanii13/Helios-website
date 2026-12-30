import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { site } from "@data/site";
import { DEMO_MODE } from "@/lib/flags";
import { formatINR } from "@/lib/money";
import { formatIST } from "@/lib/booking/time";

/**
 * Order invoice PDF (PROMPT.md §4.7). GST isn't confirmed for the team, so there
 * are no GST lines and it's titled "Invoice", not "Tax invoice" (TODO.md).
 * Uses the same TrueType font set as the spec sheet.
 */
const fonts = path.join(process.cwd(), "src/app/fonts/pdf");
const font = (f: string) => `data:font/ttf;base64,${readFileSync(path.join(fonts, f)).toString("base64")}`;
let registered = false;
function register() {
  if (registered) return;
  Font.register({ family: "Barlow", fonts: [{ src: font("barlow-800-italic.ttf"), fontWeight: 800, fontStyle: "italic" }] });
  Font.register({ family: "Inter", src: font("inter-400.ttf") });
  Font.register({ family: "Chakra", fonts: [{ src: font("chakra-600.ttf"), fontWeight: 600 }] });
  Font.register({ family: "Rupee", src: font("rupee.ttf") });
  Font.registerHyphenationCallback((w) => [w]);
  registered = true;
}

const s = StyleSheet.create({
  page: { fontFamily: "Inter", fontSize: 9, padding: 36, color: "#0B0B0B" },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 3, borderBottomColor: "#F5D000", paddingBottom: 10 },
  brand: { fontFamily: "Barlow", fontWeight: 800, fontStyle: "italic", fontSize: 16, textTransform: "uppercase" },
  title: { fontFamily: "Barlow", fontWeight: 800, fontStyle: "italic", fontSize: 26, textTransform: "uppercase", marginTop: 18 },
  meta: { flexDirection: "row", justifyContent: "space-between", marginTop: 10 },
  label: { fontFamily: "Chakra", fontWeight: 600, fontSize: 7, letterSpacing: 1, textTransform: "uppercase", color: "#5A5850" },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#D9D6CC", paddingVertical: 5 },
  th: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#0B0B0B", paddingBottom: 4, marginTop: 18 },
  c1: { width: "52%" },
  c2: { width: "16%", textAlign: "right" },
  c3: { width: "12%", textAlign: "right" },
  c4: { width: "20%", textAlign: "right" },
  total: { flexDirection: "row", justifyContent: "flex-end", marginTop: 8 },
  demo: { marginTop: 14, padding: 6, borderWidth: 1, borderColor: "#A61E1E", color: "#A61E1E", fontSize: 8 },
  foot: { position: "absolute", bottom: 28, left: 36, right: 36, fontSize: 7, color: "#5A5850", borderTopWidth: 0.5, borderTopColor: "#D9D6CC", paddingTop: 6 },
});

function Money({ paise, bold }: { paise: number; bold?: boolean }) {
  const t = formatINR(paise);
  return (
    <Text style={bold ? { fontFamily: "Chakra", fontWeight: 600 } : undefined}>
      <Text style={{ fontFamily: "Rupee" }}>₹</Text>
      {t.slice(1)}
    </Text>
  );
}

export type InvoiceOrder = {
  number: string;
  createdAt: Date;
  paidAt: Date | null;
  name: string;
  email: string;
  phone: string;
  fulfilment: "PICKUP" | "DELIVERY";
  address: string | null;
  subtotalPaise: number;
  shippingPaise: number;
  totalPaise: number;
  items: { name: string; partNumber: string; qty: number; unitPricePaise: number; preorder: boolean }[];
};

export async function invoicePdf(o: InvoiceOrder): Promise<Buffer> {
  register();
  const doc = (
    <Document title={`Invoice ${o.number}`} author="Team Helios Racing">
      <Page size="A4" style={s.page}>
        <View style={s.head}>
          <Text style={s.brand}>Team Helios Racing</Text>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
          <Image src={{ data: readFileSync(path.join(process.cwd(), "public/brand/pdf/thr-bull.png")), format: "png" }} style={{ width: 40, height: 29 }} />
        </View>
        <Text style={s.title}>Invoice</Text>
        <View style={s.meta}>
          <View>
            <Text style={s.label}>Invoice / order</Text>
            <Text>{o.number}</Text>
            <Text style={[s.label, { marginTop: 6 }]}>Date</Text>
            <Text>{formatIST(o.paidAt ?? o.createdAt, "d MMMM yyyy")}</Text>
          </View>
          <View>
            <Text style={s.label}>Billed to</Text>
            <Text>{o.name}</Text>
            <Text>{o.email}</Text>
            <Text>{o.phone}</Text>
            {o.address && <Text>{o.address}</Text>}
          </View>
          <View>
            <Text style={s.label}>From</Text>
            <Text>{site.workshop.name}</Text>
            {site.workshop.lines.map((l) => (
              <Text key={l}>{l}</Text>
            ))}
            <Text>{site.email}</Text>
          </View>
        </View>

        <View style={s.th}>
          <Text style={[s.c1, s.label]}>Item</Text>
          <Text style={[s.c2, s.label]}>Unit price</Text>
          <Text style={[s.c3, s.label]}>Qty</Text>
          <Text style={[s.c4, s.label]}>Amount</Text>
        </View>
        {o.items.map((i, n) => (
          <View key={n} style={s.row}>
            <Text style={s.c1}>
              {i.name} ({i.partNumber}){i.preorder ? " · pre-order" : ""}
            </Text>
            <View style={s.c2}>
              <Money paise={i.unitPricePaise} />
            </View>
            <Text style={s.c3}>{i.qty}</Text>
            <View style={s.c4}>
              <Money paise={i.unitPricePaise * i.qty} />
            </View>
          </View>
        ))}
        <View style={s.total}>
          <Text style={{ width: "30%", textAlign: "right", marginRight: 8 }}>Subtotal</Text>
          <View style={{ width: "20%", alignItems: "flex-end" }}>
            <Money paise={o.subtotalPaise} />
          </View>
        </View>
        <View style={s.total}>
          <Text style={{ width: "30%", textAlign: "right", marginRight: 8 }}>{o.fulfilment === "PICKUP" ? "Pickup" : "Delivery"}</Text>
          <View style={{ width: "20%", alignItems: "flex-end" }}>
            <Money paise={o.shippingPaise} />
          </View>
        </View>
        <View style={s.total}>
          <Text style={{ width: "30%", textAlign: "right", marginRight: 8, fontFamily: "Chakra", fontWeight: 600 }}>Total paid</Text>
          <View style={{ width: "20%", alignItems: "flex-end" }}>
            <Money paise={o.totalPaise} bold />
          </View>
        </View>
        {DEMO_MODE && <Text style={s.demo}>CONCEPT DEMO: not a real sale. Payment was made in Razorpay test mode.</Text>}
        <Text style={s.foot} fixed>
          {site.name} · {site.workshop.name}, {site.workshop.lines.join(", ")} · {site.email}
        </Text>
      </Page>
    </Document>
  );
  return renderToBuffer(doc);
}
