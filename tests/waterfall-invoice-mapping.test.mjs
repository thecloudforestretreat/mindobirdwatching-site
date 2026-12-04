import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const worker = fs.readFileSync(new URL("../mbw-stripe-checkout-worker-v44.js", import.meta.url), "utf8");
const page = fs.readFileSync(new URL("../book-tour/create/index.html", import.meta.url), "utf8");

test("Waterfall Hike uses $20 inline pricing in both languages", () => {
  for (const language of ["en", "es"]) {
    const entry = worker.match(new RegExp(`"tour_code": "MBW013",\\s+"language": "${language}"[^}]+`))?.[0];
    assert.ok(entry, language);
    assert.match(entry, /"status": "active"/);
    assert.match(entry, /"use_inline_price": true/);
    assert.match(entry, /"amount_display": "\$20\.00"/);
  }
});

test("CRM invoice mapping uses exact codes and leaves unavailable products blank", () => {
  const codes = ["MBW013", "ACT003", "ACT009", "ACT017-R2"];
  const state = { tours: codes.map(tour_code => ({ tour_code, language: "en" })) };
  const source = page.match(/  function inboundTourCode\(item, language\) \{[\s\S]*?\n  \}/)[0];
  const resolve = vm.runInNewContext(`(${source.trim()})`, { state });
  for (const code of codes) assert.equal(resolve({ product_selected: `${code} - Name` }, "en"), code);
  assert.equal(resolve({ product_selected: "ACT002 - Waterfalls" }, "en"), "");
  assert.equal(resolve({ tour: "Waterfall Hike" }, "en"), "");
  assert.equal(resolve({ product_selected: "MBW013" }, "es"), "");
});

test("website waterfall and explicit transport retain catalog identity through itinerary and Stripe", async () => {
  const { productForFormChoice } = await import("../functions/_shared/activity-choices.js");
  const itinerary = fs.readFileSync(new URL("../admin/itinerary-generator/index.html", import.meta.url), "utf8");
  const crm = fs.readFileSync(new URL("../admin/guest-crm/index.html", import.meta.url), "utf8");
  const productOptions = itinerary.match(/const PRODUCT_OPTIONS = \[([\s\S]*?)\];/)?.[1];
  assert.ok(productOptions);
  const rulesSource = ["productCodeFromPreset", "catalogProductPreset"].map(name => {
    const match = itinerary.match(new RegExp(`      function ${name}\\([^]*?\\n      \\}`));
    assert.ok(match, name);
    return match[0];
  }).join("\n");
  const preset = vm.runInNewContext(`${rulesSource}; catalogProductPreset`, { PRODUCT_OPTIONS: vm.runInNewContext(`[${productOptions}]`) });
  const handoffSource = crm.match(/      function itineraryProduct\(value,tour\)\{[^\n]+/)?.[0];
  const handoff = vm.runInNewContext(`${handoffSource}; itineraryProduct`, {
    clean: value => String(value ?? "").trim(),
    productCodeFromValue: value => String(value ?? "").split(" - ")[0],
  });
  const available = ["MBW013", "TRANS06"].flatMap(tour_code => ["en", "es"].map(language => {
    assert.match(worker, new RegExp(`"tour_code": "${tour_code}",\\s+"language": "${language}"[^}]*"status": "active"`));
    return { tour_code, language };
  }));
  const source = page.match(/  function inboundTourCode\(item, language\) \{[\s\S]*?\n  \}/)[0];
  const invoiceCode = vm.runInNewContext(`(${source.trim()})`, { state: { tours: available } });
  for (const [choice, label, expected] of [
    [productForFormChoice("Waterfall Tour"), "MBW013 - Waterfall Hike", "MBW013"],
    ["TRANS06 - Quito → Mindo → Quito", "TRANS06 - Quito -> Mindo -> Quito", "TRANS06"],
  ]) {
    const product_selected = preset(handoff(choice));
    assert.equal(product_selected, label);
    assert.equal(invoiceCode({ product_selected }, "en"), expected);
    assert.equal(invoiceCode({ product_selected }, "es"), expected);
  }
  assert.equal(preset("ACT002 - Waterfalls"), "");
  assert.equal(invoiceCode({ product_selected: "ACT002 - Waterfalls" }, "en"), "");
  assert.equal(preset("Discuss TRANS06 with the guest"), "");
  assert.equal(preset("TRANS06-UNKNOWN - Mixed route"), "");
  assert.equal(preset("Transportation Requested"), "");
});
