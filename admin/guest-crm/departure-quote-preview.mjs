import { calculateDepartureQuote, calculateQuoteFromGuideCost, DEPARTURE_GUEST_LIMIT, HALF_DAY, FULL_DAY } from "../assets/js/departure-rates.mjs";

const supported = new Set([HALF_DAY, FULL_DAY]);
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const dollars = cents => money.format(cents / 100);
const wholeDollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const roundedDollars = cents => wholeDollars.format(cents / 100);
const tourName = code => code === HALF_DAY ? "Cock-of-the-Rock" : "Quest";
const halfDayPrice = { minimumCents: 8500, maximumCents: 10000 };
const stageRank = { booked: 0, deposit_paid: 1, quoted: 2 };
const tourDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const capacityUrl = "/api/admin/departure-capacity";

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

export function joinOpportunities(lead, parties) {
  return parties.filter(party => ["booked", "deposit_paid"].includes(party.stage)
    && party.date === lead.date && supported.has(party.productCode)
    && lead.guests + party.guests <= DEPARTURE_GUEST_LIMIT
    && !(lead.departureId && party.departureId && lead.departureId !== party.departureId));
}

export function projectDepartureSeats(lead, party, parties, capacity = DEPARTURE_GUEST_LIMIT) {
  // Same-day inquiries without a shared departure ID must not be added together.
  const roster = new Map([[party.id, party]]);
  if (party.departureId) {
    for (const candidate of parties) {
      if (candidate.date === party.date && candidate.departureId === party.departureId) roster.set(candidate.id, candidate);
    }
  }
  let confirmed = 0;
  let depositPaid = 0;
  for (const guestParty of roster.values()) {
    if (guestParty.id === lead.id) continue;
    if (guestParty.stage === "booked") confirmed += guestParty.guests;
    if (guestParty.stage === "deposit_paid") depositPaid += guestParty.guests;
  }
  const ifJoined = confirmed + depositPaid + lead.guests;
  return { confirmed, depositPaid, ifJoined, spotsLeft: Math.max(0, capacity - ifJoined),
    exceedsLimit: ifJoined > capacity };
}

