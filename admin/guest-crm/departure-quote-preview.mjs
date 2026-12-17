import { calculateDepartureQuote, calculateQuoteFromGuideCost, HALF_DAY, FULL_DAY } from "../assets/js/departure-rates.mjs";

const supported = new Set([HALF_DAY, FULL_DAY]);
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const dollars = cents => money.format(cents / 100);
const wholeDollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const roundedDollars = cents => wholeDollars.format(cents / 100);
const tourName = code => code === HALF_DAY ? "Cock-of-the-Rock" : "Quest";
const halfDayPrice = { minimumCents: 8500, maximumCents: 10000 };
const sharedQuestScenarioCents = 12500;

export function halfDayGuideCostLimits({ guests, existingGuests, existingRevenueCents }) {
  return [8500, 9000, 9500, 10000].map(priceCents => {
    const revenueCents = existingRevenueCents + priceCents * guests;
    // 30% margin and 5% estimated fees leave 65% for the guide before reserve.
    const grossCents = Math.floor(revenueCents * 65 / 10000) * 100;
    return { priceCents, grossCents, cashCents: Math.max(0, grossCents - (guests + existingGuests) * 500) };
  });
}

export function joinOpportunities(lead, parties) {
  return parties.filter(party => ["booked", "deposit_paid"].includes(party.stage)
    && party.date === lead.date && supported.has(party.productCode)
    && lead.guests + party.guests <= 4
    && !(lead.departureId && party.departureId && lead.departureId !== party.departureId));
}

