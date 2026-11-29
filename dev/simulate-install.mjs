// Simule l’installation d’une coloc comme le décrit le README, depuis une copie fraîche du dépôt.
// Usage : npm run simulate:install
// 1. Copie la dernière révision commitée, comme « Use this template ».
// 2. Génère COLOC_SETUP_TOKEN avec la commande du README.
// 3. Lance le serveur local avec une base simulée et rejoue, par HTTP uniquement :
//    jeton mal formé, création par l’organisateur, invitation, adhésion et première action d’un invité.
// Aucun service externe n’est contacté. Les données sont fictives et la copie est supprimée à la fin.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const copy = mkdtempSync(join(tmpdir(), "colocops-installation-"));
const servers = new Set();
let failures = 0;

function check(label, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${label}${!ok && detail ? ` · ${detail}` : ""}`);
  if (!ok) failures++;
  return ok;
}
const section = title => console.log(`\n${title}`);

function freePort(port = 8850) {
  const free = p => new Promise(resolve => {
    const server = net.createServer().once("error", () => resolve(false))
      .once("listening", () => server.close(() => resolve(true))).listen(p, "127.0.0.1");
  });
  return (async () => {
    for (let p = port; p < port + 400; p += 20) if (await free(p) && await free(p + 10)) return p;
    throw new Error("aucun port libre pour la simulation");
  })();
}

// Environnement d’un hébergement neuf : seules les variables passées ici existent.
async function startServer(env) {
  const port = await freePort();
  const child = spawn(process.execPath, ["dev/server.mjs"], {
    cwd: copy, stdio: ["ignore", "pipe", "pipe"],
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), ...env }
  });
  servers.add(child);
  let log = "";
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("le serveur n’a pas démarré :\n" + log)), 10000);
    child.stdout.on("data", chunk => { log += chunk; if (log.includes("http://127.0.0.1")) { clearTimeout(timer); resolve(); } });
    child.stderr.on("data", chunk => { log += chunk; });
    child.once("exit", code => { clearTimeout(timer); reject(new Error(`le serveur s’est arrêté (${code}) :\n${log}`)); });
  });
  const base = `http://127.0.0.1:${port}`;
  const call = async (path, { body, token, method } = {}) => {
    const response = await fetch(base + path, {
      method: method || (body ? "POST" : "GET"),
      headers: { "Content-Type": "application/json", ...(token && { "x-coloc-code": token }) },
      body: body && JSON.stringify(body)
    });
    const type = response.headers.get("content-type") || "";
    return { code: response.status, data: type.includes("json") ? await response.json() : await response.text() };
  };
  return { base, call, stop: () => { child.removeAllListeners("exit"); child.kill(); servers.delete(child); } };
}

