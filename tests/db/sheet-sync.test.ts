/**
 * Applying a sheet against the real database. Uses only throwaway rows: syncDb
 * writes the differences between `before` and `after`, so nothing else is touched.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadDbState, overlayDb } from "@/lib/datasheet/db-state";
import { readData } from "@/lib/datasheet/workbook";
import { openReferences, syncDb } from "@/lib/datasheet/sync";
import { createPrisma } from "@/lib/prisma";

const db = createPrisma(undefined, { max: 2 });
const slug = `zz-sheet-${Date.now().toString(36)}`;
const sku = slug.toUpperCase();
let files: Awaited<ReturnType<typeof readData>>;
const site = async () => overlayDb(files, await loadDbState(db));
const row = () => db.product.findUniqueOrThrow({ where: { slug } });
const find = (d: Awaited<ReturnType<typeof site>>) => d.products.find((p: { slug: string }) => p.slug === slug);
let orderId = "";

beforeAll(async () => {
  files = await readData("data");
  await db.product.create({ data: { slug, sku, partNumber: sku, name: "Sheet test part", description: "Temporary", subsystem: "BRAKES", pricePaise: 10_000, stock: 10 } });
});
afterAll(async () => {
  if (orderId) await db.order.delete({ where: { id: orderId } });
  await db.product.deleteMany({ where: { slug: { startsWith: slug } } });
  await db.$disconnect();
});

describe("applying a sheet to the database", () => {
  it("changes only what the sheet changed: sales and admin edits survive", async () => {
    const before = await site();
    const after = structuredClone(before);
    find(after).pricePaise = 12_300;
    // Meanwhile: three are sold and staff reword the description.
    await db.product.update({ where: { slug }, data: { stock: 7, description: "Edited in admin" } });
    await db.$transaction((tx) => syncDb(tx, before, after));
    expect(await row()).toMatchObject({ pricePaise: 12_300, stock: 7, description: "Edited in admin" });
  });

  it("sets stock only over the number the preview showed", async () => {
    const before = await site();
    const after = structuredClone(before);
    find(after).stock = 50;
    await db.product.update({ where: { slug }, data: { stock: 6 } });
    await expect(db.$transaction((tx) => syncDb(tx, before, after))).rejects.toThrow(/someone ordered/);
    expect((await row()).stock).toBe(6);
  });

  it("creates a new part with its opening stock and an unknown price", async () => {
    const before = await site();
    const after = structuredClone(before);
    after.products.push({ slug: `${slug}-new`, sku: `${sku}-NEW`, partNumber: `${sku}-NEW`, name: "New sheet part", description: "TBC", subsystem: "Tools", pricePaise: null, stock: 4, leadTimeDays: null, preorder: "NONE", images: [], specs: [], fits: ["mining"] });
    await db.$transaction((tx) => syncDb(tx, before, after));
    expect(await db.product.findUniqueOrThrow({ where: { slug: `${slug}-new` }, include: { fits: true } })).toMatchObject({ stock: 4, pricePaise: null, active: true, fits: [expect.anything()] });
  });

  it("warns about an open order before a part is removed", async () => {
    const removal = [{ kind: "part" as const, slug, name: "Sheet test part" }];
    expect(await openReferences(db, removal)).toEqual([]);
    const product = await row();
    const order = await db.order.create({
      data: {
        number: `ZZ-${sku}`, kind: "SHOP", status: "PLACED", fulfilment: "PICKUP", name: "Test", email: "test@example.com", phone: "+919800000000", subtotalPaise: 10_000, totalPaise: 10_000, consentAt: new Date(),
        items: { create: { productId: product.id, sku, partNumber: sku, name: product.name, unitPricePaise: 10_000, qty: 1 } },
      },
    });
    orderId = order.id;
    expect(await openReferences(db, removal)).toEqual([`Sheet test part: order ZZ-${sku} is placed`]);
    // Removing it anyway hides the part and keeps the order's own price.
    const before = await site();
    const after = structuredClone(before);
    after.products = after.products.filter((p: { slug: string }) => p.slug !== slug);
    await db.$transaction((tx) => syncDb(tx, before, after));
    expect((await row()).active).toBe(false);
    expect((await db.orderItem.findFirstOrThrow({ where: { orderId } })).unitPricePaise).toBe(10_000);
  });
});
