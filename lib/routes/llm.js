import { checkCode, hasDb, hobj, pipe } from "../db.js";
import { LLM_FEATURES } from "../llm.js";
import { parisDate } from "../week.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, private");
  if (req.method !== "GET") return res.status(405).json({ error: "method" });
  if (!process.env.COLOC_CODE || !checkCode(req)) return res.status(401).json({ error: "code" });
  if (!hasDb()) return res.status(503).json({ error: "nodb" });

  const date = req.query?.date || parisDate();
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: "date" });
  try {
    const rows = await pipe(LLM_FEATURES.map(feature => ["HGETALL", `colocops:llm:${date}:${feature}`]));
    return res.json({ date, functions: Object.fromEntries(LLM_FEATURES.map((f, i) => [
      f, Object.fromEntries(Object.entries(hobj(rows[i])).map(([k, v]) => [k, Number(v)]))
    ])) });
  } catch {
    return res.status(503).json({ error: "redis" });
  }
}
