import { PEOPLE_IDS } from "../public/household.mjs";
// Simule le nettoyage des activités datées par le cron, sans Redis en local.
export function runExpiryScript(args, run) {
  const [, keys, actis, votes, rsvps, ...rows] = args;
  if (+keys !== 3 || actis !== "colocops:actis") throw Error("script de nettoyage inattendu");
  for (let i = 0; i < rows.length; i += 2) {
    const [id, raw] = [rows[i], rows[i + 1]];
    if (run(["HGET", actis, id]) !== raw) continue;
    run(["HDEL", actis, id]);
    run(["HDEL", votes, id]);
    run(["HDEL", rsvps, ...PEOPLE_IDS.map(p => `${id}|${p}`)]);
  }
  return 1;
}
