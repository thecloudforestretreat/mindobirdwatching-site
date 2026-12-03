import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const origin = "https://mindobirdwatching.com";
async function request(path, options) {
  return fetch(origin + path, { signal: AbortSignal.timeout(15000), ...options });
}

for (const path of ["/", "/es/", "/book-tour/", "/es/reservar-tour/"]) {
  const response = await request(path);
  assert.equal(response.status, 200, path);
  assert.match(await response.text(), /(?:site-config|mbw-attribution)\.js/, path);
  console.log("Production page wiring:", path);
}

const modulePath = "/assets/js/mbw-attribution.js";
const response = await request(modulePath);
assert.equal(response.status, 200);
const expected = await readFile(new URL(".." + modulePath, import.meta.url), "utf8");
assert.ok((await response.text()).trim() === expected.trim(), "Production attribution module differs from checked source");

for (const endpoint of ["session", "contact-intent"]) {
  const response = await request("/api/attribution/" + endpoint, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", "Sec-GPC": "1" },
    body: "{}"
  });
  assert.equal(response.status, 403, endpoint + " must reject GPC");
  assert.equal((await response.json()).error, "privacy_signal");
  console.log("Production GPC guard:", endpoint);
}
console.log("Passed wiring and privacy guards. This check does not write or read database records.");
