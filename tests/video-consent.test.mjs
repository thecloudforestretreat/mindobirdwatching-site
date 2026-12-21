import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const site = readFileSync(new URL("../assets/js/site.js", import.meta.url), "utf8");
const consentScript = site.split("/* Third-party video players")[1]
  .split("/* MBW shared attribution loader */")[0].replace(/^[^]*?\*\//, "");
const source = "https://www.youtube-nocookie.com/embed/EZLHyzDKIac";

function fixture({ choice = "unknown", gpc = false, qa = false, search = "" } = {}) {
  const listeners = new Map();
  const navigation = [];
  const connected = new Set();

  function iframe(attributes) {
    const attrs = new Map(Object.entries(attributes));
    const frame = {
      hasAttribute: (name) => attrs.has(name),
      getAttribute: (name) => attrs.get(name) ?? null,
      setAttribute(name, value) {
        attrs.set(name, value);
        if (connected.has(frame) && name === "src") navigation.push("mutated connected iframe");
      },
      removeAttribute: (name) => attrs.delete(name),
      cloneNode: () => iframe(Object.fromEntries(attrs)),
      replaceWith(replacement) {
        assert.ok(connected.delete(frame));
        connected.add(replacement);
        navigation.push(replacement.getAttribute("srcdoc") ?? replacement.getAttribute("src"));
      },
    };
    return frame;
  }

  const fallback = iframe({ "data-mbw-video-src": source, srcdoc: "Watch on YouTube", loading: "lazy" });
  connected.add(fallback);
  const window = {
    __mbwConsentStatus: choice,
    navigator: { globalPrivacyControl: gpc },
    location: { search },
    sessionStorage: { getItem: () => (qa ? "1" : null) },
  };
  const document = {
    readyState: "complete",
    querySelectorAll: () => [...connected],
    addEventListener: (name, listener) => listeners.set(name, listener),
  };
  runInNewContext(consentScript, { window, document, URLSearchParams });

  return {
    frame: () => [...connected][0],
    fallback,
    navigation,
    choose(status) {
      window.__mbwConsentStatus = status;
      listeners.get("mbw:consent-update")();
    },
  };
}

test("acceptance mounts a new player, withdrawal restores the original fallback, and reacceptance works", () => {
  const page = fixture();
  assert.equal(page.frame(), page.fallback);
  page.choose("accepted");
  const player = page.frame();
  assert.notEqual(player, page.fallback);
  assert.equal(player.getAttribute("src"), source);
  assert.equal(player.hasAttribute("srcdoc"), false);
  assert.equal(player.getAttribute("loading"), "lazy");
  page.choose("accepted");
  assert.equal(page.frame(), player);
  page.choose("rejected");
  assert.equal(page.frame(), page.fallback);
  assert.equal(page.fallback.hasAttribute("src"), false);
  page.choose("accepted");
  assert.notEqual(page.frame(), player);
  assert.deepEqual(page.navigation, [source, "Watch on YouTube", source]);
});

test("stored consent loads at startup, while rejection, GPC, and QA still keep the local fallback", () => {
  assert.deepEqual(fixture({ choice: "accepted" }).navigation, [source]);
  for (const options of [
    { choice: "rejected" },
    { choice: "accepted", gpc: true },
    { choice: "accepted", qa: true },
    { choice: "accepted", search: "?mbw_qa=1" },
  ]) {
    const page = fixture(options);
    assert.equal(page.frame(), page.fallback);
    assert.deepEqual(page.navigation, []);
  }
});
