import "server-only";
import { db } from "@/lib/db";
import { istDateKey } from "@/lib/booking/time";
import { costMicros, dailyCapUsd, maxOutputTokens, MAX_STEPS } from "./config";

/**
 * Daily spend cap. The worst case for a reply is reserved before the model is
 * called (so parallel requests can't all slip under the cap) and replaced with
 * the real cost when the reply ends. A reply that dies keeps its reservation.
 */
export async function reserveBudget(promptChars: number, model: string) {
  const day = new Date(`${istDateKey(Date.now())}T00:00:00Z`);
  const reserved = costMicros(Math.ceil(promptChars / 3) * MAX_STEPS, maxOutputTokens() * MAX_STEPS, model);
  const row = await db.dailySpend.upsert({
    where: { day },
    create: { day, usdMicros: reserved, requests: 1 },
    update: { usdMicros: { increment: reserved }, requests: { increment: 1 } },
  });
  if (row.usdMicros - reserved >= dailyCapUsd() * 1e6) {
    await db.dailySpend.update({ where: { day }, data: { usdMicros: { decrement: reserved }, requests: { decrement: 1 } } });
    return null;
  }
  return {
    async settle(tokensIn: number, tokensOut: number) {
      await db.dailySpend.update({
        where: { day },
        data: { usdMicros: { increment: costMicros(tokensIn, tokensOut, model) - reserved }, tokensIn: { increment: tokensIn }, tokensOut: { increment: tokensOut } },
      });
    },
  };
}
