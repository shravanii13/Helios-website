import "server-only";
import { db } from "@/lib/db";
import { clientIpHash } from "@/lib/request";
import type { Prisma } from "@/generated/prisma/client";

export type AuditEntry = { action: string; entity: string; entityId?: string | null; diff?: Prisma.InputJsonValue };

/** Every staff action goes through here. The ip column holds a keyed hash, never the raw address. */
export async function audit(actorId: string, e: AuditEntry) {
  await db.auditLog.create({
    data: { actorId, action: e.action, entity: e.entity, entityId: e.entityId ?? null, diff: e.diff, ip: await clientIpHash() },
  });
}
