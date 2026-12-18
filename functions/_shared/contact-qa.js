const lifetime = 15 * 60 * 1000;
const encoder = new TextEncoder();
const purpose = "mbw-contact-qa-v1\n";

function signingKey(secret) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function issueContactQaMarker(secret, now = Date.now()) {
  const marker = `${now + lifetime}.${crypto.randomUUID()}`;
  const mac = await crypto.subtle.sign("HMAC", await signingKey(secret), encoder.encode(purpose + marker));
  return `${marker}.${Array.from(new Uint8Array(mac), byte => byte.toString(16).padStart(2, "0")).join("")}`;
}

export async function hasContactQaMarker(value, secret, now = Date.now()) {
  if (!secret || typeof value !== "string" || value.length !== 115) return false;
  const match = /^(\d{13})\.([a-f0-9-]{36})\.([a-f0-9]{64})$/.exec(value);
  if (!match || Number(match[1]) <= now || Number(match[1]) > now + lifetime + 30000) return false;
  const mac = Uint8Array.from(match[3].match(/../g), byte => parseInt(byte, 16));
  return crypto.subtle.verify("HMAC", await signingKey(secret), mac, encoder.encode(`${purpose}${match[1]}.${match[2]}`));
}
