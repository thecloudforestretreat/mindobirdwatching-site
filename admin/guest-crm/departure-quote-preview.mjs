import { calculateChichoPayout, calculateQuoteFromGuideCost, DEPARTURE_GUEST_LIMIT, HALF_DAY, FULL_DAY } from "../assets/js/departure-rates.mjs";

const JEWELS = "MBW004";
const CUTOVER = "2027-01-01";
export const QUOTE_PRODUCTS = Object.freeze({
  [JEWELS]: { name: "Jewels of the Morning Forest", length: "Half day", floor: 6000, cap: 6000, legacyCost: 3500 },
  [HALF_DAY]: { name: "Cock-of-the-Rock", length: "Half day", floor: 8500, cap: 10000, legacyCost: 6000 },
  [FULL_DAY]: { name: "Quest", length: "Full day", floor: 0, cap: 12500, legacyCost: 8000 },
});

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const usd = cents => money.format(cents / 100);
const tourDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const capacityUrl = "/api/admin/departure-capacity";
const activeParty = party => party.stage === "booked" || party.stage === "deposit_paid";
const digitCents = input => input.value !== "" && input.validity.valid && Number.isFinite(input.valueAsNumber)
  ? Math.round(input.valueAsNumber * 100) : null;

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

export function quoteTour({ code, date, guests, parties = [], tourTotals = new Map(), agreedCost = 0, capacity = null }) {
  const product = QUOTE_PRODUCTS[code];
  const count = productCode => quoteGuestCount(code, guests, parties, productCode);
  const groupSize = guests + parties.reduce((sum, p) => sum + p.guests, 0);
  const totals = parties.map(p => tourTotals.get(p.id) || p.revenueCents);
  const oneFullDayMixed = parties.length && count(FULL_DAY) === 1 && count(HALF_DAY) > 0;
  const review = reason => ({ state: "review", minimum: null, maximum: product.cap, reason });
  if (groupSize > DEPARTURE_GUEST_LIMIT) {
    const reason = !agreedCost ? `Enter the all-in guide cost for ${groupSize} guests.`
      : capacity == null ? `Confirm capacity for ${groupSize} guests or enter a test capacity.`
      : capacity < groupSize ? `Capacity ${capacity} is below the ${groupSize} seats needed.`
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
  const minimum = Math.max(product.floor, Math.ceil(result.minimumCents / 500) * 500);
  if (minimum > product.cap) return { state: "above", minimum, maximum: product.cap, reason: "30% minimum exceeds the cap." };
  if (groupSize > guests && groupSize - guests < 2) {
    return { state: "review", minimum, maximum: product.cap, reason: "Shared price pending a second booked or deposit-held guest." };
  }
  return { state: "priced", minimum, maximum: product.cap, reason: "" };
}

const el = (tag, className, value) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
};

function priceBounds({ minimum, maximum }) {
  const bounds = el("dl", "departure-quote__bounds");
  for (const [label, amount] of [["Min", minimum], ["Max", maximum]]) {
    const column = el("div");
    column.append(el("dt", "", label), el("dd", "", amount == null ? "—" : usd(amount)));
    bounds.append(column);
  }
  return bounds;
}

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

