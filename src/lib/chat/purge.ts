import "server-only";
import { db } from "@/lib/db";
import { RETENTION_DAYS } from "./config";

/** Transcripts, and questions logged from them, are deleted after 30 days. */
export async function purgeOldChats(now = new Date()) {
  const { count } = await db.chatSession.deleteMany({ where: { expiresAt: { lt: now } } }); // messages cascade
  await db.unansweredQuestion.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - RETENTION_DAYS * 24 * 3600 * 1000) } } });
  return count;
}
