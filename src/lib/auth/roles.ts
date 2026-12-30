export type Role = "CUSTOMER" | "STAFF" | "ADMIN";
export const isStaffRole = (r: unknown): r is "STAFF" | "ADMIN" => r === "STAFF" || r === "ADMIN";