export function mountDepartureQuotePreview(panel, readLead) {
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = new URL("./departure-quote-preview.css?v=20261221-ranges", import.meta.url).href;
  document.head.append(css);
  panel.classList.add("departure-quote");
  panel.innerHTML = `
    <details data-field="disclosure" class="departure-quote__disclosure">
      <summary>Group quote preview</summary>
      <div class="departure-quote__body">
        <p class="departure-quote__context" data-field="context"></p>
        <div class="departure-quote__summary" data-field="summary"></div>
        <section class="departure-quote__activity" data-field="activity" aria-label="Parties on this date">
          <h4>Parties on this date</h4>
          <div class="departure-quote__roster" data-field="roster"></div>
        </section>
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
    const cards = Object.entries(QUOTE_PRODUCTS).map(([code, product]) => {
      const card = el("article", "departure-quote__tour");
      card.dataset.tour = code;
      const heading = el("div", "departure-quote__tour-heading");
      heading.append(el("span", "", `${code} · ${product.length}`), el("h4", "", product.name));
      card.append(heading);
      const options = groupEntries.filter(entry => groupMatchesTour(entry, code));
      for (const entry of options.length ? options : [null]) {
        const scenario = el("section", "departure-quote__price");
        const agreedCost = entry ? costs.get(`${entry.key}:${code}`) : 0;
        const quote = quoteTour({ code, date: lead.date, guests: lead.guests, parties: entry?.parties,
          tourTotals, agreedCost, capacity: entry ? capacityForPreview(entry) : null });
        scenario.dataset.state = quote.state;
        const names = entry?.parties.map(p => p.name).join(" + ");
        scenario.append(el("h5", "", entry?.members ? `Shared morning · ${names}`
          : names ? `Join ${names}` : "Separate departure"), priceBounds(quote));
        if (quote.reason) scenario.append(el("p", "departure-quote__quote-note", quote.reason));
        if (entry) {
          const capacity = el("p", "departure-quote__capacity", capacityLabel(lead, entry));
          if (entry.testCapacity == null && entry.saved?.capacity != null
              && !projectDepartureSeats(lead, entry, entry.saved.capacity).exceedsLimit) capacity.dataset.state = "confirmed";
          scenario.append(capacity);
          if (agreedCost && quote.state === "priced") {
            const count = productCode => quoteGuestCount(code, lead.guests, entry.parties, productCode);
            const mix = code === JEWELS ? ""
              : `${count(HALF_DAY)} half-day · ${count(FULL_DAY)} full-day · `;
            scenario.append(el("p", "departure-quote__quote-note", `${mix}${usd(agreedCost)} guide cost before reserve`));
          }
          if (entry.members) {
            scenario.append(el("p", "departure-quote__quote-note", "Confirm who is on the shared morning before quoting."));
          } else if (entry.scope.kind === "inquiry" || !lead.departureId) {
            scenario.append(el("p", "departure-quote__quote-note", "Confirm shared timing and pickup."));
          } else if (entry.scope.id !== lead.departureId) {
            scenario.append(el("p", "departure-quote__quote-note", "Different departure. Confirm reassignment."));
          }
        } else {
          scenario.append(el("p", "departure-quote__capacity", "Confirm guide and capacity."));
        }
        card.append(scenario);
      }
      return card;
    });
    field("summary").replaceChildren(...cards);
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
      depositDetails.push({ id: party.inquiryId, update: updateDetails });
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
    controls.append(counts, status, settings);
    const review = el("details", "departure-quote__scenario");
    review.append(el("summary", "", "Test all-in guide cost and capacity"));
    const inputs = el("div", "departure-quote__inputs");
    const testLabel = el("label", "departure-quote__input", "Capacity for this preview");
    const testInput = el("input");
    Object.assign(testInput, { type: "number", min: "1", max: "999", step: "1", inputMode: "numeric",
      value: entry.testCapacity ?? "" });
    testInput.addEventListener("input", () => {
      entry.testCapacity = testInput.validity.valid && Number.isSafeInteger(testInput.valueAsNumber) ? testInput.valueAsNumber : null;
      testCapacities.set(entry.key, entry.testCapacity);
      update();
      renderQuotes();
    });
    testInput.addEventListener("keydown", event => { if (event.key === "Enter") event.preventDefault(); });
    testLabel.append(testInput);
    inputs.append(testLabel);
    for (const code of Object.keys(QUOTE_PRODUCTS).filter(code => groupMatchesTour(entry, code))) {
      const key = `${entry.key}:${code}`;
      inputs.append(amountField(`${code} all-in guide cost before reserve (USD)`, costs.get(key), value => {
        costs.set(key, value);
        renderQuotes();
      }));
    }
    review.append(inputs, el("p", "departure-quote__quote-note", "Enter the whole departure cost for each option. These inputs apply only to this preview."));
    controls.append(review);
    update();
    return controls;
  }

  function refreshCapacities() {
    if (document.hidden || !disclosure.open || !panel.getClientRects().length) return;
    for (const entry of groupEntries) void entry.refresh();
  }

  function refreshDeposits() {
    if (document.hidden || !disclosure.open || !panel.getClientRects().length) return;
    for (const { id } of depositDetails) {
      if (!id || depositLookups.has(id)) continue;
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
    if (identity !== leadKey) {
      leadKey = identity;
      tourTotals.clear();
      paidTotals.clear();
      costs.clear();
      testCapacities.clear();
      field("test-guests").value = field("test-price").value = "";
    }
    const key = JSON.stringify([identity, lead.parties, valid]);
    if (key === previousKey) return;
    previousKey = key;
    currentLead = lead;
    const context = field("context");
    field("summary").hidden = !valid;
    field("test").hidden = !valid;
    field("activity").hidden = !valid || !lead.parties.length;
    groupEntries = [];
    depositDetails = [];
    if (!valid) {
      context.textContent = "Choose a tour date and enter the number of guests.";
      return;
    }
    const ratePeriod = lead.date < CUTOVER ? "Pre–Jan 1 rates" : "Jan 1 candidate rates";
    context.textContent = `${tourDate.format(date)} · ${lead.guests} new ${lead.guests === 1 ? "guest" : "guests"} · ${ratePeriod} · USD per guest · 30% margin · 5% estimated fees · $5 reserve separate`;
    groupEntries = groupQuoteParties(lead);
    groupEntries.sort((a, b) => Number(b.parties.some(p => p.stage === "booked")) - Number(a.parties.some(p => p.stage === "booked")));
    const sharedMorning = !lead.departureId && sharedMorningCandidate(groupEntries);
    if (sharedMorning) groupEntries = [sharedMorning, ...groupEntries.filter(entry => !sharedMorning.members.includes(entry))];
    const existing = groupEntries.map(entry => {
      entry.testCapacity = testCapacities.get(entry.key) ?? null;
      const group = el("article", "departure-quote__group");
      if (entry.members) group.append(el("h4", "", "Shared morning · Roster to confirm"));
      group.append(...entry.parties.map(partyRow), capacityControls(entry));
      return group;
    });
    const quotes = lead.parties.filter(p => p.stage === "quoted").map(p => {
      const row = el("article", "departure-quote__group");
      row.append(partyRow(p));
      return row;
    });
    field("roster").replaceChildren(...existing, ...quotes);
    renderQuotes();
    renderTest();
    refreshCapacities();
    refreshDeposits();
  }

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
