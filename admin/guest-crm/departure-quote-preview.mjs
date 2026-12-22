import { calculateChichoPayout, calculateQuoteFromGuideCost, DEPARTURE_GUEST_LIMIT, HALF_DAY, FULL_DAY } from "../assets/js/departure-rates.mjs";

const JEWELS = "MBW004";
const CUTOVER = "2027-01-01";
export const QUOTE_PRODUCTS = Object.freeze({
  [JEWELS]: { name: "Jewels of the Morning Forest", length: "Half day", floor: 6000, cap: 6000, legacyCost: 3500 },
  [HALF_DAY]: { name: "Cock-of-the-Rock", length: "Half day", floor: 8500, cap: 10000, legacyCost: 6000 },
  [FULL_DAY]: { name: "Quest", length: "Full day", floor: 0, sharedFloor: 11000, cap: 12500, legacyCost: 8000 },
});

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const usd = cents => money.format(cents / 100);
const tourDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const capacityUrl = "/api/admin/departure-capacity";
const activeParty = party => party.stage === "booked" || party.stage === "deposit_paid";
const digitCents = input => input.value !== "" && input.validity.valid && Number.isFinite(input.valueAsNumber)
  ? Math.round(input.valueAsNumber * 100) : null;

export function nextQuoteDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const day = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(day.valueOf()) || day.toISOString().slice(0, 10) !== date) return "";
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

async function requestCapacity(scope, change) {
  const response = await fetch(change ? capacityUrl : `${capacityUrl}?${new URLSearchParams(scope)}`,
    change ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...scope, ...change }),
      signal: AbortSignal.timeout(10000) } : { cache: "no-store", signal: AbortSignal.timeout(10000) });
  const data = await response.json();
  if ((!response.ok && response.status !== 409) || !Number.isSafeInteger(data.revision)) {
    throw new Error("Shared capacity is temporarily unavailable.");
  }
  return data;
}

async function readStripeDeposit(inquiryId) {
  const response = await fetch(`/api/crm/deposits?${new URLSearchParams({ inquiry_id: inquiryId })}`,
    { cache: "no-store", signal: AbortSignal.timeout(12000) });
  const data = await response.json();
  if (!response.ok || data.ok !== true || !Array.isArray(data.deposits) || data.more) return 0;
  const unique = new Map();
  for (const deposit of data.deposits) {
    const state = String(deposit.status || "").toLowerCase();
    if (!deposit.payment_intent_id || String(deposit.currency || "").toLowerCase() !== "usd"
        || !["succeeded", "paid", "deposit_paid", "applied", "partially_refunded"].includes(state)) continue;
    const cash = Math.round((Number(deposit.amount) - Number(deposit.refunded_amount || 0)) * 100);
    if (Number.isSafeInteger(cash) && cash > 0) unique.set(deposit.payment_intent_id, cash);
  }
  return [...unique.values()].reduce((sum, amount) => sum + amount, 0);
}

export function groupQuoteParties(lead) {
  const groups = new Map();
  for (const party of lead.parties) {
    if (!activeParty(party) || party.date !== lead.date) continue;
    const compatibleGroup = party.productCode === JEWELS ? "jewels" : "cock-and-quest";
    const scope = { date: lead.date, kind: party.departureId ? "departure" : "inquiry",
      id: party.departureId || party.inquiryId || party.id };
    const key = JSON.stringify([compatibleGroup, scope.kind, scope.id]);
    if (!groups.has(key)) groups.set(key, { key, scope, parties: [] });
    groups.get(key).parties.push(party);
  }
  return [...groups.values()];
}

