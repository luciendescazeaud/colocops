import { COLOC } from "./household.mjs";
import { PURPOSES, defaultTasks, makeSetupConfig } from "./setup-model.mjs";
import { appLink, purposeAction, savePreview, saveSession, setupRequest } from "./onboarding-client.mjs";

const app = document.querySelector("#setup");
const params = new URLSearchParams(location.search);
const fragment = new URLSearchParams(location.hash.slice(1));
const installer = fragment.get("creer");
const invitation = fragment.get("rejoindre");
const esc = value => String(value).replace(/[&<>"']/g, ch => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
})[ch]);
const get = selector => app.querySelector(selector);
const sampleLink = appLink({ config: COLOC, demo:true, sample:true });
const draft = { focus: "", name: "", members: ["", "", ""], rotation: "weekly" };
let step = 0;
let local = false;
const creationId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");

function screen(heading, description, content, { focus = true } = {}) {
  app.setAttribute("aria-busy", "false");
  app.innerHTML = `<section class="panel"><h1 tabindex="-1">${esc(heading)}</h1>
    ${description ? `<p class="intro">${esc(description)}</p>` : ""}
    ${content}<p class="error" role="alert" id="setup-error"></p></section>`;
  if (focus) {
    get("h1").focus({ preventScroll:true });
    window.scrollTo(0, 0);
  }
}

function error(message) {
  get("#setup-error").textContent = message;
}

function button(label, attributes = "", type = "") {
  return `<button type="${type || "button"}" ${attributes}>${esc(label)}</button>`;
}

function link(label, url, primary = false) {
  return `<a class="button${primary ? " primary" : ""}" href="${esc(url)}">${esc(label)}</a>`;
}

function choice(name, value, label, hint = "", checked = false) {
  return `<label class="choice"><input name="${name}" type="radio" value="${esc(value)}" ${checked ? "checked" : ""} required>
    <span><strong>${esc(label)}</strong>${hint ? `<small>${esc(hint)}</small>` : ""}</span></label>`;
}

function field(label, name, value, max) {
  return `<label class="field"><span>${esc(label)}</span><input name="${esc(name)}" maxlength="${max}"
    value="${esc(value)}" autocomplete="off" required></label>`;
}

function options(label) {
  return `<div class="nav-actions">${step > 0 ? button("Retour", 'class="plain" data-back') : ""}
    ${button(label, 'class="primary" data-next', "submit")}</div>`;
}

function setupForm() {
  if (step === 0) {
    screen("Qu’est-ce que vous voulez organiser ?", "Choisis ce qui vous servirait dès cette semaine.", `<form>
      <fieldset><legend>Choisis un premier usage</legend>${PURPOSES.map(purpose =>
        choice("focus", purpose.id, purpose.title, purpose.description, draft.focus === purpose.id)).join("")}</fieldset>
      ${options("Continuer")}</form>`);
  } else if (step === 1) {
    screen("Qui vit dans la coloc ?", "Utilise les prénoms ou les pseudos que vous reconnaissez entre vous.", `<form>
      ${field("Nom de la coloc", "name", draft.name, 60)}
      <fieldset><legend>Les membres, toi compris</legend><div class="members">
        ${draft.members.map((name, index) => `<div class="row">
          ${field(index === 0 ? "Ton prénom ou pseudo" : "Coloc " + (index + 1), "member" + index, name, 32)}
          ${index > 0 && draft.members.length > 3 ? button("Retirer", `data-remove="${index}" aria-label="Retirer le coloc ${index + 1}"`) : ""}
        </div>`).join("")}
      </div>${draft.members.length < 6 ? button("Ajouter un coloc", 'data-add') : ""}</fieldset>
      ${options(draft.focus === "tasks" ? "Continuer" : local ? "Ouvrir ma démo" : "Créer la coloc")}</form>`);
  } else {
    const fixed = draft.rotation === "fixed";
    const defaults = defaultTasks(draft.members.length);
    screen("Répartis les tâches", "Ces tâches sont proposées pour démarrer. Tu peux en changer les noms.", `<form>
      <fieldset><legend>Comment vous organisez-vous ?</legend>
        ${choice("rotation", "weekly", "On tourne chaque semaine", "Chacun change de tâche le dimanche.", !fixed)}
        ${choice("rotation", "fixed", "Chacun garde sa tâche", "Les responsabilités restent les mêmes chaque semaine.", fixed)}
      </fieldset>
      <fieldset><legend>Les tâches à répartir</legend>
        ${defaults.map((task, index) => field(fixed ? draft.members[index] : "Tâche " + (index + 1),
          "task" + index, draft.tasks?.[index] ?? task.name, 60)).join("")}
      </fieldset>
      ${options(local ? "Ouvrir ma démo" : "Créer la coloc")}</form>`);
    for (const input of app.querySelectorAll('input[name="rotation"]'))
      input.onchange = () => { remember(); setupForm(); get('input[name="rotation"]:checked').focus(); };
  }

  get("[data-back]")?.addEventListener("click", () => { remember(); step--; setupForm(); });
  get("[data-add]")?.addEventListener("click", () => {
    remember();
    draft.members.push("");
    setupForm();
    get('[name="member' + (draft.members.length - 1) + '"]').focus();
  });
  for (const b of app.querySelectorAll("[data-remove]"))
    b.onclick = () => { remember(); draft.members.splice(Number(b.dataset.remove), 1); setupForm(); };
  get("form").onsubmit = next;
}