try {
  section("Copie fraîche du template");
  execFileSync("git", ["clone", "--quiet", root, copy]);
  const head = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: copy, encoding: "utf8" }).trim();
  const dirty = execFileSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" }).trim();
  check(`révision ${head} copiée`, true);
  if (dirty) console.log("  Les modifications non commitées ne font pas partie de la copie.");
  const tracked = execFileSync("git", ["ls-files"], { cwd: copy, encoding: "utf8" }).split("\n");
  check("aucun fichier .env ni dossier private/ suivi",
    !tracked.some(file => /(^|\/)\.env(?!\.example$)/.test(file) || file.startsWith("private/")));
  check("configuration publique et manifeste synchronisés", (() => {
    try { execFileSync(process.execPath, ["dev/sync-config.mjs", "--check"], { cwd: copy, stdio: "pipe" }); return true; }
    catch { return false; }
  })());

  section("Variables serveur");
  const readme = readFileSync(join(copy, "README.md"), "utf8");
  const command = /`node -e "([^"]+)"`/.exec(readme)?.[1];
  const token = command ? execFileSync(process.execPath, ["-e", command], { encoding: "utf8" }).trim() : "";
  check("le README donne une commande de jeton", Boolean(command));
  check("le jeton généré est accepté (24 caractères URL-safe ou plus)", /^[A-Za-z0-9_-]{24,}$/.test(token), token.length + " caractères");

  section("Installation mal configurée");
  {
    const server = await startServer({ COLOC_SETUP_TOKEN: "trop-court" });
    const setup = await server.call("/api/setup");
    check("l’API indique le jeton à corriger", setup.code === 503 && setup.data.problems?.join() === "setup_token", JSON.stringify(setup.data));
    const start = await server.call("/start.html");
    check("la page d’accueil reste servie", start.code === 200 && start.data.includes("start.mjs"));
    server.stop();
  }

  section("Installation nominale");
  const server = await startServer({ COLOC_SETUP_TOKEN: token });
  const { call } = server;
  const { weekAt } = await import(pathToFileURL(join(copy, "lib/week.js")));
  const w = weekAt();

  check("l’accueil et l’app sont servis", (await call("/")).code === 200 && (await call("/start.html")).code === 200);
  const manifest = await call("/manifest.webmanifest");
  check("le manifeste est servi", manifest.code === 200);
  check("la base neuve attend une installation", (await call("/api/setup")).data.status === "setup_required");
  check("un mauvais lien d’installation est refusé", (await call("/api/setup", { body: { action: "start", secret: "x".repeat(token.length) } })).code === 403);
  check("une route protégée attend l’installation", (await call(`/api/state?w=${w}`)).code === 409);

  const started = await call("/api/setup", { body: { action: "start", secret: token } });
  check("le lien d’installation ouvre la configuration", started.data.status === "setup_required", JSON.stringify(started.data));
  const draft = { name: "Maison des Tilleuls", focus: "shopping", members: ["Sam", "Inès", "Jo"], rotation: "weekly" };
  const id = Array.from({ length: 32 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
  const created = await call("/api/setup", { body: { action: "create", id, secret: token, draft } });
  const owner = created.data.token;
  check("l’organisateur crée la coloc", created.code === 200 && created.data.member === 0 && Boolean(owner), JSON.stringify(created.data));
  check("une seconde création est refusée",
    (await call("/api/setup", { body: { action: "create", id: id.replace(/^./, c => c === "a" ? "b" : "a"), secret: token, draft } })).code === 409);

  const view = await call("/api/setup?view=owner", { token: owner });
  const invitations = view.data.invitations || [];
  check("l’organisateur obtient un lien par coloc", invitations.map(invite => invite.name).join() === "Inès,Jo", JSON.stringify(invitations.map(i => i.name)));
  const jo = invitations.find(invite => invite.name === "Jo");

  const preview = await call("/api/setup", { body: { action: "preview", invitation: jo?.token } });
  check("l’invité voit sa coloc, son profil et l’usage choisi",
    preview.data.name === draft.name && preview.data.profile === "Jo" && preview.data.focus === draft.focus, JSON.stringify(preview.data));
  check("un lien d’invitation modifié est refusé", (await call("/api/setup", { body: { action: "preview", invitation: jo?.token + "x" } })).code === 403);
  const joined = await call("/api/setup", { body: { action: "join", invitation: jo?.token } });
  const guest = joined.data.token;
  check("l’invité rejoint son profil", joined.data.member === 2 && Boolean(guest), JSON.stringify(joined.data));
  await call("/api/setup", { body: { action: "first_value" }, token: guest });

  check("l’invité ne peut pas écrire pour un autre profil",
    (await call("/api/shop", { body: { a: "add", p: 0, txt: "Café" }, token: guest })).code === 403);
  const added = await call("/api/shop", { body: { a: "add", p: 2, txt: "Lentilles corail" }, token: guest });
  check("l’invité ajoute un article", added.code === 200 && added.data.shop?.some(item => item.txt === "Lentilles corail"), JSON.stringify(added.data).slice(0, 200));
  const state = await call(`/api/state?w=${w}`, { token: owner });
  check("l’organisateur voit l’article de l’invité",
    state.data.shop?.some(item => item.txt === "Lentilles corail" && item.p === 2), JSON.stringify(state.data.shop));
  check("l’invité n’accède pas aux invitations", (await call("/api/setup?view=owner", { token: guest })).code === 403);

  const { milestones } = (await call("/api/setup?view=owner", { token: owner })).data;
  const steps = ["opened", "joined", "first_value", "first_action"];
  check("le suivi compte l’ouverture, l’adhésion, le premier écran et la première action de Jo",
    steps.every(step => milestones?.[step]?.[2] && !milestones[step][1]), JSON.stringify(milestones));
  server.stop();
} catch (error) {
  check("simulation terminée sans erreur", false, error.stack || String(error));
} finally {
  for (const child of servers) child.kill();
  rmSync(copy, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} vérification(s) en échec.` : "\nInstallation simulée sans écart.");
process.exitCode = failures ? 1 : 0;
if (existsSync(copy)) console.log("Copie temporaire restante : " + copy);
