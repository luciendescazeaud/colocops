import { workspaceRoute, recordFirstAction } from "../lib/workspaces.js";
import { getHousehold, isBathroom, isPerson } from "../lib/workspace-context.js";
import { legacyCell, parisDate, sundayCal, weekDay, weekForDate } from "../lib/week.js";
import { pipe, hobj, checkCode, body, hasDb, currentWeek } from "../lib/db.js";
import { seedEss } from "../lib/shop.js";
import { owners } from "../lib/swap.js";
import { sdbOwner } from "../lib/sdb.js";
import { isRetiredFeedEntry } from "../lib/feed.js";
import { EVENING_SCRIPT } from "../lib/evening-redis.js";
import { isActiveActi } from "../lib/actis.js";
const parisMonth = () => parisDay().slice(0, 7);
// Fil façon LinkedIn : identifiant d'une entrée = "<t>-<p>" ; une réaction par personne et par entrée.
const REACTS = ["bravo", "inspirant", "soutien", "scalable", "seche", "genant"];
// Sondages : colocops:polls (id → {id, q, o:[options], by, src:"app"|"ai"|"auto", t, closed?}) ; votes colocops:pvotes ("<id>|<p>" → index)
const pj = s => { try { return JSON.parse(s); } catch { return null; } };
const okPollId = s => typeof s === "string" && /^[a-z0-9-]{4,30}$/.test(s);
const okEid = s => typeof s === "string" && /^\d{10,14}-[0-9]$/.test(s) && +s.split("-")[1] <= getHousehold().teamAuthor;

const K = w => `colocops:w:${w}`;
const isP = isPerson;
const okW = w => Number.isInteger(w) && Math.abs(w - currentWeek()) <= 2;
const clean = (s, n) => String(s || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
// Dîner du soir : une clé par jour (heure de Paris) → remise à zéro automatique, sans cron.
const DINNER = ["oui", "non", "cuisine", "oui+1", "cuisine+1", "plus1"]; // "+1" cumulable ; "plus1" = ancien format (oui+1)
const validDate = d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d + "T12:00:00Z")) && new Date(d + "T12:00:00Z").toISOString().slice(0, 10) === d;
const readSwaps = raw => { const o = []; for (let i = 1; i < (raw || []).length; i += 2) { try { const v = JSON.parse(raw[i]); if (v && v.id) o.push(v); } catch {} } return o; };
const supplyOwner = (w, swaps) => owners(w, swaps)[getHousehold().organizerTask]; // Head of Supply Chain, échanges de semaines compris
const DK = d => `colocops:dinner:${d}`;
const parisDay = parisDate;
const okD = d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && Math.abs(Date.parse(d) - Date.parse(parisDay())) <= 864e5;

async function writeEvening(date, p, mode, value) {
  const w = weekForDate(date), day = new Date(date + "T12:00:00Z").getUTCDay();
  const cell = legacyCell(w, day);
  const [[prev, s, f]] = await pipe([["EVAL", EVENING_SCRIPT, 2, DK(date), K(cell.w) + ":cal", p, `${p}|${cell.d}`, mode, value]]);
  return { prev, evening: { s, f } };
}