function remember() {
  const data = new FormData(get("form"));
  if (step === 0) {
    const focus = data.get("focus") || "";
    if (focus !== draft.focus) { delete draft.tasks; draft.rotation = "weekly"; }
    draft.focus = focus;
  }
  if (step === 1) {
    draft.name = data.get("name").trim();
    draft.members = draft.members.map((_, index) => data.get("member" + index).trim());
  }
  if (step === 2) {
    draft.rotation = data.get("rotation");
    draft.tasks = draft.members.map((_, index) => data.get("task" + index).trim());
  }
}

async function next(event) {
  event.preventDefault();
  remember();
  if (step === 0) {
    step++;
    setupForm();
    return;
  }

  if (step === 1 && draft.focus === "tasks") {
    try { makeSetupConfig({ ...draft, tasks: undefined }); }
    catch (issue) { error(issue.message); return; }
    if (draft.tasks?.length !== draft.members.length) delete draft.tasks;
    step++;
    setupForm();
    return;
  }

  let config;
  try { config = makeSetupConfig(draft); }
  catch (issue) { error(issue.message); return; }
  if (local) {
    if (!savePreview(creationId, config)) return error("Autorise le stockage de ce site dans ton navigateur pour continuer.");
    location.assign(appLink({ config, demo: true }));
    return;
  }
  const submit = get("[data-next]");
  submit.disabled = true;
  error("");
  const result = await setupRequest({ action: "create", id: creationId, secret: installer, draft });
  if (result.status === "ready") {
    if (saveSession(result.token)) { await showInvites(true); return; }
    error("Autorise le stockage de ce site, puis réessaie.");
  } else {
    error(result.message || (result.error === "already_created" ? "Cette installation est déjà utilisée. Rouvre le lien d’installation pour y accéder." :
      "La création est indisponible. Réessaie dans un instant."));
  }
  submit.disabled = false;
}

async function begin(localDraft) {
  local = localDraft;
  if (!localDraft) {
    const create = get("#create");
    create.disabled = true;
    const result = await setupRequest({ action: "start", secret: installer });
    create.disabled = false;
    if (result.status === "ready") {
      if (!saveSession(result.token)) return error("Autorise le stockage dans ton navigateur pour continuer.");
      await showInvites();
      return;
    }
    if (result.status !== "setup_required")
      return error(result.http === 403 ? "Le lien d’installation est invalide." : "Le serveur d’installation est indisponible. Réessaie.");
  }
  setupForm();
}

