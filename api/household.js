import { workspaceRoute } from "../lib/workspaces.js";
// Une seule Vercel Function pour les trois URL publiques des tickets, du frigo et des mesures.
import fridge from "../lib/routes/fridge.js";
import llm from "../lib/routes/llm.js";
import receipt from "../lib/routes/receipt.js";

const handlers = new Map([["fridge", fridge], ["llm", llm], ["receipt", receipt]]);

async function handler(req, res) {
  const pathname = new URL(req.url || "/", "http://localhost").pathname;
  const name = pathname === "/api/household" ? req.query?.__vitrine_route : pathname.slice("/api/".length);
  const dispatch = pathname.startsWith("/api/") && handlers.get(name);
  if (!dispatch) return res.status(404).json({ error: "route" });
  return dispatch(req, res);
}

export default workspaceRoute(handler);
