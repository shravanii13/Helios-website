"use server";

import { updateTag } from "next/cache";
import { ActionError, runStaff, str } from "@/lib/admin/action";
import { catalogueResource } from "@/lib/admin/catalogue";
import type { Prisma } from "@/generated/prisma/client";

function resourceOf(fd: FormData) {
  const key = str(fd, "resource");
  const r = catalogueResource(key);
  if (!r) throw new ActionError("Unknown catalogue section.");
  return { key, r };
}

export async function saveEntry(_prev: { error?: string }, fd: FormData): Promise<{ error?: string }> {
  return runStaff(
    fd,
    "/admin/catalogue",
    async () => {
      const { key, r } = resourceOf(fd);
      const id = str(fd, "id") || null;
      if (!id && !r.canCreate) throw new ActionError("New entries can't be added here.");
      const saved = await r.save(id, fd);
      updateTag("catalogue");
      return { action: `catalogue.${id ? "update" : "create"}`, entity: r.entity, entityId: saved.id, diff: saved.diff as Prisma.InputJsonValue, message: `${saved.name} saved.`, to: `/admin/catalogue/${key}/${saved.id}` };
    },
    { stay: true },
  );
}

export async function setEntryActive(fd: FormData) {
  await runStaff(fd, "/admin/catalogue", async () => {
    const { r } = resourceOf(fd);
    const id = str(fd, "id");
    const active = str(fd, "active") === "true";
    if (!r.setActive || !(await r.setActive(id, active))) throw new ActionError("That can't be switched on or off.");
    updateTag("catalogue");
    return { action: `catalogue.${active ? "activate" : "deactivate"}`, entity: r.entity, entityId: id, message: active ? "Shown on the site again." : "Hidden from the site." };
  });
}