async function showGuest() {
  const preview = await setupRequest({ action: "preview", invitation });
  if (!preview.name) {
    screen("Invitation indisponible", "Ouvre le lien que ton coloc t’a envoyé. S’il ne fonctionne plus, demande-lui un nouveau lien.",
      `<div class="actions">${link("Essayer la démo", sampleLink)}</div>`);
    return;
  }
  const action = purposeAction(preview.focus);
  screen(`Rejoindre ${preview.name}`, `Ce lien est celui de ${preview.profile}. Tu arriveras directement sur ton profil, sans compte ni mot de passe.`,
    `${action ? `<p class="next-step"><strong>Pour commencer</strong>${esc(action)}</p>` : ""}
    <div class="actions">${button(`Rejoindre en tant que ${preview.profile}`, 'id="join" class="primary"')}</div>
    <p class="hint">Ce n’est pas toi ? Demande ton propre lien à la personne qui t’a invité.</p>`);
  get("#join").onclick = async () => {
    const join = get("#join");
    join.disabled = true;
    const result = await setupRequest({ action: "join", invitation });
    if (result.status === "ready") {
      if (saveSession(result.token)) { location.replace(appLink({ config: result.config })); return; }
      error("Autorise le stockage dans ton navigateur pour rejoindre cette coloc.");
    } else {
      error("Impossible de rejoindre la coloc. Réessaie dans un instant.");
    }
    join.disabled = false;
  };
}

async function showInvites(created = false) {
  const owner = await setupRequest(undefined, { owner: true });
  if (owner.status !== "ready") {
    screen("Invitations indisponibles", "Reconnecte-toi avec le lien d’installation ou réessaie dans un instant.",
      `<div class="actions">${link("Retour à ma coloc", "/")}</div>`);
    return;
  }

  const invitations = owner.invitations.map(({ name, token }) => ({
    name, url: new URL("/start.html#rejoindre=" + encodeURIComponent(token), location.origin).href
  }));
  const milestones = owner.milestones;
  const count = type => milestones[type].slice(1).filter(Boolean).length;
  const took = milestones?.started ? Math.max(0, Math.round((milestones.created - milestones.started) / 1000)) : null;
  const stats = milestones ? `<details><summary>Suivi du démarrage</summary><dl class="stats">
    ${took === null ? "" : `<dt>Temps de configuration</dt><dd>${took} s</dd>`}
    <dt>Invitations ouvertes</dt><dd>${count("opened")}/${invitations.length}</dd>
    <dt>Colocs qui ont rejoint</dt><dd>${count("joined")}/${invitations.length}</dd>
    <dt>Colocs arrivés au premier écran</dt><dd>${count("first_value")}/${invitations.length}</dd>
    <dt>Colocs qui ont fait une première action</dt><dd>${count("first_action")}/${invitations.length}</dd>
  </dl></details>` : "";
  screen(created ? "Ta coloc est prête" : "Inviter tes colocs",
    "Envoie à chacun son lien personnel pour qu’il arrive sur son profil.", `<div class="result">
    ${link("Ouvrir ma coloc", appLink({ config: owner.config }), true)}
    ${invitations.map(({ name, url }, index) => `<section class="invite">
      <h2>${esc(name)}</h2><input class="invite-link" readonly aria-label="${esc("Lien pour " + name)}" value="${esc(url)}" data-link="${index}">
      ${button("Copier le lien", `data-copy="${index}" aria-label="${esc("Copier le lien pour " + name)}"`)}
    </section>`).join("")}
    <p id="copy-status" class="hint" aria-live="polite"></p>
    ${stats}</div>`);
  for (const copy of app.querySelectorAll("[data-copy]"))
    copy.onclick = async () => {
      const index = Number(copy.dataset.copy);
      try {
        await navigator.clipboard.writeText(invitations[index].url);
        get("#copy-status").textContent = "Lien copié pour " + invitations[index].name + ".";
      } catch {
        const input = get('[data-link="' + index + '"]');
        input.focus();
        input.select();
        get("#copy-status").textContent = "Le lien est sélectionné. Copie-le depuis ton navigateur.";
      }
    };
}

