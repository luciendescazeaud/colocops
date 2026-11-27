import { readFileSync } from "node:fs";
import { hasDb, pipe } from "./db.js";
import { parisDate } from "./week.js";

export function context() {
  try { return readFileSync(new URL("../context.md", import.meta.url), "utf8"); }
  catch { return "Tu es l’assistant d’une colocation. Réponds en français."; }
}

export const LLM_FEATURES = ["chat", "fix", "une", "receipt", "probe"];
const PREFIXES = { primary: "LLM_", fallback: "LLM_FALLBACK_" };

function configuration(provider) {
  const prefix = PREFIXES[provider];
  if (!prefix) return null;
  const key = process.env[prefix + "API_KEY"];
  const model = process.env[prefix + "MODEL"];
  if (!key || !model) return null;
  try {
    const url = new URL(process.env[prefix + "API_URL"]);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
    url.pathname = url.pathname.replace(/\/+$/, "") + "/chat/completions";
    return { url, key, model };
  } catch { return null; }
}

export function llmProviders(only) {
  return (only ? [only] : Object.keys(PREFIXES)).filter(configuration);
}
export const hasKey = () => llmProviders().length > 0;

export async function recordLlm(feature, counters) {
  if (!hasDb() || !LLM_FEATURES.includes(feature)) return;
  const key = `colocops:llm:${parisDate()}:${feature}`;
  try {
    await pipe([...Object.entries(counters).map(([field, value]) => ["HINCRBY", key, field, value]), ["EXPIRE", key, 30 * 86400]],
      { signal: AbortSignal.timeout(850) });
  } catch { /* Les mesures ne bloquent pas l’usage. */ }
}

function requestBody({ system, messages, schema, image, maxTokens, temperature }, model) {
  const turns = messages.map(({ role, text }) => ({ role, content: text }));
  if (image && turns.at(-1)?.role === "user") {
    const last = turns.at(-1);
    last.content = [{ type: "text", text: last.content }, { type: "image_url", image_url: { url: image } }];
  }
  return {
    model,
    messages: [...(system ? [{ role: "system", content: system }] : []), ...turns],
    ...(maxTokens ? { max_tokens: maxTokens } : {}),
    ...(temperature !== undefined ? { temperature } : {}),
    ...(schema ? { response_format: { type: "json_schema", json_schema: { ...schema, strict: true } } } : {})
  };
}

function parseJson(text) {
  try { return JSON.parse(text); }
  catch { return null; }
}

export async function chat(opts, { feature, only, providers = llmProviders(only), fallbackAttempt = false,
  acceptsJson, timeoutMs = 16000 } = {}) {
  const started = Date.now(), deadline = started + timeoutMs;
  const reserve = Math.min(5000, Math.floor(timeoutMs / 3));
  const counters = { calls: 0, failures: 0, fallback: 0, ms: 0, inputTokens: 0, outputTokens: 0 };
  let answer = { status: 503, reason: "configuration" };
  for (const [index, provider] of providers.entries()) {
    const config = configuration(provider);
    const ms = deadline - Date.now() - (index + 1 < providers.length ? reserve : 0);
    if (!config || ms < 100) continue;
    const start = Date.now(), fallback = fallbackAttempt || index > 0;
    const signal = AbortSignal.timeout(ms);
    counters.calls++;
    if (fallback) counters.fallback++;
    try {
      const response = await fetch(config.url, {
        method: "POST", signal, redirect: "error",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + config.key },
        body: JSON.stringify(requestBody(opts, config.model))
      });
      const data = response.ok ? await response.json() : null;
      counters.inputTokens += Number(data?.usage?.prompt_tokens) || 0;
      counters.outputTokens += Number(data?.usage?.completion_tokens) || 0;
      const text = data?.choices?.[0]?.message?.content;
      const json = typeof text === "string" && opts.schema ? parseJson(text) : null;
      const valid = opts.schema ? json !== null && (!acceptsJson || acceptsJson(json)) : typeof text === "string" && !!text.trim();
      answer = { status: response.ok ? (valid ? 200 : 502) : response.status, text, json,
        reason: response.ok ? (valid ? undefined : "invalid_response") : "http" };
    } catch {
      answer = { status: signal.aborted ? 504 : 503, reason: signal.aborted ? "timeout" : "network" };
    }
    if (answer.status !== 200) counters.failures++;
    if (feature === "chat" || feature === "receipt" || feature === "probe")
      console.info(JSON.stringify({ feature, provider, status: answer.status, reason: answer.reason, ms: Date.now() - start, fallback }));
    if (answer.status === 200) break;
  }
  counters.ms = Date.now() - started;
  if (counters.calls) await recordLlm(feature, counters);
  return { ...answer, ms: counters.ms };
}
