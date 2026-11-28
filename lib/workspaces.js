import { createHmac, timingSafeEqual } from "node:crypto";
import { body, hasDb, pipe } from "./db.js";
import { getWorkspace, runInWorkspace } from "./workspace-context.js";

const RECORD_KEY = "colocops:workspace";
const EVENTS_PREFIX = "colocops:onboarding:";
const idPattern = /^[a-f0-9]{32}$/;
const timestamp = () => String(Date.now());

export function setupSecret() {
  const key = process.env.COLOC_SETUP_TOKEN?.trim();
  return key?.length >= 24 && /^[a-zA-Z0-9_-]+$/.test(key) ? key : "";
}

// Réglages serveur à corriger, sans jamais renvoyer leur valeur.
export function setupProblems() {
  const problems = [];
  if (process.env.COLOC_SETUP_TOKEN && !setupSecret()) problems.push("setup_token");
  if (!hasDb()) problems.push("database");
  return problems;
}

export async function readWorkspace() {
  if (!hasDb()) return null;
  const [raw] = await pipe([["GET", RECORD_KEY]]);
  return raw === null ? null : JSON.parse(raw);
}

export async function createWorkspace(record) {
  const [result] = await pipe([["SET", RECORD_KEY, JSON.stringify(record), "NX"]]);
  return result === "OK" ? record : readWorkspace();
}

export function recordMilestone(type, person) {
  const suffix = person === undefined ? type : type + ":" + person;
  return pipe([["SET", EVENTS_PREFIX + suffix, timestamp(), "NX"]], { signal: AbortSignal.timeout(750) });
}

export async function readMilestones(record) {
  const members = record.config.members;
  const qualified = ["opened", "joined", "first_value", "first_action"];
  const fields = ["started", ...qualified.flatMap(event => members.map((_, person) => event + ":" + person))];
  const values = await pipe(fields.map(field => ["GET", EVENTS_PREFIX + field]));
  const starts = Number(values[0]) || null;
  const result = { started: starts, created: record.createdAt };
  qualified.forEach((event, index) => {
    result[event] = members.map((_, person) => Number(values[1 + index * members.length + person]) || null);
  });
  return result;
}

export function matchesSecret(input, expected) {
  if (typeof input !== "string" || input.length !== expected.length) return false;
  const left = Buffer.from(input), right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function signedToken(record, kind, person) {
  const payload = [kind, record.id, person].join(".");
  const signature = createHmac("sha256", setupSecret()).update(payload).digest("base64url");
  return payload + "." + signature;
}

export function memberFor(record, token, kind) {
  if (typeof token !== "string" || token.length > 100 || !setupSecret() || !record) return null;
  const match = /^(invite|session)\.([a-f0-9]{32})\.([0-5])\.([a-zA-Z0-9_-]{43})$/.exec(token);
  if (!match || match[1] !== kind || match[2] !== record.id) return null;
  const person = Number(match[3]);
  if (person >= record.config.members.length || !matchesSecret(token, signedToken(record, kind, person))) return null;
  return person;
}

export const validWorkspaceId = value => typeof value === "string" && idPattern.test(value);

export function workspaceRoute(handler, { cron = false } = {}) {
  return async (req, res) => {
    if (!process.env.COLOC_SETUP_TOKEN) return handler(req, res);
    res.setHeader("Cache-Control", "no-store, private");
    const problems = setupProblems();
    if (problems.length) return res.status(503).json({ error: "setup_unavailable", problems });
    let record;
    try { record = await readWorkspace(); }
    catch { return res.status(503).json({ error: "store" }); }
    if (!record) return res.status(409).json({ error: "setup_required" });
    if (cron) return runInWorkspace(record, null, () => handler(req, res));
    const person = memberFor(record, req.headers?.["x-coloc-code"], "session");
    if (person === null) return res.status(401).json({ error: "code" });
    const data = req.method === "POST" ? body(req) : null;
    if (data && Object.hasOwn(data, "p") && data.p !== person)
      return res.status(403).json({ error: "profile" });
    if (req.method === "GET" && req.query?.p !== undefined && String(req.query.p) !== String(person))
      return res.status(403).json({ error: "profile" });
    return runInWorkspace(record, person, () => handler(req, res));
  };
}

export async function recordFirstAction() {
  const workspace = getWorkspace();
  if (workspace?.member === undefined || workspace.member === null) return;
  try { await recordMilestone("first_action", workspace.member); } catch {}
}
