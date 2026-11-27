import { body, checkCode, hasDb } from "../db.js";
import { fridgeEvent, projectFridge } from "../fridge.js";
import { appendReceiptEvent, readReceiptLedger } from "../receipt-redis.js";

function response(events) {
  const state = projectFridge(events);
  const settlements = new Set(state.settlements.map(e => e.id));
  const journal = events.filter(e => {
    if (e.kind === "receipt" || e.kind === "correct") return Boolean(state.tickets[e.ticket.id]);
    if (e.kind === "consume" || e.kind === "close") return Boolean(state.products[e.product]);
    return e.kind === "settle" && settlements.has(e.id);
  }).reverse();
  return { ...state, journal };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, private");
  if (!["GET", "POST"].includes(req.method)) return res.status(405).json({ error: "method" });
  if (!checkCode(req)) return res.status(401).json({ error: "code" });
  if (!hasDb()) return res.status(503).json({ error: "nodb" });
  try {
    if (req.method === "GET") return res.json(response((await readReceiptLedger()).events));
    const request = body(req);
    for (let attempt = 0; attempt < 4; attempt++) {
      const snapshot = await readReceiptLedger();
      const { error, event, previous } = fridgeEvent(snapshot.events, request, Date.now());
      if (error) {
        const status = { owner: 403, notfound: 404, id: 409, stale: 409, used: 409, closed: 409, conflict: 409, mealChanged: 409, mealStock: 409 }[error] || 400;
        return res.status(status).json({ error });
      }
      if (previous) return res.json(response(snapshot.events));
      if (await appendReceiptEvent(snapshot, event)) return res.json(response([...snapshot.events, event]));
    }
    return res.status(409).json({ error: "retry" });
  } catch {
    return res.status(503).json({ error: "server" });
  }
}