export function mountDepartureQuotePreview(panel, readLead) {
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = new URL("./departure-quote-preview.css", import.meta.url).href;
  document.head.append(css);
  panel.classList.add("departure-quote");
  panel.innerHTML = `
    <details data-field="disclosure" class="departure-quote__disclosure">
    <summary>Group quote preview</summary>
    <div class="departure-quote__body">
    <p class="departure-quote__context" data-field="context"></p>
    <div class="departure-quote__summary" data-field="summary">
    <section class="departure-quote__opportunity" data-field="opportunity" hidden aria-label="Join opportunity">
      <h4>Potential shared departure</h4>
      <div data-field="opportunity-parties"></div>
      <p data-field="opportunity-next">Confirm the shared start time and pickup with the guide.</p>
    </section>
    <div class="departure-quote__range" data-field="range" data-state="review">
      <div class="departure-quote__range-header"><strong data-field="status-title"></strong><span>Per guest · USD</span></div>
      <div class="departure-quote__track" data-field="track" hidden aria-hidden="true"></div>
      <div class="departure-quote__bounds" data-field="bounds" hidden>
        <div><span data-field="minimum-label">Minimum</span><strong data-field="minimum"></strong></div>
        <div><span>Maximum</span><strong data-field="maximum-display"></strong></div>
      </div>
      <p data-field="result" role="status"></p>
    </div>
    </div>
    <section class="departure-quote__activity" data-field="parties" hidden aria-label="Other same-date activity">
      <h4>Other same-date activity</h4>
      <div data-field="choices"></div>
    </section>
    <div class="departure-quote__settings">
      <label data-field="maximum-label" for="departureQuoteMaximum">Maximum per guest (USD)</label>
      <input id="departureQuoteMaximum" data-field="maximum" type="number" min="0.01" step="0.01">
      <span>30% target margin · 5% estimated fees · $5 reserve separate</span>
    </div>
    <details class="departure-quote__scenario" data-field="agreed" hidden>
      <summary>Check the 30% margin</summary>
      <label class="field">Shared party<select data-field="agreed-party"></select></label>
      <div class="two">
        <label class="field">Agreed cost for the whole group (USD)
          <input data-field="agreed-cost" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal"></label>
        <label class="field">Existing party’s tour total for this scenario (USD)
          <input data-field="agreed-revenue" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal"></label>
      </div>
      <p>Use the cost before the advertising reserve and the existing party’s full tour price, including any deposit. Keep the solo price until at least two guests are confirmed.</p>
    </details>
    <details class="departure-quote__scenario"><summary>Test with a hypothetical party</summary>
      <p>Changing these fields only changes the preview.</p><div class="three">
        <label class="field">Tour<select data-field="test-product"><option value="MBW005">Cock-of-the-Rock</option><option value="MBW006">Quest</option></select></label>
        <label class="field">Guests<input data-field="test-guests" type="number" min="1" max="4" step="1"></label>
        <label class="field">Quoted rate per guest (USD)<input data-field="test-rate" type="number" min="0.01" step="0.01"></label>
      </div>
    </details>
    </div>
    </details>`;

  const field = name => panel.querySelector(`[data-field="${name}"]`);
  const disclosure = field("disclosure");
  const maximum = field("maximum");
  const choices = field("choices");
  const testProduct = field("test-product");
  const testGuests = field("test-guests");
  const testRate = field("test-rate");
  const agreedParty = field("agreed-party");
  const agreedCost = field("agreed-cost");
  const agreedRevenue = field("agreed-revenue");
  const output = field("result");
  let previousLead, previousParties, previousAgreedParty, previousDisclosure;
  let refreshCapacities = () => {};

  function show(state, title, message, amount, format = dollars) {
    field("range").dataset.state = state;
    field("status-title").textContent = title;
    field("track").hidden = state !== "priced" && state !== "provisional";
    field("bounds").hidden = !amount;
    field("minimum-label").textContent = state === "below_target" ? "Required minimum" : "Minimum";
    field("minimum").textContent = amount ? format(amount.minimumCents) : "";
    field("maximum-display").textContent = amount ? format(amount.ceilingCents) : "";
    output.textContent = message;
  }

  function showQuote(result, lead, note) {
    const halfDay = lead.productCode === HALF_DAY;
    const amount = halfDay ? { ...result, minimumCents: Math.max(halfDayPrice.minimumCents, Math.ceil(result.minimumCents / 100) * 100) } : result;
    if (result.status === "below_target" && halfDay) {
      show("below_target", "30% minimum exceeds $100", note, amount, roundedDollars);
      return;
    }
    show(result.status, result.status === "priced" ? "Guest add-on range" : "Maximum below required minimum", note, amount, halfDay ? roundedDollars : dollars);
  }

  function makePartyRow(party, lead, selected, changedLead) {
    const row = document.createElement("div");
    row.className = "departure-quote__party";
    const heading = document.createElement("div");
    heading.className = "departure-quote__party-heading";
    const name = document.createElement("strong");
    name.textContent = party.name;
    const status = document.createElement("span");
    status.className = "departure-quote__badge";
    status.dataset.stage = party.stage;
    status.textContent = { booked: "Booked", deposit_paid: "Deposit paid", quoted: party.quoteSent ? "Quote sent" : "Quote on file" }[party.stage];
    heading.append(name, status);
    const rates = document.createElement("p");
    const detail = `${party.guests} ${party.guests === 1 ? "guest" : "guests"} · ${tourName(party.productCode)}`;
    if (party.revenueCents) {
      rates.textContent = `${detail} · ${dollars(Math.round(party.revenueCents / party.guests))} per guest booked`;
    } else if (party.quotes.length) {
      const match = party.quotes.find(quote => quote.code === party.productCode);
      rates.textContent = party.stage !== "quoted" && match
        ? `${detail} · ${dollars(match.cents)} ${match.perGuest ? "per guest" : "total"} quoted`
        : `${detail} · ${party.quotes.map(q => `${tourName(q.code)} ${dollars(q.cents)} ${q.perGuest ? "per guest" : "total"}`).join(" · ")}`
          + (party.quoteSent ? "" : " · Sending not confirmed");
    } else {
      rates.textContent = `${detail} · Tour price unavailable`;
    }
    row.append(heading, rates);
    if (party.stage !== "quoted" && party.revenueCents) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = party.id;
      input.dataset.partyChoice = "";
      input.checked = selected.has(party.id) || (changedLead && Boolean(lead.departureId && lead.departureId === party.departureId));
      label.append(input, "Include if sharing is confirmed");
      row.append(label);
    }
    return row;
  }

  function showOpportunities(lead, opportunities, parties, selected, changedLead) {
    const capacityCards = new Map();
    function displayCapacity(entry, resetInput = false) {
      for (const updateCard of entry.cards) updateCard(entry, resetInput);
    }
    async function refreshCapacity(entry, change) {
      if (entry.busy) return;
      entry.busy = true;
      displayCapacity(entry);
      try {
        entry.saved = await requestCapacity(entry.scope, change);
        entry.error = entry.saved.error || "";
      } catch {
        entry.saved = null;
        entry.error = "Shared capacity unavailable. Refresh to retry before confirming.";
      } finally {
        entry.busy = false;
        displayCapacity(entry, Boolean(change && entry.saved));
      }
    }
    refreshCapacities = () => {
      if (document.hidden || !disclosure.open || !panel.getClientRects().length) return;
      for (const entry of capacityCards.values()) void refreshCapacity(entry);
    };
    field("opportunity").hidden = opportunities.length === 0;
    field("summary").classList.toggle("departure-quote__summary--paired", opportunities.length > 0);
    field("opportunity-parties").replaceChildren(...opportunities.map(party => {
      const row = makePartyRow(party, lead, selected, changedLead);
      const scope = { date: party.date, kind: party.departureId ? "departure" : "inquiry", id: party.departureId || party.id };
      const key = JSON.stringify(scope);
      if (!capacityCards.has(key)) capacityCards.set(key, { scope, cards: [], saved: null, busy: false, error: "" });
      const entry = capacityCards.get(key);
      const seats = projectDepartureSeats(lead, party, parties);
      const counts = document.createElement("dl");
      counts.className = "departure-quote__seats";
      for (const [label, value] of [["Confirmed", seats.confirmed], ["Held by deposit", seats.depositPaid],
        ["If lead joins", seats.ifJoined]]) {
        const metric = document.createElement("div");
        const term = document.createElement("dt");
        term.textContent = label;
        const count = document.createElement("dd");
        count.textContent = value;
        metric.append(term, count);
        counts.append(metric);
      }
      const available = document.createElement("div");
      available.innerHTML = "<dt></dt><dd></dd>";
      counts.append(available);

      const controls = document.createElement("div");
      controls.className = "departure-quote__capacity-controls";
      controls.innerHTML = `
        <label>Actual guest capacity<input type="number" min="1" max="999" step="1" inputmode="numeric" required></label>
        <button type="button">Confirm capacity</button>
        <button type="button" hidden>Clear confirmation</button>
        <small>Shared with admins for this departure.</small>
        <small class="departure-quote__capacity-error" role="status" hidden></small>`;
      const input = controls.querySelector("input");
      const [confirm, clear] = controls.querySelectorAll("button");
      const status = document.createElement("p");
      status.className = "departure-quote__capacity";
      status.setAttribute("role", "status");
      const error = controls.querySelector(".departure-quote__capacity-error");
      let draftRevision = null;
      input.addEventListener("input", () => { draftRevision ??= entry.saved?.revision ?? null; });
      function update({ saved, busy, error: message }, resetInput) {
        const value = saved?.capacity ?? null;
        const isConfirmed = value !== null;
        const projection = projectDepartureSeats(lead, party, parties, value ?? DEPARTURE_GUEST_LIMIT);
        available.querySelector("dt").textContent = isConfirmed ? "Spots left" : "Est. spots left";
        available.querySelector("dd").textContent = projection.spotsLeft;
        status.dataset.state = isConfirmed && !projection.exceedsLimit ? "confirmed" : "review";
        if (!isConfirmed) {
          status.textContent = !saved && !message ? "Loading shared capacity…" : projection.exceedsLimit
            ? `Capacity needs confirmation · exceeds the ${DEPARTURE_GUEST_LIMIT}-guest planning limit`
            : `Capacity needs confirmation · ${DEPARTURE_GUEST_LIMIT}-guest planning limit`;
        } else {
          status.textContent = projection.exceedsLimit
            ? `Adding this lead exceeds the confirmed capacity of ${value}.`
            : `Capacity confirmed · ${value} guest spots`;
        }
        if (resetInput) draftRevision = null;
        if (draftRevision === null) input.value = value ?? "";
        confirm.disabled = clear.disabled = busy || !saved;
        clear.hidden = !isConfirmed;
        error.textContent = message;
        error.hidden = !message;
      }
      entry.cards.push(update);
      confirm.addEventListener("click", () => {
        if (!entry.saved || !input.reportValidity() || !Number.isSafeInteger(input.valueAsNumber)) return;
        void refreshCapacity(entry, { capacity: input.valueAsNumber, revision: draftRevision ?? entry.saved.revision });
      });
      clear.addEventListener("click", () => {
        if (entry.saved) void refreshCapacity(entry, { capacity: null, revision: entry.saved.revision });
      });
      input.addEventListener("keydown", event => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        confirm.click();
      });
      update(entry);
      row.append(counts, status, controls);
      return row;
    }));
    const hasUnverifiedMatch = opportunities.some(party => !lead.departureId || party.departureId !== lead.departureId);
    field("opportunity-next").hidden = !hasUnverifiedMatch;
    refreshCapacities();
  }

  function refresh() {
    const lead = readLead();
    const valid = supported.has(lead.productCode) && /^\d{4}-\d{2}-\d{2}$/.test(lead.date)
      && Number.isInteger(lead.guests) && lead.guests >= 1 && lead.guests <= DEPARTURE_GUEST_LIMIT;
    const autoOpen = valid && !lead.booked && Boolean(lead.hasSameDateActivity || lead.parties.length);
    const disclosureKey = JSON.stringify([lead.id, lead.date, Boolean(lead.booked), autoOpen]);
    if (disclosureKey !== previousDisclosure) {
      previousDisclosure = disclosureKey;
      disclosure.open = autoOpen;
    }
    const leadKey = JSON.stringify([lead.id, lead.date, lead.productCode, lead.guests, lead.departureId]);
    const changedLead = leadKey !== previousLead;
    const halfDay = lead.productCode === HALF_DAY;
    maximum.hidden = halfDay;
    field("maximum-label").hidden = halfDay;
    if (changedLead) {
      previousLead = leadKey;
      maximum.value = halfDay ? String(halfDayPrice.maximumCents / 100) : lead.defaultMaximum || "";
      testGuests.value = "";
      testRate.value = "";
      field("agreed").open = false;
    }

    const parties = valid ? [...lead.parties].sort((a, b) => (stageRank[a.stage] ?? 3) - (stageRank[b.stage] ?? 3)) : [];
    const opportunities = valid ? joinOpportunities(lead, parties) : [];
    const mixedParties = lead.productCode === HALF_DAY ? opportunities.filter(party => party.productCode === FULL_DAY && party.guests === 1) : [];
    const partiesKey = JSON.stringify(parties);
    if (changedLead || partiesKey !== previousParties) {
      const selected = changedLead ? new Set() : new Set([...panel.querySelectorAll("[data-party-choice]:checked")].map(input => input.value));
      previousParties = partiesKey;
      const otherParties = parties.filter(party => !opportunities.includes(party));
      field("parties").hidden = otherParties.length === 0;
      choices.replaceChildren(...otherParties.map(party => makePartyRow(party, lead, selected, changedLead)));
      showOpportunities(lead, opportunities, parties, selected, changedLead);
      const oldParty = changedLead ? "" : agreedParty.value;
      field("agreed").hidden = mixedParties.length === 0;
      agreedParty.replaceChildren(new Option("Select the confirmed shared party", ""),
        ...mixedParties.map(party => new Option(party.name, party.id)));
      agreedParty.value = mixedParties.some(party => party.id === oldParty) ? oldParty
        : mixedParties.length === 1 ? mixedParties[0].id : "";
    }
    const agreementKey = JSON.stringify([leadKey, agreedParty.value]);
    if (agreementKey !== previousAgreedParty) {
      previousAgreedParty = agreementKey;
      agreedCost.value = "";
      const party = mixedParties.find(candidate => candidate.id === agreedParty.value);
      agreedRevenue.value = party?.revenueCents ? (party.revenueCents / 100).toFixed(2) : "";
    }

    field("context").textContent = valid ? `${tourDate.format(new Date(lead.date))} · ${tourName(lead.productCode)} · ${lead.guests} ${lead.guests === 1 ? "guest" : "guests"}` +
      (lead.date < "2027-01-01" ? " · Before Jan 1 cutover" : "") : "";
    if (!valid) {
      show("review", "No range yet", "Choose Cock-of-the-Rock or Quest, a tour date, and 1–4 guests on the lead.");
      return;
    }
    if (!halfDay && (!maximum.checkValidity() || Number(maximum.value) <= 0)) {
      show("review", "Maximum needed", "Enter a positive maximum per guest.");
      return;
    }
    const ceilingCents = halfDay ? halfDayPrice.maximumCents : Math.round(Number(maximum.value) * 100);

    if (mixedParties.length && (agreedCost.value || agreedRevenue.value)) {
      const party = mixedParties.find(candidate => candidate.id === agreedParty.value);
      if (!party || !agreedCost.checkValidity() || !agreedRevenue.checkValidity()
          || Number(agreedCost.value) <= 0 || Number(agreedRevenue.value) <= 0) {
        show("review", "Agreed price inputs needed", "Select the shared party and enter both the agreed guide cost and the existing tour total for this scenario.");
        return;
      }
      const result = calculateQuoteFromGuideCost({ grossCents: Math.round(Number(agreedCost.value) * 100),
        guests: lead.guests, ceilingCents,
        confirmedRevenueCents: Math.round(Number(agreedRevenue.value) * 100) });
      showQuote(result, lead, `Uses the agreed guide cost and ${dollars(Math.round(Number(agreedRevenue.value) * 100))} for ${party.name}’s tour. Shared pricing is conditional until at least two guests are confirmed.`);
      return;
    }

    const checked = new Set([...panel.querySelectorAll("[data-party-choice]:checked")].map(input => input.value));
    const included = parties.filter(party => checked.has(party.id));
    const departureIds = new Set([lead.departureId, ...included.map(party => party.departureId)].filter(Boolean));
    if (departureIds.size > 1) {
      show("review", "Manual review", "The selected parties belong to different departures.");
      return;
    }
    if (testGuests.value || testRate.value) {
      const guests = Number(testGuests.value);
      const perGuest = Math.round(Number(testRate.value) * 100);
      if (!testGuests.checkValidity() || !testRate.checkValidity() || guests < 1 || perGuest < 1) {
        show("review", "Incomplete test party", "Enter both the hypothetical party’s guest count and its rate per guest.");
        return;
      }
      included.push({ guests, productCode: testProduct.value, revenueCents: guests * perGuest });
    }
    const headcount = code => included.filter(party => party.productCode === code).reduce((sum, party) => sum + party.guests, 0);
    const result = calculateDepartureQuote({ productCode: lead.productCode, guests: lead.guests,
      ceilingCents, halfDayGuests: headcount(HALF_DAY),
      fullDayGuests: headcount(FULL_DAY), confirmedRevenueCents: included.reduce((sum, party) => sum + party.revenueCents, 0) });

    if (result.status === "manual_review") {
      const mixedNeedsRate = !included.length && lead.productCode === HALF_DAY
        && opportunities.some(party => party.productCode === FULL_DAY && party.guests === 1);
      if (mixedNeedsRate) {
        show("provisional", "Guest add-on range · Provisional",
          "30% margin still needs checking.",
          { minimumCents: halfDayPrice.minimumCents, ceilingCents: halfDayPrice.maximumCents }, roundedDollars);
      } else show("review", "Manual pricing review", result.reason);
      return;
    }
    const booked = included.length ? `Included: ${included.map(party =>
      `${party.guests} ${tourName(party.productCode)} at ${dollars(Math.round(party.revenueCents / party.guests))} per guest`).join(" · ")}.`
      : "Standalone quote.";
    showQuote(result, lead, booked);
  }

  panel.addEventListener("input", refresh);
  panel.addEventListener("change", refresh);
  for (const id of ["dateInput", "productSelectedInput", "guestCountInput", "recordStatusInput"]) {
    document.getElementById(id)?.addEventListener("change", refresh);
  }
  document.addEventListener("mbw:quote-preview-refresh", refresh);
  disclosure.addEventListener("toggle", () => refreshCapacities());
  window.addEventListener("focus", () => refreshCapacities());
  setInterval(() => refreshCapacities(), 15000);
  refresh();
}
