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
  assert.equal((await submit("Life-changing jackpots are waiting around every corner, and the next fortune could be moments away! Dive into the action, trigger epic bonus features, and claim your share of the rewards. https://example.workers.dev")).status, "ok");
  assert.equal((await submit("Life-changing jackpots are up for grabs right now, and the next big win could be closer than ever! Start playing today, unlock epic special bonuses, and land spectacular prizes. https://example.pages.dev")).status, "ok");
  assert.deepEqual(await submit("Life-changing jackpots are closer than you think, and the next jackpot could be just one spin away! Join the excitement, unlock massive multipliers, and turn your luck into real winnings. https://example.test/play-11-20"), { status: "ok", message: "" });
  assert.deepEqual(await submit("Incredible winnings are within your reach, and the next payout could be closer than ever! Jump in now, unlock huge winning opportunities, and chase unforgettable payouts. https://example.workers.dev"), { status: "ok", message: "" });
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

test("Contact stores a short-lived decision per request with no raw request data", async t => {
  let verification = valid;
  let forwarded = 0;
  t.mock.method(globalThis, "fetch", async url => {
    if (String(url).endsWith("/siteverify")) return Response.json(verification);
    assert.equal(url, env.GAS_CONTACT_URL);
    forwarded++;
    return Response.json({ ok: true });
  });
  const writes = [];
  const namespace = { put: async (...args) => writes.push(args) };
  const form = {
    first_name: "Private Name", email: "private@example.test", phone_number: "2025550148",
    "cf-turnstile-response": "private-token", message_questions: "Hotel https://example.test/private-location",
    source_page: "https://mindobirdwatching.com/es/contacto/?private-query"
  };
  const cases = [
    { fields: {}, spam: "clear", token: "passed", delivery: "acknowledged" },
    { fields: { message_questions: "Claim a casino bonus at https://example.test" }, spam: "gambling_promotion", token: "not_run" },
    { fields: { website: "private-honeypot" }, spam: "honeypot", token: "not_run" },
    { fields: { "cf-turnstile-response": "" }, spam: "clear", token: "missing_token" },
    { fields: {}, verify: { success: false, "error-codes": ["private-error"] }, spam: "clear", token: "rejected" },
    { fields: {}, verify: { ...valid, action: "private-action" }, spam: "clear", token: "action_mismatch" },
    { fields: {}, verify: { ...valid, hostname: "private-host.example" }, spam: "clear", token: "hostname_mismatch" },
  ];
  for (const [index, scenario] of cases.entries()) {
    verification = scenario.verify || valid;
    const deferred = [];
    const response = await onRequestPost({
      request: new Request("https://mindobirdwatching.com/api/contact", {
        method: "POST", headers: { accept: "application/json", "CF-Connecting-IP": "192.0.2.15" },
        body: new URLSearchParams({ ...form, ...scenario.fields })
      }),
      env: { ...env, MBW_CONTACT_SECURITY_AUDIT: namespace },
      waitUntil: promise => deferred.push(promise)
    });
    const result = await response.json();
    assert.equal(deferred.length, 1);
    await deferred[0];
    assert.equal(writes.length, index + 1);
    const [key, stored, options] = writes[index];
    const decision = JSON.parse(stored);
    assert.deepEqual(options, {
      expirationTtl: 604800,
      metadata: {
        spam_filter: scenario.spam, turnstile: scenario.token, delivery: scenario.delivery || "not_attempted"
      }
    });
    assert.match(decision.request_id, /^[a-f0-9-]{36}$/);
    assert.match(decision.received_at, /^\d{4}-\d{2}-\d{2}T.*Z$/);
    assert.equal(response.headers.get("x-mbw-request-id"), decision.request_id);
    assert.equal(key, `contact/${decision.received_at}/${decision.request_id}`);
    assert.deepEqual(decision, {
      request_id: decision.request_id,
      received_at: decision.received_at,
      language: "es",
      spam_filter: scenario.spam,
      turnstile: scenario.token,
      delivery: scenario.delivery || "not_attempted",
      ...(result.reference ? { receipt_fingerprint: decision.receipt_fingerprint } : {})
    });
    if (scenario.delivery === "acknowledged") {
      assert.match(decision.receipt_fingerprint, /^[a-f0-9]{64}$/);
      assert.ok(!stored.includes(result.reference));
    }
    assert.doesNotMatch(stored, /private|2025550148|192\.0\.2\.15|example\.test|https:/i);
  }
  assert.equal(forwarded, 1);
});

test("Contact delivery still succeeds when writing the security log fails", async t => {
  t.mock.method(globalThis, "fetch", async url => Response.json(
    String(url).endsWith("/siteverify") ? valid : { ok: true }
  ));
  const warning = t.mock.method(console, "warn", () => {});
  const pending = [];
  const response = await onRequestPost({
    request: new Request("https://mindobirdwatching.com/api/contact", {
      method: "POST", headers: { accept: "application/json" },
      body: new URLSearchParams({ "cf-turnstile-response": "private-token" })
    }),
    env: { ...env, MBW_CONTACT_SECURITY_AUDIT: { put: async () => { throw new Error("private storage exception"); } } },
    waitUntil: promise => pending.push(promise)
  });
  assert.equal((await response.json()).status, "ok");
  await Promise.all(pending);
  assert.equal(warning.mock.callCount(), 1);
  const logged = warning.mock.calls[0].arguments[0];
  assert.match(logged, /contact_security_audit_write_failed/);
  assert.doesNotMatch(logged, /private/);
});
