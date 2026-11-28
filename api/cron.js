import { workspaceRoute } from "../lib/workspaces.js";
import { getHousehold } from "../lib/workspace-context.js";
// Un passage quotidien. Nettoie les actis et envoie les rappels choisis sur chaque appareil.
import { pipe, hobj, hasDb } from "../lib/db.js";
import { dayAt, parisDate, sundayCal, weekForDate } from "../lib/week.js";
import { tasksOf } from "../lib/swap.js";
import { sdbOf } from "../lib/sdb.js";
import { dailyReminder, missingSoirs } from "../lib/reminders.js";
import { PUSH_SETTINGS, notify, readSubs } from "../lib/push.js";
import { expireActisCommand, isActiveActi } from "../lib/actis.js";
import { vapidKeys } from "../lib/webpush.js";

const parse = raw => { try { return JSON.parse(raw); } catch { return null; } };
const calKey = w => `colocops:w:${w}:cal`;

async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "method" });
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: "auth" });
  if (!hasDb()) return res.status(503).json({ error: "nodb" });

  const now = Date.now(), date = parisDate(now), day = dayAt(now), week = weekForDate(date);
  const dry = req.query?.dry === "1";
  try {
    const [entries, rawSubs] = await pipe([["HGETALL", "colocops:actis"], ["HGETALL", PUSH_SETTINGS]]);
    const expired = Object.entries(hobj(entries)).filter(([, raw]) => {
      const activity = parse(raw);
      return activity && !isActiveActi(activity, date);
    });
    if (!dry && expired.length) await pipe([expireActisCommand(expired)]);
    const subs = readSubs(rawSubs);
    if (!subs.length || (!dry && !vapidKeys())) return res.json({ ok: true, date, dry, expired: expired.length, planned: 0, sent: 0 });

    const [previous, current, dinner, done, rawSwaps, following] = await pipe([
      ["HGETALL", calKey(week - 1)], ["HGETALL", calKey(week)], ["HGETALL", `colocops:dinner:${date}`],
      ["HGETALL", `colocops:w:${week}:done`], ["HGETALL", "colocops:swaps"], ...(day === 6 ? [["HGETALL", calKey(week + 1)]] : [])
    ]);
    const calendar = sundayCal(hobj(previous), hobj(current));
    const planning = day === 6 ? sundayCal(hobj(current), hobj(following)) : calendar;
    const dinnerByPerson = hobj(dinner), doneByPerson = hobj(done);
    const swaps = Object.values(hobj(rawSwaps)).map(parse).filter(Boolean);
    const { taskNames: TASKS, bathrooms: SDB } = getHousehold();
    const plan = subs.flatMap(sub => {
      const p = sub.p, sdb = sdbOf(p, week), dinner = dinnerByPerson[p];
      const message = dailyReminder(sub.types, { day, dinner, availability: calendar[`${p}|${day}`],
        missing: missingSoirs(planning, p, day === 6 ? 0 : day, day === 6 ? "" : dinner),
        task: tasksOf(p, week, swaps).map(i => TASKS[i]).join(" et "), sdb: sdb ? SDB[sdb].n : null,
        sdbDone: sdb && doneByPerson["sdb:" + sdb]
      });
      return message ? [{ sub, message }] : [];
    });
    const outcome = { ok: true, date, dry, expired: expired.length, planned: plan.length, sent: 0 };
    if (dry || !plan.length) return res.json(outcome);
    const [first] = await pipe([["SET", `colocops:push:daily:${date}`, "1", "NX", "EX", 172800]]);
    if (first === "OK") outcome.sent = await notify(pipe, plan);
    return res.json(outcome);
  } catch {
    return res.status(500).json({ error: "server" });
  }
}

export default workspaceRoute(handler, { cron: true });
