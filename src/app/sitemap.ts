import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { legalPages } from "@/content/legal";
import { db } from "@/lib/db";

/** Public, indexable pages. Add routes here as each phase ships them. Token pages (orders, quotes, bookings) stay out. */
const routes = [
  "/",
  "/vehicles",
  "/vehicles/variants",
  "/vehicles/specs",
  "/vehicles/configure",
  "/test-ride",
  "/service",
  "/warranty",
  "/warranty/register",
  "/warranty/status",
  "/warranty/claim",
  "/finance",
  "/shop",
  "/parts",
  "/parts/quote",
  "/orders/track",
  "/faq",
  "/contact",
  ...legalPages.map((p) => `/legal/${p.slug}`),
];

async function productPaths() {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  const rows = await db.product.findMany({ where: { active: true }, select: { slug: true }, orderBy: { slug: "asc" } });
  return rows.map((p) => `/shop/${p.slug}`);
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.SITE_URL || "http://localhost:3000";
  return [...routes, ...(await productPaths())].map((r) => ({ url: `${base}${r}`, changeFrequency: "weekly", priority: r === "/" ? 1 : r.startsWith("/shop/") ? 0.4 : 0.6 }));
}
