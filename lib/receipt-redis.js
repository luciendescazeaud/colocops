import { hobj, pipe } from "./db.js";
import { receiptBasket } from "./receipt.js";

export const LEDGER_KEY = "colocops:course:journal";
export const BASKET_VERSION_KEY = "colocops:shop:version";
const SHOP = "colocops:shop", ESS = "colocops:ess";
const parse = raw => { try { return JSON.parse(raw); } catch { return null; } };

export async function readReceiptLedger(withBasket = false, options) {
  const [journal, rawShop, rawEss] = await pipe([
    ["LRANGE", LEDGER_KEY, 0, -1],
    ...(withBasket ? [["HGETALL", SHOP], ["HGETALL", ESS]] : [])
  ], options);
  return { length: journal.length, events: journal.map(parse).filter(Boolean), rawShop: hobj(rawShop), rawEss: hobj(rawEss) };
}

// Compare la longueur du journal en ajout seul et l'état des articles avant l'écriture atomique.
// Les valeurs doivent être encore identiques au moment de cocher la liste.
const commitScript = `
-- ColocOps receipt journal
local expected = tonumber(ARGV[1])
local event = ARGV[2]
local updates = cjson.decode(ARGV[3])
if redis.call("LLEN", KEYS[1]) ~= expected then return 0 end
for _, item in ipairs(updates) do
  if redis.call("HGET", KEYS[item[1]], item[2]) ~= item[3] then return 0 end
end
for _, item in ipairs(updates) do
  redis.call("HSET", KEYS[item[1]], item[2], item[4])
end
redis.call("RPUSH", KEYS[1], event)
return 1
`;
const contents = raw => Object.fromEntries(Object.entries(raw).map(([id, value]) => [id, parse(value)]).filter(([, value]) => value?.id));

export async function appendReceiptEvent(snapshot, event, markBasket = false) {
  const updates = [];
  if (markBasket) {
    const matched = receiptBasket(event.ticket, contents(snapshot.rawShop), contents(snapshot.rawEss));
    for (const item of matched.shop) updates.push([2, item.id, snapshot.rawShop[item.id], JSON.stringify(item)]);
    for (const item of matched.ess) updates.push([3, item.id, snapshot.rawEss[item.id], JSON.stringify(item)]);
  }
  const [committed] = await pipe([["EVAL", commitScript, 3, LEDGER_KEY, SHOP, ESS, snapshot.length, JSON.stringify(event), JSON.stringify(updates)]]);
  return committed === 1;
}

// Rejouer une action si un ticket ou une autre session a modifié le panier depuis sa lecture.
const basketWriteScript = `
-- ColocOps receipt basket
if redis.call("LLEN", KEYS[1]) ~= tonumber(ARGV[1]) then return 0 end
if tonumber(redis.call("GET", KEYS[5]) or "0") ~= tonumber(ARGV[2]) then return 0 end
for _, command in ipairs(cjson.decode(ARGV[3])) do
  redis.call(unpack(command))
end
redis.call("INCR", KEYS[5])
return 1
`;

export async function writeBasketAt(ledgerLength, basketVersion, commands) {
  const [applied] = await pipe([["EVAL", basketWriteScript, 5, LEDGER_KEY, SHOP, ESS, "colocops:ess:seeded", BASKET_VERSION_KEY,
    ledgerLength, basketVersion, JSON.stringify(commands)]]);
  return applied === 1;
}
