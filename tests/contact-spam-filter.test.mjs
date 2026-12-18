import assert from "node:assert/strict";
import test from "node:test";
import { onRequestPost } from "../functions/api/contact/index.js";

const env = { GAS_CONTACT_URL: "https://example.test/contact", TURNSTILE_SECRET_KEY: "test", CF_SHARED_SECRET: "test" };
const valid = { success: true, action: "contact", hostname: "mindobirdwatching.com" };

const submit = async (message, token = "fixture") => (await onRequestPost({
  env,
  request: new Request("https://mindobirdwatching.com/api/contact/", {
    method: "POST", headers: { accept: "application/json" },
    body: new URLSearchParams({ message_questions: message, "cf-turnstile-response": token }),
  }),
})).json();

test("Contact drops older and new gambling spam before forwarding", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => assert.fail("Spam must not call an external service"));
  assert.deepEqual(await submit("Winnings are one spin away. Claim the rewards at https://example.test."), { status: "ok", message: "" });
  assert.deepEqual(await submit("Vielleicht gefällt dir mein Profil http://itsjackpottime.com"), { status: "ok", message: "" });
  assert.deepEqual(await submit("Fortunes are up for grabs right now, and the next fortune could be right around the corner! Join the excitement, unleash epic multipliers, and turn your luck into real winnings. https://telegra.ph/example"), { status: "ok", message: "" });
  assert.deepEqual(await submit("Huge rewards are closer than you think, and the next big win could be moments away! Start playing today, discover massive winning opportunities, and land spectacular prizes. https://telegra.ph/example"), { status: "ok", message: "" });
  assert.deepEqual(await submit("Empieza a jugar y reclama tus giros gratis. https://example.test"), { status: "ok", message: "" });
  assert.equal(fetch.mock.callCount(), 0);
});

test("Contact preserves legitimate links in English and Spanish after verification", async t => {
  const forwarded = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === env.GAS_CONTACT_URL) {
      forwarded.push(new URLSearchParams(options.body).get("message_questions"));
      return Response.json({ ok: true });
    }
    const hostname = forwarded.length === 0 ? valid.hostname : `www.${valid.hostname}`;
    return Response.json({ ...valid, hostname });
  });
  const inquiries = [
    "Could you pick us up at the Casino Hotel for a birding tour? Here is the map: https://maps.app.goo.gl/example",
    "¿Nos pueden recoger en este hotel? https://www.google.com/maps/search/Mindo También tenemos esta lista de aves: https://telegra.ph/example",
  ];
  for (const inquiry of inquiries) {
    assert.equal((await submit(inquiry)).status, "ok");
  }
  assert.deepEqual(forwarded, inquiries);
});

test("Contact requires a successful token for the contact action on an allowed hostname", async t => {
  const message = "Is a birding tour available?";
  let verification = valid;
  const fetch = t.mock.method(globalThis, "fetch", async url => {
    assert.match(url, /siteverify$/);
    return Response.json(verification);
  });
  assert.equal((await submit("Is a birding tour available?", "")).status, "error");
  assert.equal(fetch.mock.callCount(), 0);
  for (verification of [
    { ...valid, success: false },
    { ...valid, action: undefined },
    { ...valid, action: "booking" },
    { ...valid, hostname: undefined },
    { ...valid, hostname: "other.example" },
  ]) {
    assert.equal((await submit(message)).status, "error");
  }
  assert.equal(fetch.mock.callCount(), 5);
});
