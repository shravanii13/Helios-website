"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { ActionError, runStaff, str } from "@/lib/admin/action";
import { grantStaff, revokeStaff } from "@/lib/admin/staff";
import { auth } from "@/lib/auth/server";
import { emailField, nameField } from "@/lib/validation";

export async function addStaff(fd: FormData) {
  await runStaff(
    fd,
    "/admin/staff",
    async () => {
      const d = z.object({ email: emailField, name: nameField }).parse({ email: str(fd, "email"), name: str(fd, "name") });
      const { user, changed } = await grantStaff(d.email, d.name);
      if (!changed) throw new ActionError(`${d.email} already has access.`);
      await auth().api.signInMagicLink({ body: { email: d.email, callbackURL: "/admin" }, headers: await headers() });
      return { action: "staff.add", entity: "User", entityId: user.id, diff: { email: d.email, role: "STAFF" }, message: `${d.email} is now staff. A sign-in link was emailed to them.` };
    },
    { admin: true },
  );
}

export async function removeStaff(fd: FormData) {
  await runStaff(
    fd,
    "/admin/staff",
    async () => {
      const id = str(fd, "id");
      if (!(await revokeStaff(id))) throw new ActionError("That person isn't a staff member. Admins can't be removed here.");
      return { action: "staff.remove", entity: "User", entityId: id, diff: { role: "CUSTOMER" }, message: "Access removed and they've been signed out." };
    },
    { admin: true },
  );
}
