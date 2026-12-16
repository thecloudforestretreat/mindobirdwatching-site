import assert from "node:assert/strict";
import test from "node:test";
import { onRequestPost } from "../functions/api/contact/index.js";

test("Contact drops both spam examples and forwards legitimate inquiries after verification", async t => {
  const env = { GAS_CONTACT_URL: "https://example.test/contact", TURNSTILE_SECRET_KEY: "test", CF_SHARED_SECRET: "test" };
  const fetch = t.mock.method(globalThis, "fetch", async url =>
    Response.json(String(url).includes("siteverify") ? { success: true } : { ok: true, status: "ok" })
  );
  const submit = async (message, token = "fixture") => (await onRequestPost({
    env,
    request: new Request("https://mindobirdwatching.com/api/contact/", {
      method: "POST", headers: { accept: "application/json" },
      body: new URLSearchParams({ message_questions: message, "cf-turnstile-response": token }),
    }),
  })).json();
  assert.deepEqual(await submit("Winnings are one spin away. Claim the rewards at https://example.test."), { status: "ok", message: "" });
  assert.deepEqual(await submit("Vielleicht gefällt dir mein Profil http://itsjackpottime.com"), { status: "ok", message: "" });
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal((await submit("Could you pick us up at the Casino Hotel for a July birding tour? Map: https://example.test")).status, "ok");
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal((await submit("Is a birding tour available?", "")).status, "error");
  assert.equal(fetch.mock.callCount(), 2);
});