export function mountDepartureQuotePreview(panel, readLead) {
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = new URL("./departure-quote-preview.css", import.meta.url).href;
  document.head.append(css);
  panel.classList.add("departure-quote");
  panel.innerHTML = `
    <h3 class="formSectionTitle">Group quote preview</h3>
    <p class="departure-quote__context" data-field="context"></p>
    <section class="departure-quote__opportunity" data-field="opportunity" hidden aria-label="Join opportunity">
      <h4>Potential shared departure</h4>
      <ul data-field="opportunity-parties"></ul>
      <p data-field="opportunity-next"></p>
      <section class="departure-quote__limits" data-field="guide-limits" hidden aria-label="Guide payout limits">
        <h4>Maximum guide payout at 30% margin</h4>
        <p data-field="guide-limits-context"></p>
        <table aria-label="Whole-dollar guide payout limits by half-day quote">
          <thead><tr><th scope="col">Half-day quote per guest</th><th scope="col">Max guide cost before reserve</th><th scope="col">Max cash payout after reserve</th></tr></thead>
          <tbody data-field="guide-limits-rows"></tbody>
        </table>
        <p>Payout limits round down to whole dollars. Shared pricing is conditional until at least two guests are confirmed.</p>
      </section>
      <fieldset data-field="agreed" hidden><legend>Price with Chicho’s agreed guide cost</legend>
        <label class="field">Shared party<select data-field="agreed-party"></select></label>
        <div class="two">
          <label class="field">Agreed guide cost for the whole group (USD)
            <input data-field="agreed-cost" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal"></label>
          <label class="field">Existing party’s tour total for this scenario (USD)
            <input data-field="agreed-revenue" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal"></label>
        </div>
        <p>Enter the total guide cost before the advertising reserve and the existing party’s full tour price, including any deposit. Preview a lower Quest price here only as a scenario. Keep the solo price until at least two guests are confirmed.</p>
      </fieldset>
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
    <div class="departure-quote__settings">
      <label for="departureQuoteMaximum">Maximum per guest (USD)</label>
      <input id="departureQuoteMaximum" data-field="maximum" type="number" min="0.01" step="0.01">
      <span data-field="selling-band" hidden>MBW005 selling range: $85–$100 per guest</span>
      <span>30% target margin · 5% estimated fees · $5 reserve separate</span>
    </div>
    <section class="departure-quote__activity" data-field="parties" hidden aria-label="Same-date activity">
      <h4>Same-date activity</h4>
      <p>Only include priced parties you’ve verified are sharing the departure.</p>
      <div data-field="choices"></div>
    </section>
    <details class="departure-quote__scenario"><summary>Test with a hypothetical party</summary>
      <p>Changing these fields only changes the preview.</p><div class="three">
        <label class="field">Tour<select data-field="test-product"><option value="MBW005">Cock-of-the-Rock</option><option value="MBW006">Quest</option></select></label>
        <label class="field">Guests<input data-field="test-guests" type="number" min="1" max="4" step="1"></label>
        <label class="field">Quoted rate per guest (USD)<input data-field="test-rate" type="number" min="0.01" step="0.01"></label>
      </div>
    </details>`;

  const field = name => panel.querySelector(`[data-field="${name}"]`);
  const maximum = field("maximum");
  const choices = field("choices");
  const testProduct = field("test-product");
  const testGuests = field("test-guests");
  const testRate = field("test-rate");
  const agreedParty = field("agreed-party");
  const agreedCost = field("agreed-cost");
  const agreedRevenue = field("agreed-revenue");
  const output = field("result");
  let previousLead, previousParties, previousAgreedParty;

  function show(state, title, message, amount, format = dollars) {
    field("range").dataset.state = state;
    field("status-title").textContent = title;
    field("track").hidden = state !== "priced";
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
    show(result.status, result.status === "priced" ? "Quote range" : "Maximum below required minimum", note, amount, halfDay ? roundedDollars : dollars);
  }

  function showGuideLimits(lead, party) {
    field("guide-limits").hidden = !party;
    if (!party) return;
    const enteredCents = agreedRevenue.checkValidity() ? Math.round(Number(agreedRevenue.value) * 100) : 0;
    const existingRevenueCents = enteredCents || sharedQuestScenarioCents;
    const scenarioPrice = existingRevenueCents % 100 ? dollars(existingRevenueCents) : roundedDollars(existingRevenueCents);
    field("guide-limits-context").textContent = enteredCents
      ? `Uses the ${scenarioPrice} tour total entered for ${party.name}.`
      : `Uses a ${scenarioPrice} shared Quest scenario for ${party.name}. Enter a different tour total below to compare.`;
    const rows = halfDayGuideCostLimits({ guests: lead.guests, existingGuests: party.guests, existingRevenueCents });
    field("guide-limits-rows").replaceChildren(...rows.map(({ priceCents, grossCents, cashCents }) => {
      const row = document.createElement("tr");
      for (const amount of [priceCents, grossCents, cashCents]) {
        const cell = row.insertCell();
        cell.textContent = roundedDollars(amount);
      }
      return row;
    }));
  }

  function makePartyRow(party, lead, selected, changedLead) {
    const row = document.createElement("div");
    row.className = "departure-quote__party";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = party.id;
    input.disabled = party.stage === "quoted" || !party.revenueCents;
    input.checked = !input.disabled && (selected.has(party.id) ||
      (changedLead && Boolean(lead.departureId && lead.departureId === party.departureId)));
    const label = document.createElement("label");
    const name = document.createElement("strong");
    name.textContent = party.name;
    const status = { booked: "Booked", deposit_paid: "Deposit paid", quoted: party.quoteSent ? "Quote sent" : "Quote on file" }[party.stage];
    const detail = document.createElement("span");
    detail.textContent = `${status} · ${party.guests} guest(s) · ${tourName(party.productCode)}`;
    label.append(input, name, detail);
    const rates = document.createElement("p");
    if (party.revenueCents) {
      rates.textContent = `Recorded booking rate: ${dollars(Math.round(party.revenueCents / party.guests))} per guest.`;
    } else if (party.quotes.length) {
      rates.textContent = party.quotes.map(q => `${tourName(q.code)} ${dollars(q.cents)} ${q.perGuest ? "per guest" : "total"}`).join(" · ")
        + (party.quoteSent ? " · Quoted" : " · Sending not confirmed");
    } else {
      rates.textContent = "No tour price recorded.";
    }
    if (party.stage === "deposit_paid" && !party.departureId) {
      rates.textContent += " · Shared departure unverified";
    }
    row.append(label, rates);
    return row;
  }

  function showOpportunities(lead, opportunities) {
    field("opportunity").hidden = opportunities.length === 0;
    field("opportunity-parties").replaceChildren(...opportunities.map(party => {
      const row = document.createElement("li");
      const matchingQuote = party.quotes.find(quote => quote.code === party.productCode);
      const price = party.revenueCents
        ? ` · ${dollars(Math.round(party.revenueCents / party.guests))} per guest booked`
        : matchingQuote ? ` · ${dollars(matchingQuote.cents)} ${matchingQuote.perGuest ? "per guest" : "total"} ${party.quoteSent ? "quoted" : "on file"}` : "";
      const sharedMorning = party.productCode !== lead.productCode ? " · Shared morning possible" : "";
      row.textContent = `${party.name} · ${party.guests} ${tourName(party.productCode)} guest(s) · ${party.stage === "deposit_paid" ? "Deposit paid" : "Booked"}${price}${sharedMorning}`;
      return row;
    }));
    const hasUnverifiedMatch = opportunities.some(party => !lead.departureId || party.departureId !== lead.departureId);
    field("opportunity-next").textContent = hasUnverifiedMatch
      ? "Confirm the shared start time, pickup and seat availability with the guide before quoting."
      : "Verify seat availability before quoting.";
  }

  function refresh() {
    const lead = readLead();
    const valid = supported.has(lead.productCode) && /^\d{4}-\d{2}-\d{2}$/.test(lead.date)
      && Number.isInteger(lead.guests) && lead.guests >= 1 && lead.guests <= 4;
    const leadKey = JSON.stringify([lead.id, lead.date, lead.productCode, lead.guests, lead.departureId]);
    const changedLead = leadKey !== previousLead;
    const halfDay = lead.productCode === HALF_DAY;
    maximum.readOnly = halfDay;
    field("selling-band").hidden = !halfDay;
    if (changedLead) {
      previousLead = leadKey;
      maximum.value = halfDay ? String(halfDayPrice.maximumCents / 100) : lead.defaultMaximum || "";
      testGuests.value = "";
      testRate.value = "";
    }

    const parties = valid ? lead.parties : [];
    const opportunities = valid ? joinOpportunities(lead, parties) : [];
    const mixedParties = lead.productCode === HALF_DAY ? opportunities.filter(party => party.productCode === FULL_DAY && party.guests === 1) : [];
    const partiesKey = JSON.stringify(parties);
    if (changedLead || partiesKey !== previousParties) {
      const selected = changedLead ? new Set() : new Set([...choices.querySelectorAll("input:checked")].map(input => input.value));
      previousParties = partiesKey;
      field("parties").hidden = parties.length === 0;
      choices.replaceChildren(...parties.map(party => makePartyRow(party, lead, selected, changedLead)));
      showOpportunities(lead, opportunities);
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
    showGuideLimits(lead, mixedParties.find(party => party.id === agreedParty.value));

    field("context").textContent = valid ? `${lead.date} · ${tourName(lead.productCode)} · ${lead.guests} guest(s)` +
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

    const checked = new Set([...choices.querySelectorAll("input:checked:not(:disabled)")].map(input => input.value));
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
      show("review", "Quote needs a guide rate", mixedNeedsRate
        ? "One Quest guest sharing with a half-day party needs an agreed guide rate. Use that rate to price the half-day quote."
        : result.reason);
      return;
    }
    const booked = included.length ? `Included: ${included.map(party =>
      `${party.guests} ${tourName(party.productCode)} at ${dollars(Math.round(party.revenueCents / party.guests))} per guest`).join(" · ")}.`
      : "Standalone quote.";
    showQuote(result, lead, booked);
  }

  panel.addEventListener("input", refresh);
  panel.addEventListener("change", refresh);
  for (const id of ["dateInput", "productSelectedInput", "guestCountInput"]) {
    document.getElementById(id)?.addEventListener("change", refresh);
  }
  document.addEventListener("mbw:quote-preview-refresh", refresh);
  refresh();
}