export function sharedMorningCandidate(groups) {
  // Keep confirmed departure assignments intact. Show a combined scenario only
  // when there is one unassigned party of two or more for each compatible tour.
  const unassigned = groups.filter(group => group.scope.kind === "inquiry" && group.parties.length === 1);
  const forTour = code => unassigned.filter(group => group.parties[0].productCode === code && group.parties[0].guests >= 2);
  const half = forTour(HALF_DAY);
  const full = forTour(FULL_DAY);
  if (half.length !== 1 || full.length !== 1) return null;
  const members = [half[0], full[0]];
  const ids = members.map(group => group.scope.id).sort();
  if (ids[0] === ids[1]) return null;
  const id = `shared-morning:${ids.join(":")}`;
  return { key: id, scope: { date: half[0].scope.date, kind: "departure", id },
    parties: members.flatMap(group => group.parties), members };
}

function groupMatchesTour(group, code) {
  if (code === HALF_DAY) return group.parties.some(party => party.productCode !== JEWELS);
  return group.parties.some(party => party.productCode === code);
}

export function projectDepartureSeats(lead, group, capacity) {
  const confirmed = group.parties.filter(p => p.stage === "booked").reduce((sum, p) => sum + p.guests, 0);
  const depositPaid = group.parties.filter(p => p.stage === "deposit_paid").reduce((sum, p) => sum + p.guests, 0);
  const ifJoined = confirmed + depositPaid + lead.guests;
  const limit = capacity ?? DEPARTURE_GUEST_LIMIT;
  return { confirmed, depositPaid, ifJoined, spotsLeft: Math.max(0, limit - ifJoined),
    exceedsLimit: ifJoined > limit };
}

function quoteGuestCount(code, guests, parties, productCode) {
  return parties.filter(p => p.productCode === productCode).reduce((sum, p) => sum + p.guests, 0)
    + (code === productCode ? guests : 0);
}

export function quoteTour({ code, date, guests, parties = [], tourTotals = new Map(), agreedCost = 0 }) {
  const product = QUOTE_PRODUCTS[code];
  const count = productCode => quoteGuestCount(code, guests, parties, productCode);
  const groupSize = guests + parties.reduce((sum, p) => sum + p.guests, 0);
  const totals = parties.map(p => tourTotals.get(p.id) || p.revenueCents);
  const oneFullDayMixed = parties.length && count(FULL_DAY) === 1 && count(HALF_DAY) > 0;
  const review = reason => ({ state: "review", minimum: null, maximum: product.cap, reason });
  if (groupSize > DEPARTURE_GUEST_LIMIT) {
    const reason = !agreedCost ? `Enter the all-in cost for ${groupSize} guests.`
      : totals.some(cents => !cents) ? "Existing tour price needed." : "";
    if (reason) return { state: "review", minimum: null, maximum: null, reason };
  }
  if (groupSize === 1) return review("Solo pricing needs review.");
  if (totals.some(cents => !cents)) return review("Existing tour price needed.");
  if (oneFullDayMixed && !agreedCost) {
    return { state: "review", minimum: product.floor, maximum: product.cap,
      reason: "One full-day guest. Confirm the total group cost." };
  }

  const proposed = date >= CUTOVER && !parties.some(party => party.grandfathered);
  const counts = { halfDayGuests: count(HALF_DAY), fullDayGuests: count(FULL_DAY) };
  let grossCents = agreedCost;
  if (!grossCents && code !== JEWELS && proposed) {
    const payout = calculateChichoPayout(counts);
    if (payout.status !== "priced") return review(payout.reason);
    grossCents = payout.grossCents;
  }
  if (!grossCents) {
    grossCents = Object.entries(QUOTE_PRODUCTS).reduce((sum, [productCode, tour]) => sum + count(productCode) * tour.legacyCost, 0);
  }
  const confirmedRevenueCents = totals.reduce((sum, cents) => sum + cents, 0);
  const result = calculateQuoteFromGuideCost({ grossCents, guests, ceilingCents: product.cap, confirmedRevenueCents });
  // Raise the minimum to the next $5. Rounding down would miss the margin.
  const floor = parties.length ? product.sharedFloor ?? product.floor : product.floor;
  const minimum = Math.max(floor, Math.ceil(result.minimumCents / 500) * 500);
  const basis = { grossCents, marginMinimum: result.minimumCents };
  if (minimum > product.cap) return { state: "above", minimum, maximum: product.cap, reason: "30% minimum exceeds the cap.", basis };
  if (groupSize > guests && groupSize - guests < 2) {
    return { state: "review", minimum, maximum: product.cap, reason: "Shared price pending a second booked or deposit-held guest." };
  }
  return { state: "priced", minimum, maximum: product.cap, reason: "", basis };
}

