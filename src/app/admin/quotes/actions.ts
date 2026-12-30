"use server";

import { z } from "zod";
import { ActionError, runStaff, str } from "@/lib/admin/action";
import { istInstant } from "@/lib/booking/time";
import { db } from "@/lib/db";
import { formatINR, parseRupeesToPaise } from "@/lib/money";
import { requestedItem, sendQuote } from "@/lib/shop/quotes";

export async function replyToQuote(fd: FormData) {
  await runStaff(fd, "/admin/quotes", async () => {
    const q = await db.quoteRequest.findUnique({ where: { id: str(fd, "id") } });
    if (!q) throw new ActionError("That request doesn't exist.");
    if (q.status !== "REQUESTED" && q.status !== "QUOTED") throw new ActionError("The customer has already responded to this quote.");
    const items = z.array(requestedItem).parse(q.items).map((item, i) => {
      const price = parseRupeesToPaise(str(fd, `price_${i}`));
      if (price === null) throw new ActionError(`Enter a unit price in rupees for "${item.description}".`);
      const lead = str(fd, `lead_${i}`);
      return { description: item.partNumber ? `${item.description} (${item.partNumber})`.slice(0, 200) : item.description, qty: item.qty, unitPricePaise: price, leadTimeDays: lead === "" ? null : Number(lead) };
    });
    const until = z.union([z.literal(""), z.iso.date()]).parse(str(fd, "validUntil"));
    const validUntil = until ? istInstant(until, "23:59") : null;
    if (validUntil && validUntil.getTime() < Date.now()) throw new ActionError("The valid-until date is in the past.");
    const sent = await sendQuote(q.id, items, validUntil, str(fd, "note").slice(0, 1000) || undefined);
    return { action: "quote.send", entity: "QuoteRequest", entityId: q.id, diff: { totalPaise: sent.quotedTotalPaise, validUntil: until || null }, message: `Quote of ${formatINR(sent.quotedTotalPaise!)} emailed to ${q.name}.` };
  });
}
