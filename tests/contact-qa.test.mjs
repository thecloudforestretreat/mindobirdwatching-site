import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { hasContactQaMarker, issueContactQaMarker } from "../functions/_shared/contact-qa.js";
import { onRequestGet } from "../functions/api/admin/contact-qa.js";
import { onRequestPost } from "../functions/api/contact/index.js";

const secret = "qa-test-signing-key";

test("Contact QA markers expire and reject modified signatures or a different key", async () => {
  const now = Date.parse("2026-12-18T15:00:00Z");
  const marker = await issueContactQaMarker(secret, now);
  assert.equal(await hasContactQaMarker(marker, secret, now), true);
  assert.equal(await hasContactQaMarker(marker, secret, now + 900000), false);
  assert.equal(await hasContactQaMarker(marker, "other-key", now), false);
  assert.equal(await hasContactQaMarker(`1${marker.slice(1, -1)}${marker.endsWith("a") ? "b" : "a"}`, secret, now), false);
  assert.equal(await hasContactQaMarker(marker, undefined, now), false);
});

test("The admin issuer redirects to the selected live language with a signed fragment", async () => {
  const env = { MBW_CONTACT_QA_SIGNING_KEY: secret };
  for (const [language, path] of [["en", "/contact/"], ["es", "/es/contacto/"]]) {
    const result = await onRequestGet({ request: new Request(`https://admin.mindobirdwatching.com/api/admin/contact-qa?lang=${language}`), env });
    const destination = new URL(result.headers.get("Location"));
    assert.equal(result.status, 302);
    assert.equal(result.headers.get("Cache-Control"), "private, no-store");
    assert.equal(destination.origin, "https://mindobirdwatching.com");
    assert.equal(destination.pathname, path);
    assert.equal(destination.search, "");
    assert.equal(await hasContactQaMarker(destination.hash.slice("#contact-qa=".length), secret), true);
  }
  const publicResult = await onRequestGet({ request: new Request("https://mindobirdwatching.com/api/admin/contact-qa?lang=en"), env });
  assert.equal(publicResult.status, 404);
  assert.equal(publicResult.headers.has("Location"), false);
});

test("Signed staff tests stop before intake, invalid markers fail closed, and ordinary inquiries still forward", async t => {
  const marker = await issueContactQaMarker(secret);
  const writes = [];
  const forwards = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (String(url).endsWith("siteverify")) return Response.json({ success: true, action: "contact", hostname: "mindobirdwatching.com" });
    forwards.push(new URLSearchParams(options.body));
    return Response.json({ ok: true });
  });
  const env = {
    GAS_CONTACT_URL: "https://example.test/contact", TURNSTILE_SECRET_KEY: "test", CF_SHARED_SECRET: "test",
    MBW_CONTACT_QA_SIGNING_KEY: secret,
    MBW_CONTACT_SECURITY_AUDIT: { async put(key, value, options) { writes.push({key, value, options}); } }
  };
  for (const [value, token, expected] of [[marker, "", "error"], ["qa", "valid-turnstile", "qa_invalid"], [marker, "valid-turnstile", "qa_only"], [null, "valid-turnstile", "ok"]]) {
    const work = [];
    const result = await onRequestPost({
      request: new Request("https://mindobirdwatching.com/api/contact", {
        method: "POST", headers: { accept: "application/json" },
        body: new URLSearchParams({ ...(value === null ? {} : {contact_qa: value}), "cf-turnstile-response": token })
      }), env, waitUntil: promise => work.push(promise)
    });
    assert.equal((await result.json()).status, expected);
    await Promise.all(work);
  }
  assert.deepEqual(writes.map(write => write.options.metadata.traffic), ["qa", undefined, "qa", undefined]);
  assert.deepEqual(writes.map(write => JSON.parse(write.value).turnstile), ["missing_token", "not_run", "passed", "passed"]);
  assert.deepEqual(writes.map(write => write.options.metadata.delivery), ["not_attempted", "not_attempted", "not_attempted", "acknowledged"]);
  assert.equal(forwards.length, 1);
  assert.equal(forwards[0].has("contact_qa"), false);
  assert.ok(!JSON.stringify(writes).includes(marker));
});

test("The browser removes the marker from the address and stops expired QA submissions", async () => {
  const marker = await issueContactQaMarker(secret);
  const script = readFileSync(new URL("../assets/js/contact-qa.js", import.meta.url), "utf8");
  const events = {};
  let visibleUrl;
  const notice = { hidden: true, dataset: { expired: "Expired" } };
  const form = { addEventListener: (type, callback) => { events[type] = callback; } };
  let now = Date.now();
  vm.runInNewContext(script, {
    location: { hash: `#contact-qa=${marker}`, pathname: "/es/contacto/", search: "" },
    history: { replaceState: (state, title, url) => { visibleUrl = url; } },
    document: { addEventListener: (type, callback) => callback(), getElementById: id => id === "contactForm" ? form : notice },
    Date: { now: () => now }
  });
  const formData = new Map();
  events.formdata({ formData });
  assert.equal(notice.hidden, false);
  assert.equal(visibleUrl, "/es/contacto/#contactForm");
  assert.equal(formData.get("contact_qa"), marker);
  now += 900001;
  let prevented = false;
  events.submit({ preventDefault: () => { prevented = true; }, stopImmediatePropagation() {} });
  assert.equal(prevented, true);
  assert.equal(notice.textContent, "Expired");
});