const el = (tag, className, value) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
};

const capacityForPreview = entry => entry.testCapacity ?? entry.saved?.capacity ?? null;

function capacityLabel(lead, entry) {
  const limit = capacityForPreview(entry);
  const seats = projectDepartureSeats(lead, entry, limit);
  if (limit === null) {
    if (entry.members) return `${seats.ifJoined} seats needed · Confirm shared capacity`;
    const estimate = seats.exceedsLimit ? `over the ${DEPARTURE_GUEST_LIMIT}-guest planning limit`
      : `${seats.spotsLeft} estimated left`;
    return `Capacity needs confirmation · ${estimate}`;
  }
  const label = entry.testCapacity == null ? "Capacity" : "Test capacity";
  return seats.exceedsLimit ? `0 left · ${label} ${limit}, needs ${seats.ifJoined}`
    : `${seats.spotsLeft} left if they join · ${label} ${limit}`;
}

export function departurePlans(lead, date) {
  const scopedLead = { ...lead, date, departureId: lead.date === date ? lead.departureId : "" };
  const entries = groupQuoteParties(scopedLead).filter(entry => !entry.parties.some(party => party.privateOnly));
  entries.sort((a, b) => Number(b.parties.some(p => p.stage === "booked")) - Number(a.parties.some(p => p.stage === "booked")));
  const shared = !scopedLead.departureId && sharedMorningCandidate(entries);
  return shared ? [shared, ...entries.filter(entry => !shared.members.includes(entry))] : entries;
}

function logisticsAlert(lead, entry) {
  const guests = entry ? projectDepartureSeats(lead, entry, capacityForPreview(entry)).ifJoined : lead.guests;
  if (guests <= DEPARTURE_GUEST_LIMIT) return "";
  const saved = entry?.saved?.capacity;
  return saved >= guests ? "Large group · Confirm the vehicle and guide plan."
    : `Vehicle or split departure to confirm for ${guests} guests.`;
}

