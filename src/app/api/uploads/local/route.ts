import { localStorage, verifyLocalSignature } from "@/lib/storage/local";

/**
 * PUT /api/uploads/local?k&t&m&e&s: the local adapter's stand-in for a cloud
 * signed upload URL (development only). Verifies the signature, enforces the
 * size cap and writes the file to staging.
 */
export async function PUT(req: Request) {
  if ((process.env.STORAGE_DRIVER ?? "local") !== "local") return new Response("Not found", { status: 404 });
  const q = new URL(req.url).searchParams;
  const key = q.get("k") ?? "";
  const type = q.get("t") ?? "";
  const max = q.get("m") ?? "0";
  if (!key.startsWith("staging/") || !verifyLocalSignature(["put", key, type, max], q.get("s"), q.get("e"))) {
    return new Response("Invalid or expired upload URL", { status: 403 });
  }
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > Number(max)) return new Response("Too large", { status: 413 });
  const body = Buffer.from(await req.arrayBuffer());
  if (body.length > Number(max)) return new Response("Too large", { status: 413 });
  await localStorage.putObject(key, body, type);
  return new Response(null, { status: 200 });
}
