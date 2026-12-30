import { describe, expect, it } from "vitest";
import { chatFetch, offlineAnswer, SAVED_QUESTIONS, type SavedAnswers } from "@/lib/chat/offline";

const saved: SavedAnswers = { price: { text: "Mining: ₹7.2 L", cards: [{ type: "link", href: "/vehicles/variants", label: "Compare variants" }] }, warranty: { text: "Warranty is not confirmed yet.", cards: [] } };
const ask = (message: string) => ({ method: "POST", body: JSON.stringify({ message }) });
const run = async (send: typeof fetch, message = "Compare the GT27 variants", timeoutMs?: number) => (await chatFetch("/api/chat", ask(message), saved, send, timeoutMs)).text();
const RAW = /Failed to fetch|TypeError|ECONN|<html|Internal Server Error|secret detail/;

describe("the chat when the server lets it down", () => {
  const failures: [string, typeof fetch][] = [
    ["is unreachable", async () => { throw new TypeError("Failed to fetch"); }],
    ["answers 500", async () => new Response("Internal Server Error: secret detail", { status: 500 })],
    ["answers 502 with a web page", async () => new Response("<html>bad gateway</html>", { status: 502, headers: { "content-type": "text/html" } })],
    ["is cut off halfway", async () => new Response('data: {"type":"start"}\n\ndata: {"type":"text-del', { status: 200 })],
    ["drops the connection while replying", async () => new Response(new ReadableStream({ start: (c) => c.error(new TypeError("network error")) }))],
  ];
  for (const [name, send] of failures) {
    it(`gives the saved FAQ answer when it ${name}`, async () => {
      const body = await run(send);
      expect(body).toContain("Mining: ₹7.2 L");
      expect(body).toContain('"reason":"offline"');
      expect(body).not.toMatch(RAW);
    });
  }

  it("gives up on a server that hangs", async () => {
    const hang: typeof fetch = (_, init) => new Promise((_, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason)));
    expect(await run(hang, "warranty?", 20)).toContain("Warranty is not confirmed yet.");
  });

  it("passes on a complete reply and the site's own polite refusals", async () => {
    const good = 'data: {"type":"start"}\n\ndata: {"type":"finish"}\n\n';
    expect(await run(async () => new Response(good))).toBe(good);
    const busy = await run(async () => new Response("Please wait a few minutes.", { status: 429, headers: { "content-type": "text/plain; charset=utf-8" } }));
    expect(busy).toContain("Please wait a few minutes.");
    expect(busy).toContain('"reason":"notice"');
  });

  it("doesn't answer a personal lookup or an unknown question from saved text", () => {
    for (const q of ["warranty for THRGT27X001, 9812345678", "price for a@b.com", "what's the weather"]) expect(offlineAnswer(q, saved).text, q).toContain("can't look that up right now");
    expect(SAVED_QUESTIONS).not.toContain("Talk to a person");
  });
});