export function mountDepartureQuotePreview(panel, readLead) {
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = new URL("./departure-quote-preview.css?v=20261222-plans", import.meta.url).href;
  document.head.append(css);
  panel.classList.add("departure-quote");
  panel.innerHTML = `
    <details data-field="disclosure" class="departure-quote__disclosure">
      <summary>Group quote preview</summary>
      <div class="departure-quote__body">
        <p class="departure-quote__context" data-field="context"></p>
        <div class="departure-quote__modes" data-field="modes" role="group" aria-label="Compare booking plans">
          <button type="button" data-mode="share">Share a departure</button>
          <button type="button" data-mode="split">Run separately</button>
          <button type="button" data-mode="alternate">Next day</button>
        </div>
        <p class="departure-quote__context" data-field="alternate-date" hidden></p>
        <div class="departure-quote__plan-layout" data-field="plan">
          <div class="departure-quote__summary" data-field="summary" aria-label="Quote options"></div>
          <section class="departure-quote__activity" data-field="activity" aria-label="Selected booking plan">
          <div class="departure-quote__roster" data-field="roster"></div>
          <div data-field="split-detail" hidden></div>
          </section>
        </div>
        <details class="departure-quote__scenario" data-field="test">
          <summary>Test with a hypothetical party</summary>
          <div class="departure-quote__inputs">
            <label class="departure-quote__input">Existing tour<select data-field="test-tour">
              <option value="MBW005">Cock-of-the-Rock</option><option value="MBW006">Quest</option>
            </select></label>
            <label class="departure-quote__input">Guests<input data-field="test-guests" type="number" min="1" max="4" step="1"></label>
            <label class="departure-quote__input">Rate per guest (USD)<input data-field="test-price" type="number" min="0.01" max="100000" step="0.01"></label>
          </div>
          <p data-field="test-result" class="departure-quote__quote-note" role="status"></p>
        </details>
      </div>
    </details>`;

  const field = name => panel.querySelector(`[data-field="${name}"]`);
  const disclosure = field("disclosure");
  const tourTotals = new Map();
  const paidTotals = new Map();
  const costs = new Map();
  const testCapacities = new Map();
  const depositLookups = new Map();
  let depositDetails = [];
  let groupEntries = [];
  let leadKey, previousKey, disclosureKey;
  let currentLead;
  let mode = "share";
  let selection = "";
  let renderedSplit = "";

  function renderTest() {
    const guests = field("test-guests").valueAsNumber;
    const rate = digitCents(field("test-price"));
    const code = field("test-tour").value;
    const output = field("test-result");
    if (!currentLead?.date || !field("test-guests").validity.valid || !Number.isSafeInteger(guests) || !rate) {
      output.textContent = "Enter the party’s size and per-guest rate to test pricing only.";
      return;
    }
    const parties = [{ productCode: code, guests, revenueCents: rate * guests }];
    output.textContent = [HALF_DAY, FULL_DAY].map(added => {
      const quote = quoteTour({ code: added, date: currentLead.date, guests: currentLead.guests, parties });
      const range = quote.state === "priced" ? `${usd(quote.minimum)}–${usd(quote.maximum)}` : quote.reason;
      return `${QUOTE_PRODUCTS[added].name}: ${range}`;
    }).join(" · ");
  }

  function renderQuotes() {
    const lead = currentLead;
    if (!lead?.date || field("plan").hidden) return;
    const date = mode === "alternate" ? nextQuoteDate(lead.date) : lead.date;
    const entries = groupEntries.filter(entry => entry.scope.date === date);
    const nextDayStandalone = mode === "alternate" && Boolean(date) && !entries.length && lead.guests >= 2;
    const options = mode === "split" || nextDayStandalone
      ? [JEWELS, HALF_DAY, FULL_DAY].map(code => ({ code, entry: null }))
      : entries.flatMap(entry => [HALF_DAY, FULL_DAY, JEWELS].filter(code => groupMatchesTour(entry, code)).map(code => ({ code, entry })));
    for (const option of options) {
      const { code, entry } = option;
      option.key = JSON.stringify([date, entry?.key ?? "split", code]);
      option.quote = quoteTour({ code, date, guests: lead.guests, parties: entry?.parties, tourTotals,
        agreedCost: costs.get(costKey(date, entry, code)) });
    }
    const chosen = options.find(option => option.key === selection) ?? options[0];
    selection = chosen?.key ?? "";
    const focus = document.activeElement?.dataset.quotePlan;
    const rows = options.map(({ code, entry, key, quote }) => {
      const product = QUOTE_PRODUCTS[code];
      const button = el("button", "departure-quote__plan-row");
      button.type = "button";
      button.dataset.quotePlan = key;
      button.setAttribute("aria-pressed", String(key === selection));
      const identity = el("span", "departure-quote__plan-name");
      identity.append(el("strong", "", `${product.name} · ${product.length}`),
        el("span", "", entry ? entry.parties.map(party => party.name).join(" + ")
          : nextDayStandalone ? "New departure · two-guest minimum met" : "Own guide and vehicle plan"));
      const range = quote.state === "priced"
        ? quote.minimum === quote.maximum ? usd(quote.minimum) : `${usd(quote.minimum)}–${usd(quote.maximum)}`
        : quote.state === "above" ? "Above price cap" : "Price to check";
      const price = el("strong", "departure-quote__plan-rate", range);
      const alert = logisticsAlert(lead, entry);
      const availability = alert || (entry ? capacityLabel(lead, entry) : "Confirm guide and vehicle");
      const note = el("span", "departure-quote__plan-note", alert && quote.state === "priced"
        ? `Conditional quote · ${availability}` : availability);
      if (alert) note.dataset.logisticsAlert = "";
      button.append(identity, price, note);
      if (quote.reason) button.append(el("span", "departure-quote__plan-note", quote.reason));
      button.addEventListener("click", () => {
        selection = key;
        renderQuotes();
        refreshCapacities();
        refreshDeposits();
      });
      return button;
    });
    if (nextDayStandalone) rows.unshift(el("p", "departure-quote__quote-note",
      "No compatible departure to join. Compare a new tour for this party."));
    if (!rows.length) rows.push(el("p", "departure-quote__quote-note", mode === "alternate"
      ? "No compatible departure to join. A new departure for one guest needs manual review."
      : "No same-day departure to share. Compare a separate departure or check the next day."));
    field("summary").replaceChildren(...rows);
    if (focus) rows.find(row => row.dataset.quotePlan === selection)?.focus({ preventScroll: true });

    for (const entry of groupEntries) entry.element.hidden = entry !== chosen?.entry;
    field("activity").hidden = !chosen;
    const showStandalone = chosen && !chosen.entry;
    field("split-detail").hidden = !showStandalone;
    for (const entry of groupEntries) {
      if (entry === chosen?.entry) entry.showTour(chosen.code);
    }
    if (showStandalone && renderedSplit !== chosen.key) {
      renderedSplit = chosen.key;
      const detail = el("article", "departure-quote__group");
      const key = costKey(date, null, chosen.code);
      const title = nextDayStandalone ? `New departure · ${tourDate.format(new Date(date))}` : "Separate departure";
      const basis = el("p", "departure-quote__quote-note");
      basis.dataset.field = "split-basis";
      basis.setAttribute("aria-live", "polite");
      detail.append(el("h4", "", `${title} · ${QUOTE_PRODUCTS[chosen.code].name}`),
        el("p", "departure-quote__quote-note", `${lead.guests} guests on their own guide and vehicle plan. Quote uses this departure’s costs and revenue.`),
        basis,
        amountField("All-in cost for this separate departure (USD)", costs.get(key), value => {
          costs.set(key, value);
          renderQuotes();
        }));
      field("split-detail").replaceChildren(detail);
    }
    if (showStandalone) {
      const { code, quote } = chosen;
      const agreedCost = costs.get(costKey(date, null, code));
      const floor = QUOTE_PRODUCTS[code].floor;
      const basis = field("split-basis");
      const lines = [];
      if (floor) lines.push(`Guest price floor · ${usd(floor)} per guest`);
      if (quote.basis) {
        const { grossCents, marginMinimum } = quote.basis;
        lines.push(`${agreedCost ? "Entered cost" : "Assumed cost"} · ${usd(grossCents)} for ${lead.guests} guests before reserve`);
        lines.push(`30% margin with 5% estimated fees requires ${usd(marginMinimum)} per guest. ${quote.minimum === floor && floor > marginMinimum
          ? `The ${usd(floor)} guest price floor applies.`
          : quote.minimum > marginMinimum ? `Rounded up to ${usd(quote.minimum)} in $5 increments.` : ""}`.trim());
      }
      basis.hidden = !lines.length;
      basis.replaceChildren(...lines.flatMap((line, index) => index ? [el("br"), line] : [line]));
    }
  }

  function costKey(date, entry, code) {
    return JSON.stringify([date, entry?.key ?? "split", code]);
  }

  function amountField(label, value, set) {
    const wrapper = el("label", "departure-quote__input", label);
    const input = el("input");
    Object.assign(input, { type: "number", min: "0.01", max: "100000", step: "0.01", inputMode: "decimal",
      value: value ? String(value / 100) : "" });
    input.addEventListener("input", () => set(digitCents(input)));
    input.addEventListener("keydown", event => { if (event.key === "Enter") event.preventDefault(); });
    wrapper.append(input);
    return wrapper;
  }

  function partyRow(party) {
    const row = el("div", "departure-quote__party");
    const heading = el("div", "departure-quote__party-heading");
    const stage = { booked: party.payment === "paid" ? "Paid" : "Booked", deposit_paid: "Deposit paid",
      quoted: party.quoteSent ? "Quote sent" : "Quote on file" }[party.stage];
    const badge = el("span", "departure-quote__badge", stage);
    badge.dataset.stage = party.stage;
    heading.append(el("strong", "", party.name), badge);
    const detail = el("p");
    const description = `${party.guests} ${party.guests === 1 ? "guest" : "guests"} · ${QUOTE_PRODUCTS[party.productCode].name}`;
    function updateDetails() {
      const total = tourTotals.get(party.id) || party.revenueCents;
      const payment = paidTotals.get(party.id) || party.paidCents || depositLookups.get(party.inquiryId)?.amount;
      let price = total ? `${usd(Math.round(total / party.guests))}/guest · ${usd(total)} tour total` : "Tour price unavailable";
      if (!total && party.quotes.length) {
        price = party.quotes.map(q => `${QUOTE_PRODUCTS[q.code].name} ${usd(q.cents)} ${q.basis === "total" || q.basis === "flat" ? "total" : "/guest"} quoted`).join(" · ");
      }
      const paid = payment ? ` · ${usd(payment)} paid${party.stage === "deposit_paid" ? " toward booking" : ""}`
        : party.stage === "deposit_paid" ? " · Deposit amount unavailable"
          : party.payment === "paid" && !total ? " · Tour payment amount unavailable" : "";
      detail.textContent = `${description} · ${price}${paid}`;
    }
    if (party.stage === "deposit_paid" && !party.paidCents) {
      depositDetails.push({ id: party.inquiryId, row, update: updateDetails });
    }
    updateDetails();
    row.append(heading, detail);
    if (activeParty(party) && (!party.revenueCents || party.stage === "deposit_paid" && !party.paidCents)) {
      const details = el("details", "departure-quote__scenario");
      details.append(el("summary", "", "Add missing amounts for this preview"));
      const inputs = el("div", "departure-quote__inputs");
      if (!party.revenueCents) inputs.append(amountField("Booked tour total (USD)", tourTotals.get(party.id), value => {
        tourTotals.set(party.id, value);
        updateDetails();
        renderQuotes();
      }));
      if (party.stage === "deposit_paid" && !party.paidCents) inputs.append(amountField("Deposit paid (USD)", paidTotals.get(party.id), value => {
        paidTotals.set(party.id, value);
        updateDetails();
      }));
      details.append(inputs);
      row.append(details);
    }
    return row;
  }

  function capacityControls(entry) {
    const controls = el("div", "departure-quote__capacity-controls");
    const counts = el("p", "departure-quote__counts");
    const mix = el("p", "departure-quote__quote-note");
    const status = el("p", "departure-quote__capacity");
    status.setAttribute("role", "status");
    const reasons = el("p", "departure-quote__capacity-error");
    const capacity = el("label", "departure-quote__input", "Actual guest capacity");
    const input = el("input");
    Object.assign(input, { type: "number", min: "1", max: "999", step: "1", inputMode: "numeric", required: true });
    capacity.append(input);
    const confirm = el("button", "", "Confirm capacity");
    const clear = el("button", "", "Clear confirmation");
    confirm.type = clear.type = "button";
    let draftRevision = null;
    input.addEventListener("input", () => { draftRevision ??= entry.saved?.revision ?? null; });
    entry.refresh = async change => {
      if (entry.busy) return;
      entry.busy = true;
      update();
      try {
        entry.saved = await requestCapacity(entry.scope, change);
        entry.error = entry.saved.error || "";
        if (change) draftRevision = null;
      } catch {
        entry.saved = null;
        entry.error = "Shared capacity is temporarily unavailable.";
      } finally {
        entry.busy = false;
        if (groupEntries.includes(entry)) {
          update();
          renderQuotes();
        }
      }
    };
    function update() {
      const seats = projectDepartureSeats(currentLead, entry, capacityForPreview(entry));
      counts.textContent = `${seats.confirmed} booked · ${seats.depositPaid} held by deposit · ${seats.ifJoined} if lead joins`;
      status.textContent = capacityLabel(currentLead, entry);
      status.dataset.state = entry.testCapacity == null && entry.saved?.capacity != null && !seats.exceedsLimit ? "confirmed" : "review";
      if (draftRevision === null) input.value = entry.saved?.capacity ?? "";
      confirm.disabled = clear.disabled = entry.busy || !entry.saved;
      clear.hidden = entry.saved?.capacity == null;
      reasons.textContent = entry.error || "";
      reasons.hidden = !entry.error;
    }
    confirm.addEventListener("click", () => {
      if (entry.saved && input.reportValidity()) void entry.refresh({ capacity: input.valueAsNumber,
        revision: draftRevision ?? entry.saved.revision });
    });
    clear.addEventListener("click", () => {
      if (entry.saved) void entry.refresh({ capacity: null, revision: entry.saved.revision });
    });
    input.addEventListener("keydown", event => {
      if (event.key === "Enter") { event.preventDefault(); confirm.click(); }
    });
    const settings = el("details", "departure-quote__scenario");
    settings.append(el("summary", "", "Manage capacity"));
    const buttons = el("div", "departure-quote__capacity-buttons");
    buttons.append(capacity, confirm, clear);
    settings.append(buttons, reasons);
    controls.append(counts, mix, status);
    const inputs = el("div", "departure-quote__inputs");
    const testLabel = el("label", "departure-quote__input", "Test capacity");
    const testInput = el("input");
    Object.assign(testInput, { type: "number", min: "1", max: "999", step: "1", inputMode: "numeric",
      value: entry.testCapacity ?? "" });
    testInput.addEventListener("input", () => {
      entry.testCapacity = testInput.validity.valid && Number.isSafeInteger(testInput.valueAsNumber) ? testInput.valueAsNumber : null;
      testCapacities.set(JSON.stringify(entry.scope), entry.testCapacity);
      update();
      renderQuotes();
    });
    testInput.addEventListener("keydown", event => { if (event.key === "Enter") event.preventDefault(); });
    testLabel.append(testInput);
    const costFields = new Map();
    for (const code of Object.keys(QUOTE_PRODUCTS).filter(code => groupMatchesTour(entry, code))) {
      const key = costKey(entry.scope.date, entry, code);
      const label = amountField("All-in cost before reserve (USD)", costs.get(key), value => {
        costs.set(key, value);
        renderQuotes();
      });
      costFields.set(code, label);
      inputs.append(label);
    }
    entry.showTour = code => {
      for (const [productCode, label] of costFields) label.hidden = productCode !== code;
      if (code === JEWELS) {
        mix.textContent = "Confirm guide, route and pickup.";
        return;
      }
      const guests = currentLead.guests;
      const full = quoteGuestCount(code, guests, entry.parties, FULL_DAY);
      const half = quoteGuestCount(code, guests, entry.parties, HALF_DAY);
      mix.textContent = `${half + full} morning · ${full} continuing full day. Confirm shared timing and pickup.`;
    };
    controls.append(inputs, el("p", "departure-quote__quote-note", "Use the cost of the full plan, including any extra vehicle or guide. Preview only."));
    buttons.append(testLabel);
    controls.append(settings);
    update();
    return controls;
  }

  function refreshCapacities() {
    if (document.hidden || !disclosure.open || !panel.getClientRects().length) return;
    for (const entry of groupEntries) if (!entry.element.hidden) void entry.refresh();
  }

  function refreshDeposits() {
    if (document.hidden || !disclosure.open || !panel.getClientRects().length) return;
    for (const { id, row } of depositDetails) {
      if (!id || !row.getClientRects().length || depositLookups.has(id)) continue;
      const entry = {};
      depositLookups.set(id, entry);
      void readStripeDeposit(id).then(amount => {
        entry.amount = amount;
        for (const detail of depositDetails) if (detail.id === id) detail.update();
      }).catch(() => {
        if (depositLookups.get(id) === entry) entry.amount = 0;
      });
    }
  }

  function refresh() {
    const lead = readLead();
    const date = new Date(lead.date);
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(lead.date) && !Number.isNaN(date.valueOf())
      && Number.isSafeInteger(lead.guests) && lead.guests > 0;
    const autoOpen = valid && !lead.booked && lead.hasSameDateActivity;
    const disclosureState = JSON.stringify([lead.id, lead.date, lead.booked, autoOpen]);
    if (disclosureState !== disclosureKey) {
      disclosureKey = disclosureState;
      disclosure.open = autoOpen;
    }
    const identity = JSON.stringify([lead.id, lead.date, lead.guests, lead.departureId]);
    const changedLead = identity !== leadKey;
    if (changedLead) {
      leadKey = identity;
      tourTotals.clear();
      paidTotals.clear();
      costs.clear();
      testCapacities.clear();
      selection = renderedSplit = "";
      field("test-guests").value = field("test-price").value = "";
    }
    const key = JSON.stringify([identity, lead.parties, valid]);
    if (key === previousKey) return;
    previousKey = key;
    currentLead = lead;
    const context = field("context");
    field("plan").hidden = field("modes").hidden = !valid;
    field("alternate-date").hidden = true;
    field("test").hidden = !valid;
    groupEntries = [];
    depositDetails = [];
    if (!valid) {
      context.textContent = "Choose a tour date and enter the number of guests.";
      return;
    }
    const ratePeriod = lead.date < CUTOVER ? "Pre–Jan 1 rates" : "Jan 1 candidate rates";
    context.textContent = `${tourDate.format(date)} · ${lead.guests} new ${lead.guests === 1 ? "guest" : "guests"} · ${ratePeriod} · USD per guest · 30% target margin · 5% estimated fees · $5 reserve separate`;
    const nextDay = nextQuoteDate(lead.date);
    field("alternate-date").textContent = nextDay ? `Next day · ${tourDate.format(new Date(nextDay))}` : "";
    groupEntries = [lead.date, nextDay].filter(Boolean).flatMap(day => departurePlans(lead, day));
    if (changedLead) mode = groupEntries.some(entry => entry.scope.date === lead.date) ? "share" : "split";
    const existing = groupEntries.map(entry => {
      entry.testCapacity = testCapacities.get(JSON.stringify(entry.scope)) ?? null;
      const group = el("article", "departure-quote__group");
      group.hidden = true;
      group.append(el("h4", "", entry.members ? "Shared morning · Roster to confirm" : "Departure details"),
        capacityControls(entry), ...entry.parties.map(partyRow));
      entry.element = group;
      return group;
    });
    field("roster").replaceChildren(...existing);
    renderMode();
    renderTest();
  }

  function renderMode() {
    for (const button of field("modes").querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    }
    field("alternate-date").hidden = mode !== "alternate";
    renderQuotes();
    refreshCapacities();
    refreshDeposits();
  }

  field("modes").addEventListener("click", event => {
    const button = event.target.closest("button[data-mode]");
    if (!button || button.dataset.mode === mode) return;
    mode = button.dataset.mode;
    selection = "";
    renderMode();
  });
  for (const id of ["dateInput", "guestCountInput", "recordStatusInput"]) {
    document.getElementById(id)?.addEventListener("change", refresh);
  }
  document.addEventListener("mbw:quote-preview-refresh", refresh);
  field("test").addEventListener("input", renderTest);
  disclosure.addEventListener("toggle", () => {
    refreshCapacities();
    refreshDeposits();
  });
  window.addEventListener("focus", refreshCapacities);
  setInterval(refreshCapacities, 15000);
  refresh();
}