const PROBLEMS = {
  setup_token: {
    title: "Le jeton d’installation est mal formé",
    fix: "Dans les variables serveur, remplace COLOC_SETUP_TOKEN par une valeur aléatoire d’au moins 24 caractères, faite uniquement de lettres, de chiffres, de tirets (-) et de soulignés (_)."
  },
  database: {
    title: "La base de la coloc n’est pas reliée",
    fix: "Dans les variables serveur, renseigne UPSTASH_REDIS_REST_URL et UPSTASH_REDIS_REST_TOKEN avec une base Upstash Redis dédiée à cette coloc."
  }
};

function showConfigProblem(problems) {
  const known = problems.filter(code => PROBLEMS[code]);
  const items = known.length ? known.map(code => `<li><strong>${esc(PROBLEMS[code].title)}</strong>
    <span>${esc(PROBLEMS[code].fix)}</span></li>`).join("") : "";
  const relink = known.includes("setup_token")
    ? `<p class="hint">Le lien d’installation reprend ce jeton : après le changement, partage <code>/start.html#creer=NOUVEAU_JETON</code>.</p>` : "";
  screen("Installation à terminer",
    invitation ? "Cette coloc n’est pas encore prête. Transmets ce message à la personne qui l’a installée."
      : "L’espace partagé ne peut pas démarrer tant que ces réglages du serveur ne sont pas corrigés.",
    `${items ? `<ol class="checklist">${items}</ol>` : ""}
    <p class="hint">Après la correction, redéploie le site puis rouvre ce lien. La démo reste disponible en attendant.</p>${relink}
    <div class="actions">${link("Essayer la démo", sampleLink, true)}</div>`, { focus:false });
}

async function start() {
  const state = await setupRequest();
  if (state.status === "unavailable" && Array.isArray(state.problems)) { showConfigProblem(state.problems); return; }
  if (invitation) { await showGuest(); return; }
  if (params.has("inviter")) { await showInvites(); return; }
  if (installer) {
    screen("Configure ta coloc", "Commence par un usage, puis ajoute tes colocs. Tu pourras leur envoyer leur lien en quelques minutes.",
      `<div class="actions">${button("Créer ma coloc", 'id="create" class="primary"')}${link("Essayer la démo", sampleLink)}</div>`, { focus:false });
    get("#create").onclick = () => begin(false);
  } else if (state.status === "ready") {
    screen(state.config.name, "Retrouve ton espace partagé.", `<div class="actions">
      ${link("Ouvrir ma coloc", appLink({ config: state.config }), true)}
      ${state.member === 0 ? link("Inviter mes colocs", "/start.html?inviter=1") : ""}
    </div>`, { focus:false });
  } else if (state.status === "join_required" || state.status === "setup_required") {
    screen("Bienvenue dans ColocOps", "Cet espace réunit les membres d’une coloc : chacun a son profil et voit les mêmes tâches, courses et soirs.",
      `<ul class="paths">
        <li><strong>Tu as reçu un lien de ton coloc ?</strong>Ouvre-le depuis ton téléphone pour arriver sur ton profil.</li>
        <li><strong>Tu installes la coloc ?</strong>Ouvre le lien d’installation que tu as préparé.</li>
      </ul>
      <div class="actions">${link("Visiter l’exemple", sampleLink, true)}</div>
      <p class="hint">L’exemple montre une coloc fictive. Rien n’est enregistré sur le serveur.</p>`, { focus:false });
  } else {
    const legacy = state.status === "legacy" ? link("Ouvrir l’espace partagé", "/#semaine") : "";
    screen("Organise ta coloc", "Ménage, courses et soirs au même endroit. Essaie tout de suite, sans compte.",
      `<ul class="paths">
        <li><strong>Ta démo</strong>Choisis un usage et vos prénoms : l’app se règle en une minute.</li>
        <li><strong>L’exemple</strong>Une coloc fictive déjà remplie, pour voir chaque écran.</li>
      </ul>
      <div class="actions">${button("Configurer ma démo", 'class="primary" id="local"')}
      ${link("Visiter l’exemple", sampleLink)}${legacy}</div>
      <p class="hint">La démo reste sur cet appareil. Pour partager la coloc entre vos téléphones, il faut installer un espace partagé.</p>`, { focus:false });
    get("#local").onclick = () => begin(true);
  }
}

start();
