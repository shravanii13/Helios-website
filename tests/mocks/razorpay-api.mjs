/**
 * A tiny stand-in for Razorpay's REST API (Orders, Payments, Refunds), for tests.
 * The app talks to it when RAZORPAY_API_BASE=http://localhost:<port>/v1 (honoured
 * for localhost only). It checks Basic auth is present and keeps state in memory.
 *
 *   node tests/mocks/razorpay-api.mjs 3199     # standalone (Playwright webServer)
 *   import { startMockRazorpay } from "./razorpay-api.mjs"   # in Vitest
 */
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";

const id = (prefix) => `${prefix}_MOCK${randomBytes(7).toString("hex").toUpperCase()}`;

export function startMockRazorpay(port = 0) {
  const state = { orders: new Map(), refunds: new Map(), calls: [] };
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString() || "{}") : {};
    const send = (status, json) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(json));
    };
    state.calls.push({ method: req.method, url: req.url, body });
    if (req.url === "/health") return send(200, { ok: true });
    if (!req.headers.authorization?.startsWith("Basic ")) return send(401, { error: { description: "Authentication failed" } });

    if (req.method === "POST" && req.url === "/v1/orders") {
      if (!Number.isInteger(body.amount) || body.amount < 100) return send(400, { error: { description: "amount must be at least 100 paise" } });
      const order = { id: id("order"), entity: "order", amount: body.amount, currency: body.currency, receipt: body.receipt, status: "created", notes: body.notes };
      state.orders.set(order.id, order);
      return send(200, order);
    }
    const pay = req.url?.match(/^\/v1\/payments\/([^/]+)(\/refund)?$/);
    if (pay && req.method === "GET" && !pay[2]) return send(200, { id: pay[1], status: "captured", amount: 0 });
    if (pay && req.method === "POST" && pay[2]) {
      const refund = { id: id("rfnd"), entity: "refund", payment_id: decodeURIComponent(pay[1]), amount: body.amount, status: "processed", notes: body.notes };
      state.refunds.set(refund.id, refund);
      return send(200, refund);
    }
    send(404, { error: { description: "not found in mock" } });
  });
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const p = server.address().port;
      resolve({ url: `http://localhost:${p}/v1`, port: p, state, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop())) {
  const port = Number(process.argv[2] ?? 3199);
  startMockRazorpay(port).then((m) => console.log(`mock Razorpay API on ${m.url}`));
}
