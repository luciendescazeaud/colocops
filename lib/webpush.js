// Web Push sans dépendance (module crypto de Node) : signature VAPID (RFC 8292) + chiffrement aes128gcm (RFC 8291 / 8188).
// Aucun appel à un LLM, aucun token : le serveur envoie un petit message chiffré au service de notifications d'Apple / Google.
// Clés : VAPID_PUBLIC_KEY (point P-256 non compressé, 65 octets en base64url) et VAPID_PRIVATE_KEY (32 octets en base64url),
// générées une fois en local (node dev/vapid.mjs) et stockées uniquement dans les variables d'environnement Vercel.
import crypto from "node:crypto";

export const b64u = buf => Buffer.from(buf).toString("base64url");
export const unb64u = s => Buffer.from(String(s || ""), "base64url");
const hmac = (key, data) => crypto.createHmac("sha256", key).update(data).digest();

export function vapidKeys() {
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  return pub && priv ? { pub, priv } : null;
}

// Génère une paire de clés VAPID (utilisé par dev/vapid.mjs et les tests)
export function generateVapid() {
  const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
  return { pub: b64u(ecdh.getPublicKey()), priv: b64u(ecdh.getPrivateKey()) };
}

function privateKeyObject(pub, priv) {
  const P = unb64u(pub);
  return crypto.createPrivateKey({ key: { kty: "EC", crv: "P-256", x: b64u(P.subarray(1, 33)), y: b64u(P.subarray(33, 65)), d: priv }, format: "jwk" });
}

// En-tête Authorization VAPID pour un endpoint donné (JWT ES256 valable 12 h)
export function vapidHeader(endpoint, keys, subject, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const claims = b64u(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject || "https://example.invalid" }));
  const sig = crypto.sign("sha256", Buffer.from(`${head}.${claims}`), { key: privateKeyObject(keys.pub, keys.priv), dsaEncoding: "ieee-p1363" });
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${keys.pub}`;
}

// Chiffre la charge utile pour un abonnement {keys:{p256dh, auth}} (un seul enregistrement, rs = 4096)
export function encrypt(payload, sub, salt = crypto.randomBytes(16), ecdh = null) {
  const ua = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  if (ua.length !== 65 || auth.length < 16) throw new Error("subscription keys");
  if (!ecdh) { ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys(); }
  const as = ecdh.getPublicKey(), secret = ecdh.computeSecret(ua);
  const ikm = hmac(hmac(auth, secret), Buffer.concat([Buffer.from("WebPush: info\0"), ua, as, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: aes128gcm\0"), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: nonce\0"), Buffer.from([1])])).subarray(0, 12);
  const c = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const body = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21); salt.copy(head, 0); head.writeUInt32BE(4096, 16); head[20] = as.length;
  return Buffer.concat([head, as, body]);
}

// Envoie une notification. Renvoie {ok, gone, status} ; gone = abonnement expiré à supprimer.
export async function sendPush(sub, data, keys = vapidKeys(), opts = {}) {
  if (!keys || !sub || !sub.endpoint) return { ok: false, status: 0 };
  const res = await fetch(sub.endpoint, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(4000),
    headers: { Authorization: vapidHeader(sub.endpoint, keys, process.env.VAPID_SUBJECT), TTL: String(opts.ttl || 6 * 3600),
      "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", Urgency: opts.urgency || "normal" },
    body: encrypt(JSON.stringify(data), sub)
  });
  return { ok: res.status >= 200 && res.status < 300, gone: res.status === 404 || res.status === 410, status: res.status };
}
