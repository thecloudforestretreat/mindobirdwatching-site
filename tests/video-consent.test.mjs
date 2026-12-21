import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const site = readFileSync(new URL("../assets/js/site.js", import.meta.url), "utf8");
const consentScript = site.split("/* Third-party video players")[1]
  .split("/* MBW shared attribution loader */")[0].replace(/^[^]*?\*\//, "");
const source = "https://www.youtube-nocookie.com/embed/EZLHyzDKIac";

function fixture({ choice = "unknown", gpc = false, qa = false, search = "", observe = false } = {}) {
  const listeners = new Map();
  const navigation = [];
  const connected = new Set();
  const observing = new Set();
  let active = true;
  let onVisibility;

  function iframe(attributes = {}) {
    const attrs = new Map(Object.entries(attributes));
    const frame = {
      get attributes() { return [...attrs].map(([name, value]) => ({ name, value })); },
      get isConnected() { return connected.has(frame); },
      closest: () => active ? null : {},
      hasAttribute: (name) => attrs.has(name),
      getAttribute: (name) => attrs.get(name) ?? null,
      setAttribute(name, value) {
        attrs.set(name, value);
        if (connected.has(frame) && name === "src") navigation.push("mutated connected iframe");
      },
      replaceWith(replacement) {
        assert.ok(connected.delete(frame));
        connected.add(replacement);
        navigation.push(replacement.getAttribute("srcdoc") ?? replacement.getAttribute("src"));
      },
    };
    return frame;
  }

  const fallback = iframe({ "data-mbw-video-src": source, srcdoc: "Watch on YouTube", loading: "lazy", title: "Tour video" });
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
    createElement: () => iframe(),
    addEventListener: (name, listener) => listeners.set(name, listener),
  };
  class IntersectionObserver {
    constructor(callback) { onVisibility = callback; }
    observe(frame) { observing.add(frame); }
    unobserve(frame) { observing.delete(frame); }
  }
  runInNewContext(consentScript, { window, document, URLSearchParams, IntersectionObserver: observe ? IntersectionObserver : undefined });

  return {
    frame: () => [...connected][0],
    fallback,
    navigation,
    observing,
    intersect: (frame = fallback) => onVisibility([{ target: frame, isIntersecting: true }]),
    setActive(value) {
      active = value;
      listeners.get("mbw:video-slide-change")();
    },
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
  assert.equal(player.hasAttribute("loading"), false);
  assert.equal(player.getAttribute("title"), "Tour video");
  page.choose("accepted");
  assert.equal(page.frame(), player);
  page.choose("rejected");
  assert.equal(page.frame(), page.fallback);
  assert.equal(page.fallback.hasAttribute("src"), false);
  page.choose("accepted");
  assert.notEqual(page.frame(), player);
  assert.deepEqual(page.navigation, [source, "Watch on YouTube", source]);
});

test("saved consent loads the visible active slide and destroys a hidden player", () => {
  const page = fixture({ choice: "accepted", observe: true });
  assert.ok(page.observing.has(page.fallback));
  assert.deepEqual(page.navigation, []);
  page.intersect();
  assert.equal(page.frame().getAttribute("src"), source);
  page.setActive(false);
  assert.equal(page.frame(), page.fallback);
  assert.equal(page.observing.size, 0);
  page.intersect();
  assert.equal(page.frame(), page.fallback);
  page.setActive(true);
  page.intersect();
  assert.deepEqual(page.navigation, [source, "Watch on YouTube", source]);
});

test("a queued visibility callback cannot load a video after consent is withdrawn", () => {
  const page = fixture({ choice: "accepted", observe: true });
  page.choose("rejected");
  assert.equal(page.observing.size, 0);
  page.intersect();
  assert.equal(page.frame(), page.fallback);
  assert.deepEqual(page.navigation, []);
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
