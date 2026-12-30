import { localStorage, verifyLocalSignature } from "@/lib/storage/local";

const TYPES: Record<string, string> = { webp: "image/webp", jpg: "image/jpeg", png: "image/png", pdf: "application/pdf", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };

/** GET /api/files?k&e&s[&n]: the local adapter's signed, expiring download URL (development only). */
export async function GET(req: Request) {
  if ((process.env.STORAGE_DRIVER ?? "local") !== "local") return new Response("Not found", { status: 404 });
  const q = new URL(req.url).searchParams;
  const key = q.get("k") ?? "";
  if (!key.startsWith("uploads/") || !verifyLocalSignature(["get", key], q.get("s"), q.get("e"))) {
    return new Response("Link invalid or expired", { status: 403 });
  }
  try {
    const body = await localStorage.getObject(key);
    const name = q.get("n");
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": TYPES[key.split(".").pop() ?? ""] ?? "application/octet-stream",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        ...(name ? { "Content-Disposition": `inline; filename="${name.replace(/[^\w.\- ]/g, "_")}"` } : {}),
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
