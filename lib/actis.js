import { PERSON_COUNT } from "../public/household.mjs";
export function isActiveActi(acti, date) {
  return !!acti && (!acti.date || acti.date >= date);
}

// Compare les fiches encore stockées pour préserver une date modifiée pendant la lecture du cron.
const EXPIRE_ACTIS = `
for i = 1, #ARGV, 2 do
  local id = ARGV[i]
  if redis.call("HGET", KEYS[1], id) == ARGV[i + 1] then
    redis.call("HDEL", KEYS[1], id)
    redis.call("HDEL", KEYS[2], id)
    for person = 0, ${PERSON_COUNT - 1} do
      redis.call("HDEL", KEYS[3], id.."|"..person)
    end
  end
end
return 1
`;

export function expireActisCommand(expired) {
  return ["EVAL", EXPIRE_ACTIS, 3, "colocops:actis", "colocops:votes", "colocops:rsvps", ...expired.flat()];
}
