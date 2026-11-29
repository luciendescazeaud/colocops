import { COLOC } from "./household.mjs";
import { PURPOSES } from "./setup-model.mjs";

const SESSION_KEY = "colocops-installation-session";
const PREVIEW_KEY = "colocops-onboarding-demo";

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export const sessionToken = () => read(SESSION_KEY)?.token || "";
export const saveSession = token => save(SESSION_KEY, { token });
export const savePreview = (id, config) => save(PREVIEW_KEY, { id, config });
export const purposeRoute = focus => PURPOSES.find(purpose => purpose.id === focus)?.route || "#semaine";
export const purposeAction = focus => PURPOSES.find(purpose => purpose.id === focus)?.action || "";

export async function setupRequest(payload, { owner = false, token = sessionToken() } = {}) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 5000);
  try {
    const response = await fetch(owner ? "/api/setup?view=owner" : "/api/setup", {
      method: payload ? "POST" : "GET",
      headers: { "Content-Type": "application/json", "x-coloc-code": token },
      body: payload ? JSON.stringify(payload) : undefined,
      cache: "no-store",
      signal: abort.signal
    });
    const json = response.headers.get("Content-Type")?.includes("json");
    const result = json ? await response.json() : {};
    return { ...result, http: response.status };
  } catch {
    return { http: 0 };
  } finally {
    clearTimeout(timer);
  }
}

export function appLink({ config, demo, sample = false }) {
  const query = demo ? (sample ? "?demo=sample" : "?demo=local") : "";
  return "/" + query + purposeRoute(config.focus);
}

export async function appEntry() {
  const demo = new URLSearchParams(location.search).get("demo");
  if (demo === "sample") return { mode: "demo", config: COLOC, member: 0, id: "sample" };
  if (demo === "local") {
    const preview = read(PREVIEW_KEY);
    if (preview?.id && preview.config) return { mode: "demo", ...preview, member: 0 };
    location.replace("/start.html");
    return null;
  }
  const token = sessionToken();
  const result = await setupRequest(undefined, { token });
  if (result.status === "ready") return { mode: "managed", config: result.config, member: result.member, id: result.id, token };
  if (result.status === "legacy") return { mode: "legacy", config: COLOC };
  if (["join_required", "setup_required", "unavailable"].includes(result.status) || token || !location.hash) {
    location.replace("/start.html");
    return null;
  }
  return { mode: "legacy", config: COLOC };
}
