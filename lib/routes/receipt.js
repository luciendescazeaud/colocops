import { isPerson } from "../../public/household.mjs";
import { body, checkCode, hasDb, hobj, pipe } from "../db.js";
import { receiptProviders, scanReceipt } from "../receipt-extraction.js";
import { receiptApplyNames, receiptIdOk, validateReceipt } from "../receipt.js";
import { projectFridge } from "../fridge.js";
import { appendReceiptEvent, readReceiptLedger } from "../receipt-redis.js";

const isP = isPerson;
const validImage = image => typeof image === "string" && image.length <= 2600000 &&
  /^data:image\/jpeg;base64,\/9j\/[a-z0-9+/]+={0,2}$/i.test(image);

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, private");
  if (!["GET", "POST"].includes(req.method)) return res.status(405).json({ error: "method" });
  if (!checkCode(req)) return res.status(401).json({ error: "code" });
  if (!hasDb()) return res.status(503).json({ error: "nodb" });
  try {
    if (req.method === "GET") {
      const { events } = await readReceiptLedger();
      return res.json({ tickets: Object.values(projectFridge(events).tickets).sort((a, b) => b.t - a.t) });
    }
    const b = body(req);
    if (!isP(b.p)) return res.status(400).json({ error: "person" });
    if (b.a === "extract") {
      if (!validImage(b.image)) return res.status(400).json({ error: "image" });
      if (!receiptProviders().length) return res.status(503).json({ error: "nokey" });
      const [allowed, raw] = await pipe([["SET", `colocops:receipt:scan:${b.p}`, "1", "NX", "EX", 15], ["HGETALL", "colocops:ess"]]);
      if (allowed !== "OK") return res.status(429).json({ error: "rate" });
      const ess = Object.values(hobj(raw)).flatMap(s => { try { return [JSON.parse(s)]; } catch { return []; } });
      const { draft, status } = await scanReceipt(b.image, ess);
      if (draft) {
        // Une panne de l’historique ne doit pas empêcher de relire le ticket scanné.
        const history = await readReceiptLedger(false, { signal: AbortSignal.timeout(1200) }).catch(() => null);
        if (history) {
          const { events } = history;
          const { tickets } = projectFridge(events);
          const reviewed = events.slice().reverse()
            .filter(e => e.ticket && tickets[e.ticket.id]?.version === (e.id || e.ticket.id))
            .map(e => e.ticket);
          receiptApplyNames(draft, reviewed, ess);
        }
        return res.json({ draft });
      }
      if (status === 429) return res.status(429).json({ error: "provider_rate" });
      if ([401, 403, 404].includes(status)) return res.status(503).json({ error: "provider_config" });
      if (status === 504) return res.status(503).json({ error: "provider_timeout" });
      if (status === 503) return res.status(503).json({ error: "provider_unavailable" });
      return res.status(502).json({ error: "extract" });
    }
    if (b.a !== "save" || !receiptIdOk(b.id)) return res.status(400).json({ error: "action" });
    const ticket = validateReceipt(b.draft, b.p, b.id, Date.now());
    if (!ticket) return res.status(400).json({ error: "check" });
    for (let attempt = 0; attempt < 4; attempt++) {
      const snapshot = await readReceiptLedger(true);
      const previous = snapshot.events.find(e => e.kind === "receipt" && e.ticket.id === b.id);
      if (previous) {
        if (previous.ticket.p !== b.p) return res.status(409).json({ error: "id" });
        const deleted = snapshot.events.some(e => e.kind === "receiptDelete" && e.ticketId === b.id);
        return deleted ? res.status(409).json({ error: "deleted" }) : res.json({ ticket: previous.ticket });
      }
      if (await appendReceiptEvent(snapshot, { kind: "receipt", ticket }, true)) return res.json({ ticket });
    }
    return res.status(409).json({ error: "retry" });
  } catch {
    return res.status(503).json({ error: "server" });
  }
}
