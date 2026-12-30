"use client";

import { useId, useRef, useState } from "react";
import { FileText, Film, ImageIcon, Loader2, Paperclip, X } from "lucide-react";
import { cn } from "cn";

type Item = { id: string; name: string; size: number; type: string; status: "uploading" | "done" | "error"; token?: string; error?: string; preview?: string };

/**
 * Upload files straight to private storage (sign → PUT → finalize). Finished
 * uploads are submitted with the form as hidden `name` inputs holding signed
 * tokens; the server re-checks every token before attaching it.
 */
export function FileUploader({
  purpose,
  name = "uploads",
  label,
  hint,
  accept,
  maxFiles,
  onBusyChange,
}: {
  purpose: "SERVICE_PHOTO" | "INVOICE" | "CLAIM_MEDIA" | "RFQ_DRAWING";
  name?: string;
  label: string;
  hint: string;
  accept: string;
  maxFiles: number;
  onBusyChange?: (busy: boolean) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const patch = (key: string, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === key ? { ...x, ...p } : x)));

  async function upload(file: File, key: string) {
    try {
      const sign = await fetch("/api/uploads/sign", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ purpose, contentType: file.type, size: file.size }) });
      const s = await sign.json();
      if (!sign.ok) throw new Error(s.error ?? "Upload refused");
      const put = await fetch(s.put.url, { method: "PUT", headers: s.put.headers, body: file });
      if (!put.ok) throw new Error("Upload failed. Please try again.");
      const fin = await fetch("/api/uploads/finalize", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket: s.ticket, name: file.name }) });
      const f = await fin.json();
      if (!fin.ok) throw new Error(f.error ?? "Upload failed");
      patch(key, { status: "done", token: f.token });
    } catch (e) {
      patch(key, { status: "error", error: (e as Error).message });
    }
  }

  async function onPick(files: FileList | null) {
    if (!files) return;
    const room = maxFiles - items.filter((i) => i.status !== "error").length;
    const picked = Array.from(files).slice(0, Math.max(0, room));
    const added: Item[] = picked.map((f) => ({
      id: crypto.randomUUID(),
      name: f.name,
      size: f.size,
      type: f.type,
      status: "uploading",
      preview: f.type.startsWith("image/") ? URL.createObjectURL(f) : undefined,
    }));
    setItems((xs) => [...xs, ...added]);
    onBusyChange?.(true);
    await Promise.all(picked.map((f, i) => upload(f, added[i].id)));
    onBusyChange?.(false);
    if (input.current) input.current.value = "";
  }

  const count = items.filter((i) => i.status !== "error").length;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <label
          htmlFor={id}
          className={cn(
            "inline-flex min-h-11 cursor-pointer items-center gap-2 border border-dashed border-steel-line px-4 text-sm hover:border-helios-yellow has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus)]",
            count >= maxFiles && "pointer-events-none opacity-50",
          )}
        >
          <Paperclip aria-hidden="true" className="size-4" /> {label}
          <input
            ref={input}
            id={id}
            type="file"
            accept={accept}
            multiple={maxFiles > 1}
            disabled={count >= maxFiles}
            onChange={(e) => onPick(e.target.files)}
            className="sr-only"
            aria-describedby={`${id}-hint`}
          />
        </label>
        <span id={`${id}-hint`} className="text-sm text-steel">
          {hint} ({count}/{maxFiles})
        </span>
      </div>
      {items.length > 0 && (
        <ul className="space-y-2" aria-live="polite">
          {items.map((it) => (
            <li key={it.id} className="flex items-center gap-3 border border-graphite bg-carbon p-2 text-sm">
              {it.preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
                <img src={it.preview} alt="" className="size-10 object-cover" />
              ) : (
                <span className="grid size-10 place-items-center bg-graphite">
                  {it.type.startsWith("video/") ? <Film aria-hidden="true" className="size-4" /> : it.type === "application/pdf" ? <FileText aria-hidden="true" className="size-4" /> : <ImageIcon aria-hidden="true" className="size-4" />}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate">{it.name}</span>
                <span className={cn("block text-xs", it.status === "error" ? "text-destructive" : "text-steel")}>
                  {it.status === "uploading" && (
                    <span className="inline-flex items-center gap-1">
                      <Loader2 aria-hidden="true" className="size-3 animate-spin" /> Uploading…
                    </span>
                  )}
                  {it.status === "done" && `Uploaded · ${(it.size / 1024 / 1024).toFixed(1)} MB`}
                  {it.status === "error" && it.error}
                </span>
              </span>
              {it.token && <input type="hidden" name={name} value={it.token} />}
              <button
                type="button"
                onClick={() => setItems((xs) => xs.filter((x) => x.id !== it.id))}
                aria-label={`Remove ${it.name}`}
                className="grid size-11 place-items-center text-steel hover:text-bone"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
