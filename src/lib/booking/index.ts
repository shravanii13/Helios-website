import "server-only";
import { db } from "@/lib/db";
import { createBookingEngine } from "./engine";

/** The app's booking engine, bound to the shared Prisma client. */
export const booking = createBookingEngine(db);
export { HOLD_MINUTES } from "./engine";
