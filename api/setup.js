import { body, currentWeek } from "../lib/db.js";
import { makeSetupConfig } from "../public/setup-model.mjs";
import { createWorkspace, matchesSecret, memberFor, readMilestones, readWorkspace,
  recordMilestone, setupProblems, setupSecret, signedToken, validWorkspaceId } from "../lib/workspaces.js";

const sessionResponse = (record, member) => ({
  status: "ready", config: record.config, member, token: signedToken(record, "session", member)
});
const observe = (...args) => recordMilestone(...args).catch(() => {});
function ownerDetails(record) {
  return record.config.members.slice(1).map((name, index) => ({
    name, token: signedToken(record, "invite", index + 1)
  }));
}

export default async function setup(req, res) {
  res.setHeader("Cache-Control", "no-store, private");
  if (!["GET", "POST"].includes(req.method)) return res.status(405).json({ error: "method" });
  if (!process.env.COLOC_SETUP_TOKEN) return res.json({ status: "legacy" });
  const problems = setupProblems();
  if (problems.length) return res.status(503).json({ status: "unavailable", problems });
  const secret = setupSecret();
  try {
    const record = await readWorkspace();
    const member = memberFor(record, req.headers?.["x-coloc-code"], "session");

    if (req.method === "GET") {
      if (req.query?.view === "owner") {
        if (member !== 0) return res.status(403).json({ error: "owner" });
        const milestones = await readMilestones(record).catch(() => null);
        return res.json({ status: "ready", config: record.config, invitations: ownerDetails(record), milestones });
      }
      return res.json(member === null
        ? { status: record ? "join_required" : "setup_required" }
        : { status: "ready", config: record.config, member, id: record.id });
    }

    const payload = body(req) || {};
    if (payload.action === "start" || payload.action === "create") {
      if (!matchesSecret(payload.secret, secret)) return res.status(403).json({ error: "installation" });
      if (payload.action === "start") {
        if (!record) await observe("started");
        return res.json(record ? sessionResponse(record, 0) : { status: "setup_required" });
      }
      if (record && record.id !== payload.id) return res.status(409).json({ error: "already_created" });
      if (record) return res.json(sessionResponse(record, 0));
      if (!validWorkspaceId(payload.id)) return res.status(400).json({ error: "id" });
      let config;
      try { config = { ...makeSetupConfig(payload.draft), rotationStart: currentWeek() }; }
      catch (error) { return res.status(400).json({ error: "configuration", message: error.message }); }
      const saved = await createWorkspace({ id: payload.id, createdAt: Date.now(), config });
      if (saved?.id !== payload.id) return res.status(409).json({ error: "already_created" });
      return res.json(sessionResponse(saved, 0));
    }

    if (payload.action === "preview" || payload.action === "join") {
      const guest = memberFor(record, payload.invitation, "invite");
      if (guest === null || guest === 0) return res.status(403).json({ error: "invitation" });
      await observe("opened", guest);
      if (payload.action === "preview") return res.json({ name: record.config.name, profile: record.config.members[guest], focus: record.config.focus });
      await observe("joined", guest);
      return res.json(sessionResponse(record, guest));
    }

    if (payload.action === "first_value") {
      if (member === null) return res.status(401).json({ error: "code" });
      await observe("first_value", member);
      return res.json({ ok: true });
    }

    return res.status(400).json({ error: "action" });
  } catch {
    return res.status(503).json({ error: "store" });
  }
}
