// Même transition que eveningChange, au sein d'une seule commande Redis.
// Une origine vide est distincte d'une origine inconnue (anciens clients).
export const EVENING_SCRIPT = `
local dinnerKey, calKey = KEYS[1], KEYS[2]
local person, cell, mode, value = ARGV[1], ARGV[2], ARGV[3], ARGV[4]
local origin = 'before:' .. person
local prev = redis.call('HGET', dinnerKey, person) or ''
local f = redis.call('HGET', calKey, cell) or ''
local before = redis.call('HGET', dinnerKey, origin)
local s, oldF = prev, f

if mode == 'calendar' or mode == 'legacyCalendar' then
  f, before = value, false
  if mode == 'calendar' and (f == '' or (f == 'X') ~= (s == 'non')) then s = '' end
else
  s = value
  if mode == 'dinner' or before then
    if s == '' then
      f, before = before or f, false
    else
      before = before or f
      local present = 'L' .. (string.find(before, 'S', 1, true) and 'S' or '')
                          .. (string.find(before, 'A', 1, true) and 'A' or '')
      f = s == 'non' and 'X' or present
    end
  end
end

if f ~= oldF then
  if f == '' then redis.call('HDEL', calKey, cell)
  else redis.call('HSET', calKey, cell, f); redis.call('EXPIRE', calKey, 5184000) end
end
if s == '' then redis.call('HDEL', dinnerKey, person)
else redis.call('HSET', dinnerKey, person, s); redis.call('EXPIRE', dinnerKey, 259200) end
if before then redis.call('HSET', dinnerKey, origin, before)
else redis.call('HDEL', dinnerKey, origin) end
return {prev, s, f}
`;
