import { getWorkspace } from "./workspace-context.js";
// Mini client Upstash Redis (API REST), sans dépendance.
// Vercel (intégration Upstash) injecte KV_REST_API_URL / KV_REST_API_TOKEN.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export const hasDb = () => Boolean(URL_ && TOKEN);

export async function pipe(cmds, { signal } = {}) {
  const r = await fetch(URL_.replace(/\/$/, "") + "/pipeline", {
    method: "POST", signal,
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmds.map(c => c.map(String)))
  });
  if (!r.ok) throw new Error("redis http " + r.status);
  const j = await r.json();
  return j.map(x => { if (x.error) throw new Error(x.error); return x.result; });
}

export const hobj = arr => {
  const o = {};
  if (Array.isArray(arr)) for (let i = 0; i < arr.length; i += 2) o[arr[i]] = arr[i + 1];
  else if (arr && typeof arr === "object") Object.assign(o, arr);
  return o;
};

// L’accès est fermé tant que le code coloc n’est pas configuré.
export function checkCode(req) {
  const workspace = getWorkspace();
  if (workspace) return workspace.member !== null;
  const c = process.env.COLOC_CODE;
  if (!c || !c.trim()) return false;
  return String(req.headers["x-coloc-code"] || "").trim().toLowerCase() === c.trim().toLowerCase();
}

export function body(req) {
  if (!req.body) return {};
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch { return {}; } }
  return req.body;
}

// Rotation dimanche → samedi, selon la date civile de Paris (changements d’heure inclus).
export { weekAt as currentWeek } from "./week.js";
