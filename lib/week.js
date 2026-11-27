// Semaine 0 : dimanche 15 → samedi 21 novembre 2026, heure de Paris.
// Ces fonctions pures sont aussi copiées dans le bloc TEMPS du front (test de cohérence).
export const WEEK_EPOCH = Date.UTC(2026, 10, 15);
export const DAY_MS = 864e5;
const PARIS_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });
export function parisDate(ms = Date.now()) { return PARIS_DATE.format(new Date(ms)); }
export function weekForDate(date) { return Math.floor((Date.parse(date + 'T00:00:00Z') - WEEK_EPOCH) / (7 * DAY_MS)); }
export function weekAt(ms = Date.now()) { return weekForDate(parisDate(ms)); }
export function dayAt(ms = Date.now()) { return new Date(parisDate(ms) + 'T12:00:00Z').getUTCDay(); }
export function planningWeekAt(ms = Date.now()) { return weekAt(ms) + (dayAt(ms) === 6 ? 1 : 0); }
export function weekDay(w, d) { return new Date(WEEK_EPOCH + (w * 7 + d) * DAY_MS + 12 * 3600e3); }
export function weekStartMs(w) {
  const midnight = WEEK_EPOCH + w * 7 * DAY_MS;
  const hour = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).format(new Date(midnight));
  return midnight - hour * 3600e3;
}
// Redis garde les anciennes clés lundi → dimanche : aucun déplacement destructif.
export function legacyCell(w, d) { return d === 0 ? { w: w - 1, d: 6 } : { w, d: d - 1 }; }
export function sundayCal(previous, current) {
  const result = {};
  for (const [key, value] of Object.entries(previous)) { const [p, d] = key.split('|').map(Number); if (d === 6) result[p + '|0'] = value; }
  for (const [key, value] of Object.entries(current)) { const [p, d] = key.split('|').map(Number); if (d >= 0 && d < 6) result[p + '|' + (d + 1)] = value; }
  return result;
}
export function migrateDemoCal(cal) {
  const result = {};
  for (const [w, cells] of Object.entries(cal || {})) for (const [key, value] of Object.entries(cells)) {
    const [p, d] = key.split('|').map(Number), nw = Number(w) + (d === 6 ? 1 : 0);
    (result[nw] ||= {})[p + '|' + ((d + 1) % 7)] = value;
  }
  return result;
}
