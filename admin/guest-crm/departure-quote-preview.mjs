import { calculateDepartureQuote, HALF_DAY, FULL_DAY } from "../assets/js/departure-rates.mjs";

const supported = new Set([HALF_DAY, FULL_DAY]);
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const dollars = cents => money.format(cents / 100);
const tourName = code => code === HALF_DAY ? "Cock-of-the-Rock" : "Quest";

export function mountDepartureQuotePreview(panel, readLead) {
  panel.innerHTML = `
    <h3 class="formSectionTitle">Group quote preview</h3>
    <p class="hint">Uses proposed rates, a 30% margin floor, and estimated 5% fees. The $5 advertising reserve stays separate. Preview only.</p>
    <p data-field="context"></p>
    <div class="field"><label>Maximum per guest (USD)
      <input data-field="maximum" type="number" min="0.01" step="0.01"></label></div>
    <fieldset data-field="parties" hidden><legend>Booked parties on this date</legend>
      <p class="hint">Select only parties sharing this departure.</p><div data-field="choices"></div></fieldset>
    <details><summary>Add a hypothetical booked party</summary><div class="three">
      <label class="field">Tour<select data-field="test-product"><option value="MBW005">Cock-of-the-Rock</option><option value="MBW006">Quest</option></select></label>
      <label class="field">Guests<input data-field="test-guests" type="number" min="1" max="4" step="1"></label>
      <label class="field">Booked rate per guest (USD)<input data-field="test-rate" type="number" min="0.01" step="0.01"></label>
    </div></details>
    <p data-field="result" role="status"></p>`;

  const field = name => panel.querySelector(`[data-field="${name}"]`);
  const maximum = field("maximum");
  const choices = field("choices");
  const testProduct = field("test-product");
  const testGuests = field("test-guests");
  const testRate = field("test-rate");
  const output = field("result");
  let previousLead, previousParties;

  function refresh() {
    const lead = readLead();
    const valid = supported.has(lead.productCode) && /^\d{4}-\d{2}-\d{2}$/.test(lead.date)
      && Number.isInteger(lead.guests) && lead.guests >= 1 && lead.guests <= 4;
    const leadKey = JSON.stringify([lead.id, lead.date, lead.productCode, lead.guests, lead.departureId]);
    const changedLead = leadKey !== previousLead;
    if (changedLead) {
      previousLead = leadKey;
      maximum.value = lead.defaultMaximum || "";
      testGuests.value = "";
      testRate.value = "";
    }

    const parties = valid ? lead.parties : [];
    const partiesKey = JSON.stringify(parties);
    if (changedLead || partiesKey !== previousParties) {
      const selected = changedLead ? new Set() : new Set([...choices.querySelectorAll("input:checked")].map(input => input.value));
      previousParties = partiesKey;
      field("parties").hidden = parties.length === 0;
      choices.replaceChildren(...parties.map(party => {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = party.id;
        input.checked = selected.has(party.id) || Boolean(lead.departureId && lead.departureId === party.departureId);
        input.disabled = !party.revenueCents;
        label.append(input, ` ${party.date} · ${tourName(party.productCode)} · ${party.guests} guest(s) · `
          + (party.revenueCents ? `${dollars(Math.round(party.revenueCents / party.guests))} per guest` : "tour price needs confirmation")
          + (party.reference ? ` · ${party.reference}` : ""));
        const row = document.createElement("div");
        row.append(label);
        return row;
      }));
    }

    field("context").textContent = valid ? `${lead.date} · ${tourName(lead.productCode)} · ${lead.guests} guest(s)` +
      (lead.date < "2027-01-01" ? " · Before proposed Jan 1 start" : "") : "";
    if (!valid) {
      output.textContent = "Choose Cock-of-the-Rock or Quest, a tour date, and 1–4 guests on the lead.";
      return;
    }
    if (!maximum.checkValidity() || Number(maximum.value) <= 0) {
      output.textContent = "Enter a positive maximum per guest.";
      return;
    }

    const checked = new Set([...choices.querySelectorAll("input:checked:not(:disabled)")].map(input => input.value));
    const included = parties.filter(party => checked.has(party.id));
    const departureIds = new Set([lead.departureId, ...included.map(party => party.departureId)].filter(Boolean));
    if (departureIds.size > 1) {
      output.textContent = "The selected parties belong to different departures. Review the group before quoting.";
      return;
    }
    if (testGuests.value || testRate.value) {
      const guests = Number(testGuests.value);
      const perGuest = Math.round(Number(testRate.value) * 100);
      if (!testGuests.checkValidity() || !testRate.checkValidity() || guests < 1 || perGuest < 1) {
        output.textContent = "Enter both the hypothetical party’s guest count and its rate per guest.";
        return;
      }
      included.push({ guests, productCode: testProduct.value, revenueCents: guests * perGuest });
    }
    const headcount = code => included.filter(party => party.productCode === code).reduce((sum, party) => sum + party.guests, 0);
    const result = calculateDepartureQuote({ productCode: lead.productCode, guests: lead.guests,
      ceilingCents: Math.round(Number(maximum.value) * 100), halfDayGuests: headcount(HALF_DAY),
      fullDayGuests: headcount(FULL_DAY), confirmedRevenueCents: included.reduce((sum, party) => sum + party.revenueCents, 0) });

    if (result.status === "manual_review") {
      output.textContent = result.reason;
      return;
    }
    const booked = included.length ? ` Included rates: ${included.map(party => `${party.guests} ${tourName(party.productCode)} at ${dollars(Math.round(party.revenueCents / party.guests))} per guest`).join(" · ")}.`
      : " Standalone quote.";
    output.textContent = result.status === "priced"
      ? `Minimum ${dollars(result.minimumCents)} · Maximum ${dollars(result.ceilingCents)} per guest.${booked}`
      : `The 30% minimum is ${dollars(result.minimumCents)} per guest, above the ${dollars(result.ceilingCents)} maximum.${booked}`;
  }

  panel.addEventListener("input", refresh);
  panel.addEventListener("change", refresh);
  for (const id of ["dateInput", "productSelectedInput", "guestCountInput"]) {
    document.getElementById(id)?.addEventListener("change", refresh);
  }
  document.addEventListener("mbw:quote-preview-refresh", refresh);
  refresh();
}