async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!hasDb()) return res.status(503).json({ error: "nodb" });
  if (!checkCode(req)) return res.status(401).json({ error: "code" });

  try {
    if (req.method === "GET") {
      const w = parseInt(req.query.w, 10);
      if (!okW(w)) return res.status(400).json({ error: "week" });
      const d = okD(req.query.d) ? req.query.d : null;
      const sun = req.query.basis === "sun", plan = sun && req.query.plan === "1";
      const calWeeks = sun ? [w - 1, w, ...(plan ? [w + 1] : [])] : [w, w + 1];
      const results = await pipe([
        ...calWeeks.map(cw => ["HGETALL", K(cw) + ":cal"]),
        ["LRANGE", K(w) + ":log", 0, 149],
        ["HGETALL", "colocops:actis"],
        ["HGETALL", "colocops:votes"],
        ["HGETALL", K(w) + ":done"],
        ["HGETALL", "colocops:fix"],
        ["HGETALL", "colocops:rsvps"],
        ["GET", K(w) + ":acti"],
        ["HGETALL", "colocops:shop"],
        ["HGETALL", "colocops:ess"],
        ["HGETALL", "colocops:swaps"],
        ["HGETALL", "colocops:rent:" + parisMonth()],
        ["HGETALL", K(w) + ":react"],
        ["HGETALL", K(w) + ":cmt"],
        ["LRANGE", "colocops:ads", 0, 39],
        ["LRANGE", "colocops:swaplog", 0, 49],
        ["HGETALL", "colocops:polls"],
        ["HGETALL", "colocops:pvotes"],
        ["GET", "colocops:shoptrip"],
        ...(d ? [["HGETALL", DK(d)]] : [])
      ]);
      const cals = results.slice(0, calWeeks.length).map(hobj);
      const [log, actis, votes, done, fixRaw, rsvps, pinned, shopRaw, essRaw, swapRaw, rentRaw, reactRaw, cmtRaw, adsRaw, swaplogRaw, pollsRaw, pvotesRaw, tripRaw, din] = results.slice(calWeeks.length);
      const cal = sun ? { [w]: sundayCal(cals[0], cals[1]), ...(plan ? { [w + 1]: sundayCal(cals[1], cals[2]) } : {}) }
        : { [w]: cals[0], [w + 1]: cals[1] };
      const parse = s => { try { return JSON.parse(s); } catch { return null; } };
      const fix = hobj(fixRaw);
      let ess = hobj(essRaw);
      if (!Object.keys(ess).length) { // 1er chargement : liste des essentiels posée une seule fois
        const [first] = await pipe([["SET", "colocops:ess:seeded", "1", "NX"]]);
        if (first === "OK") {
          const items = seedEss(Date.now());
          await pipe(items.map(x => ["HSET", "colocops:ess", x.id, JSON.stringify(x)]));
          ess = Object.fromEntries(items.map(x => [x.id, JSON.stringify(x)]));
        }
      }
      const today = parisDay();
      const a = Object.fromEntries(Object.entries(hobj(actis))
        .map(([id, raw]) => [id, parse(raw)]).filter(([, acti]) => isActiveActi(acti, today)));
      const active = id => Object.hasOwn(a, id);
      const entries = (log || []).map(parse).filter(Boolean);
      const retiredIds = new Set(entries.filter(isRetiredFeedEntry).map(e => `${e.t}-${e.p}`));
      return res.json({
        cal,
        log: entries.filter(e => !isRetiredFeedEntry(e)),
        actis: a,
        votes: Object.fromEntries(Object.entries(hobj(votes)).filter(([id]) => active(id))),
        rsvps: Object.fromEntries(Object.entries(hobj(rsvps)).filter(([key]) => active(key.split("|")[0]))),
        pinned: active(pinned) ? pinned : null,
        fix: Object.values(fix).map(parse).filter(Boolean),
        shop: Object.values(hobj(shopRaw)).map(parse).filter(Boolean),
        ess: Object.values(ess).map(parse).filter(Boolean),
        swaps: readSwaps(swapRaw).filter(s => s.w >= w - 1),
        rent: { m: parisMonth(), paid: hobj(rentRaw) },
        react: Object.fromEntries(Object.entries(hobj(reactRaw)).filter(([key]) => !retiredIds.has(key.split("|")[0]))),
        ads: (adsRaw || []).map(parse).filter(a => a && a.t && a.p),
        swaplog: (swaplogRaw || []).map(parse).filter(Boolean),
        polls: Object.values(hobj(pollsRaw)).map(parse).filter(x => x && x.id).sort((a, b) => b.t - a.t).slice(0, 30),
        pvotes: hobj(pvotesRaw),
        trip: pj(tripRaw),
        cmt: Object.entries(hobj(cmtRaw)).filter(([key]) => !retiredIds.has(key.split("|")[0])).map(([id, txt]) => { const [eid, p, ts] = id.split("|"); return { id, eid, p: +p, ts: +ts, txt }; }).sort((x, y) => x.ts - y.ts),
        done: Object.fromEntries(Object.entries(hobj(done)).map(([k, v]) => [k, parse(v)]).filter(([, v]) => v)),
        dinner: d ? { d, s: Object.fromEntries(Object.entries(hobj(din)).filter(([p]) => /^[0-5]$/.test(p) && isPerson(+p))) } : null
      });
    }

    if (req.method === "POST") {
      const b = body(req);
      switch (b.a) {
        case "cal": {
          const { w, p, d } = b;
          if (!okW(w) || !isP(p) || !(Number.isInteger(d) && d >= 0 && d < 7)) return res.status(400).json({ error: "bad" });
          let f = String(b.f || "").replace(/[^LSAX]/g, "").slice(0, 4);
          if (f.includes("X")) f = "X"; // « Pas là » exclut le reste
          const cell = b.basis === "sun" ? legacyCell(w, d) : { w, d };
          const date = weekDay(cell.w, cell.d + 1).toISOString().slice(0, 10);
          if (b.sync === true) {
            if (!okD(date)) return res.status(400).json({ error: "date" });
            const { evening } = await writeEvening(date, p, "calendar", f);
            return res.json({ ok: true, evening });
          }
          if (date === parisDay()) {
            await writeEvening(date, p, "legacyCalendar", f);
            return res.json({ ok: true });
          }
          await pipe(f ? [["HSET", K(cell.w) + ":cal", `${p}|${cell.d}`, f], ["EXPIRE", K(cell.w) + ":cal", 60 * 864e2]]
                       : [["HDEL", K(cell.w) + ":cal", `${p}|${cell.d}`]]);
          return res.json({ ok: true });
        }
        case "log": {
          const { w, p } = b;
          if (!okW(w) || !isP(p) || !["task", "inc"].includes(b.kind)) return res.status(400).json({ error: "bad" });
          const bt = Number(b.t); // horodatage du téléphone (= identifiant de l'entrée), accepté à ±5 min
          const e = { t: Number.isFinite(bt) && Math.abs(bt - Date.now()) < 3e5 ? bt : Date.now(), p, kind: b.kind, txt: clean(b.txt, 160), to: isP(b.to) ? b.to : null };
          if (!e.txt) return res.status(400).json({ error: "empty" });
          await pipe([["LPUSH", K(w) + ":log", JSON.stringify(e)], ["LTRIM", K(w) + ":log", 0, 199], ["EXPIRE", K(w) + ":log", 60 * 864e2]]);
          return res.json({ ok: true, e });
        }
        case "dellog": { // annuler une de ses propres entrées du journal (exploit, incident, ticket)
          const { w, p } = b; const t = Number(b.t);
          if (!okW(w) || !isP(p) || !Number.isFinite(t)) return res.status(400).json({ error: "bad" });
          const K2 = K(w) + ":log";
          const [list] = await pipe([["LRANGE", K2, 0, 199]]);
          const raw = (list || []).find(x => { try { const e = JSON.parse(x); return e.t === t && e.p === p && ["task", "inc", "plainte"].includes(e.kind); } catch { return false; } });
          if (!raw) return res.json({ ok: true, gone: true }); // déjà supprimée
          await pipe([["LREM", K2, 1, raw]]);
          return res.json({ ok: true });
        }
        case "done": { // « Ma tâche est faite » : une par personne et par semaine (+ une ligne dans le fil)
          const { w, p } = b;
          if (!okW(w) || !isP(p)) return res.status(400).json({ error: "bad" });
          const KD = K(w) + ":done", KL = K(w) + ":log";
          if (b.k !== undefined) { // salle de bain : champ "sdb:<id>", réservé au responsable de la semaine
            if (!isBathroom(b.k) || sdbOwner(b.k, w) !== p) return res.status(400).json({ error: "bad" });
            const F = "sdb:" + b.k;
            if (b.on) {
              const t = Date.now(), e = { t, p, kind: "sdbdone", txt: clean(b.txt, 120) || "🛁 Salle de bain faite", to: null };
              await pipe([["HSET", KD, F, JSON.stringify({ t, p, acks: [] })], ["EXPIRE", KD, 60 * 864e2],
                          ["LPUSH", KL, JSON.stringify(e)], ["LTRIM", KL, 0, 199], ["EXPIRE", KL, 60 * 864e2]]);
              return res.json({ ok: true, e });
            }
            const [list] = await pipe([["LRANGE", KL, 0, 199]]);
            const raws = (list || []).filter(x => { try { const e = JSON.parse(x); return e.p === p && e.kind === "sdbdone"; } catch { return false; } });
            await pipe([["HDEL", KD, F], ...raws.map(r => ["LREM", KL, 1, r])]);
            return res.json({ ok: true });
          }
          if (b.on) {
            const t = Date.now();
            const e = { t, p, kind: "done", txt: clean(b.txt, 120) || "✅ Tâche de la semaine faite", to: null };
            await pipe([["HSET", KD, String(p), JSON.stringify({ t, acks: [] })], ["EXPIRE", KD, 60 * 864e2],
                        ["LPUSH", KL, JSON.stringify(e)], ["LTRIM", KL, 0, 199], ["EXPIRE", KL, 60 * 864e2]]);
            await recordFirstAction();
            return res.json({ ok: true, e });
          }
          const [list] = await pipe([["LRANGE", KL, 0, 199]]);
          const raws = (list || []).filter(x => { try { const e = JSON.parse(x); return e.p === p && e.kind === "done"; } catch { return false; } });
          await pipe([["HDEL", KD, String(p)], ...raws.map(r => ["LREM", KL, 1, r])]);
          return res.json({ ok: true });
        }
        case "ack": { // 👍 d'un autre coloc sur une tâche déclarée faite
          const { w, p, to } = b;
          if (!okW(w) || !isP(p) || !isP(to) || p === to) return res.status(400).json({ error: "bad" });
          if (b.k !== undefined && !isBathroom(b.k)) return res.status(400).json({ error: "bad" });
          const KD = K(w) + ":done", F = b.k ? "sdb:" + b.k : String(to);
          const [cur] = await pipe([["HGET", KD, F]]);
          let o = null; try { o = JSON.parse(cur); } catch {}
          if (!o) return res.status(404).json({ error: "notdone" });
          const acks = new Set(Array.isArray(o.acks) ? o.acks : []);
          acks.has(p) ? acks.delete(p) : acks.add(p);
          o.acks = [...acks].filter(isP);
          await pipe([["HSET", KD, F, JSON.stringify(o)]]);
          return res.json({ ok: true, acks: o.acks });
        }
        case "dinner": {
          const { p, d } = b; const st = String(b.s || "");
          if (!isP(p) || !okD(d) || (st && !DINNER.includes(st))) return res.status(400).json({ error: "bad" });
          const { evening } = await writeEvening(d, p, b.sync === true ? "dinner" : "legacyDinner", st);
          if (st) await recordFirstAction();
          return res.json(b.sync === true ? { ok: true, evening } : { ok: true });
        }
        case "badge": { // annonce d'un badge dans le fil, une seule fois par personne, badge et semaine
          const { w, p } = b, id = String(b.b || "");
          if (!okW(w) || !isP(p) || !/^[a-z]{2,20}$/.test(id)) return res.status(400).json({ error: "bad" });
          const [first] = await pipe([["SET", `${K(w)}:badge:${p}:${id}`, "1", "NX", "EX", 60 * 864e2]]);
          if (first !== "OK") return res.json({ ok: true, dup: true });
          const e = { t: Date.now(), p, kind: "badge", txt: clean(b.txt, 120) || "🎖️ a débloqué un badge", to: null }, KL = K(w) + ":log";
          await pipe([["LPUSH", KL, JSON.stringify(e)], ["LTRIM", KL, 0, 199], ["EXPIRE", KL, 60 * 864e2]]);
          return res.json({ ok: true, e });
        }
        case "poll": { // créer un sondage {p, q, o:[2..4]}
          const { p } = b, q = clean(b.q, 120), o = Array.isArray(b.o) ? b.o.map(x => clean(x, 60)).filter(Boolean) : [];
          if (!isP(p) || q.length < 3 || o.length < 2 || o.length > 4 || new Set(o).size !== o.length) return res.status(400).json({ error: "bad" });
          const [n] = await pipe([["HLEN", "colocops:polls"]]);
          if (n >= 80) return res.status(400).json({ error: "full" });
          const t = Date.now(), id = t.toString(36) + "-" + Math.random().toString(36).slice(2, 6), KL = K(currentWeek()) + ":log";
          const poll = { id, q, o, by: p, src: "app", t };
          await pipe([["HSET", "colocops:polls", id, JSON.stringify(poll)], ["LPUSH", KL, JSON.stringify({ t, p, kind: "poll", txt: `🗳️ a lancé un sondage : « ${q} »`, to: null })], ["LTRIM", KL, 0, 199], ["EXPIRE", KL, 60 * 864e2]]);
          return res.json({ ok: true, poll });
        }
        case "pvote": { // {id, p, o} ; o = -1 retire le vote
          const { p } = b, o = Number(b.o);
          if (!isP(p) || !okPollId(b.id) || !Number.isInteger(o)) return res.status(400).json({ error: "bad" });
          const [cur] = await pipe([["HGET", "colocops:polls", b.id]]);
          const poll = pj(cur);
          if (!poll) return res.status(404).json({ error: "gone" });
          if (poll.closed) return res.status(400).json({ error: "closed" });
          if (o >= poll.o.length || o < -1) return res.status(400).json({ error: "bad" });
          await pipe(o === -1 ? [["HDEL", "colocops:pvotes", `${b.id}|${p}`]] : [["HSET", "colocops:pvotes", `${b.id}|${p}`, String(o)]]);
          return res.json({ ok: true });
        }
        case "pclose": case "pdel": { // clôturer (créateur, ou n'importe qui pour un sondage du board) / supprimer (créateur)
          const { p } = b;
          if (!isP(p) || !okPollId(b.id)) return res.status(400).json({ error: "bad" });
          const [cur] = await pipe([["HGET", "colocops:polls", b.id]]);
          const poll = pj(cur);
          if (!poll) return res.status(404).json({ error: "gone" });
          if (b.a === "pdel" ? poll.by !== p : (poll.src === "app" && poll.by !== p)) return res.status(403).json({ error: "forbidden" });
          if (b.a === "pdel") await pipe([["HDEL", "colocops:polls", b.id]]);
          else { poll.closed = Date.now(); await pipe([["HSET", "colocops:polls", b.id, JSON.stringify(poll)]]); }
          return res.json({ ok: true });
        }
        case "react": { // {w, p, eid, r} — r vide = retirer sa réaction
          const { w, p } = b;
          if (!okW(w) || !isP(p) || !okEid(b.eid) || (b.r && !REACTS.includes(b.r))) return res.status(400).json({ error: "bad" });
          const KR = K(w) + ":react", F = `${b.eid}|${p}`;
          await pipe(b.r ? [["HSET", KR, F, b.r], ["EXPIRE", KR, 60 * 864e2]] : [["HDEL", KR, F]]);
          return res.json({ ok: true });
        }
        case "cmt": { // {w, p, eid, txt, ts} — commentaire court, 1 toutes les 10 s par personne
          const { w, p } = b, txt = clean(b.txt, 140);
          if (!okW(w) || !isP(p) || !okEid(b.eid) || txt.length < 1) return res.status(400).json({ error: "bad" });
          const KC = K(w) + ":cmt";
          const [rl, n] = await pipe([["SET", `colocops:cmt:rl:${p}`, "1", "NX", "EX", 10], ["HLEN", KC]]);
          if (rl !== "OK") return res.json({ limited: true });
          if (n >= 400) return res.status(400).json({ error: "full" });
          const bt = Number(b.ts), ts = Number.isFinite(bt) && Math.abs(bt - Date.now()) < 3e5 ? bt : Date.now();
          const id = `${b.eid}|${p}|${ts}`;
          await pipe([["HSET", KC, id, txt], ["EXPIRE", KC, 60 * 864e2]]);
          return res.json({ ok: true, c: { id, eid: b.eid, p, ts, txt } });
        }
        case "delcmt": { // supprimer son propre commentaire
          const { w, p } = b, id = String(b.id || "");
          if (!okW(w) || !isP(p) || id.split("|")[1] !== String(p) || !okEid(id.split("|")[0])) return res.status(400).json({ error: "bad" });
          await pipe([["HDEL", K(w) + ":cmt", id]]);
          return res.json({ ok: true });
        }
        case "rent": { // « J'ai payé ✅ » du loyer, mois en cours (heure de Paris)
          const { p } = b;
          if (!isP(p) || b.m !== parisMonth() || typeof b.on !== "boolean") return res.status(400).json({ error: "bad" });
          const KR = "colocops:rent:" + b.m;
          await pipe(b.on ? [["HSET", KR, String(p), String(Date.now())], ["EXPIRE", KR, 45 * 864e2]] : [["HDEL", KR, String(p)]]);
          return res.json({ ok: true });
        }
        case "acti": {
          const { p } = b;
          const txt = clean(b.txt, 140);
          if (!isP(p) || !txt || (b.date && (!validDate(b.date) || b.date < parisDay()))) return res.status(400).json({ error: "bad" });
          const [n] = await pipe([["HLEN", "colocops:actis"]]);
          if (n >= 80) return res.status(400).json({ error: "full" });
          const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
          const t = Date.now(), date = b.date || "";
          const e = { t, p, kind: "acti", txt: `propose une acti : ${txt}${date ? " · " + date : ""}`, to: null };
          const KL = K(currentWeek()) + ":log";
          await pipe([["HSET", "colocops:actis", id, JSON.stringify({ t, p, txt, date })], ["HSET", "colocops:votes", id, String(p)],
            ["LPUSH", KL, JSON.stringify(e)], ["LTRIM", KL, 0, 199], ["EXPIRE", KL, 60 * 864e2]]);
          return res.json({ ok: true, id });
        }
        case "actidate": { // ajouter / changer / retirer la date d'une acti (n'importe quel coloc)
          const { p } = b, id = clean(b.id, 20), date = b.date || "";
          const today = parisDay();
          if (!isP(p) || !id || (date && (!validDate(date) || date < today))) return res.status(400).json({ error: "bad" });
          const [cur] = await pipe([["HGET", "colocops:actis", id]]);
          const a = pj(cur);
          if (!isActiveActi(a, today)) return res.status(404).json({ error: "gone" });
          a.date = date;
          await pipe([["HSET", "colocops:actis", id, JSON.stringify(a)]]);
          return res.json({ ok: true });
        }
        case "rsvp": { // Une cellule par personne : deux réponses simultanées ne s’écrasent pas.
          const { p } = b, id = clean(b.id, 20);
          if (!isP(p) || !id || !["oui", "non", ""].includes(b.s)) return res.status(400).json({ error: "bad" });
          const [item] = await pipe([["HGET", "colocops:actis", id]]);
          if (!isActiveActi(pj(item), parisDay())) return res.status(404).json({ error: "gone" });
          // La valeur vide annule aussi un ancien vote 👍, sans modifier ceux des autres.
          await pipe([["HSET", "colocops:rsvps", `${id}|${p}`, b.s]]);
          return res.json({ ok: true });
        }
        case "pinacti": {
          const { p, w } = b, id = clean(b.id, 20);
          if (!isP(p) || w !== currentWeek() || !id || typeof b.on !== "boolean") return res.status(400).json({ error: "bad" });
          const [item, swapRaw] = await pipe([["HGET", "colocops:actis", id], ["HGETALL", "colocops:swaps"]]);
          if (p !== supplyOwner(w, readSwaps(swapRaw))) return res.status(403).json({ error: "organizer" });
          if (!isActiveActi(pj(item), parisDay())) return res.status(404).json({ error: "gone" });
          await pipe(b.on ? [["SET", K(w) + ":acti", id, "EX", 60 * 864e2]] : [["DEL", K(w) + ":acti"]]);
          return res.json({ ok: true });
        }
        case "vote": {
          const { p } = b; const id = clean(b.id, 20);
          if (!isP(p) || !id) return res.status(400).json({ error: "bad" });
          const [cur] = await pipe([["HGET", "colocops:votes", id]]);
          const set = new Set(String(cur || "").split(",").filter(x => x !== ""));
          set.has(String(p)) ? set.delete(String(p)) : set.add(String(p));
          await pipe([["HSET", "colocops:votes", id, [...set].join(",")]]);
          return res.json({ ok: true });
        }
        case "delacti": {
          const { p } = b; const id = clean(b.id, 20);
          const [cur] = await pipe([["HGET", "colocops:actis", id]]);
          let o = null; try { o = JSON.parse(cur); } catch {}
          if (!isP(p) || !o || o.p !== p) return res.status(403).json({ error: "notyours" });
          await pipe([["HDEL", "colocops:actis", id], ["HDEL", "colocops:votes", id], ["HDEL", "colocops:rsvps", ...getHousehold().peopleIds.map(p => `${id}|${p}`)]]);
          return res.json({ ok: true });
        }
        default:
          return res.status(400).json({ error: "action" });
      }
    }
    return res.status(405).json({ error: "method" });
  } catch (e) {
    return res.status(500).json({ error: String(e && e.message || e) });
  }
}

export default workspaceRoute(handler);
