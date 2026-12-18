import { mountDepartureQuotePreview } from "./departure-quote-preview.mjs";

export function attachDepartureQuoteToCrm({ panel, fields, getRecords, getSelected, toDate, productCode,
  isArchived, normalizeStatus, tourItems, primaryItem, prices }) {
  const moneyCents = value => Math.round(Number(String(value ?? "").replace(/[$,]/g, "")) * 100);
  function recordedQuotes(record) {
    let options = record.quote_options_json;
    if (!Array.isArray(options)) {
      try { options = JSON.parse(options || "[]"); } catch { return []; }
    }
    if (!Array.isArray(options)) return [];
    return options.filter(option => ["MBW005", "MBW006"].includes(option?.code) && moneyCents(option.price) > 0)
      .map(option => ({ code: option.code, cents: moneyCents(option.price), perGuest: option.basis === "per_person" || option.basis === "per_guest" }));
  }
  function readLead() {
    const id = fields.inquiryIdDisplay.value;
    const date = fields.dateInput.value;
    const code = productCode(fields.productSelectedInput.value);
    const selected = getSelected();
    const booked = normalizeStatus(fields.recordStatusInput?.value
      || (selected?.inquiry_id === id ? selected?.status : "")) === "booked";
    const departureId = selected?.inquiry_id === id && toDate(selected.requested_date_start || selected.requested_date) === date
      ? String(selected.departure_id ?? "").trim() : "";
    const matching = new Map();
    let hasSameDateActivity = false;
    for (const record of getRecords()) {
      const stage = normalizeStatus(record.status);
      if (record.inquiry_id === id || isArchived(record) || !["booked", "deposit_paid", "quoted"].includes(stage)
          || toDate(record.requested_date_start || record.requested_date) !== date) continue;
      const item = primaryItem(record);
      const bookedCode = productCode(item.product_selected);
      const guests = Number(item.guests);
      if (item.date !== date || ["cancelled", "did_not_book", "completed"].includes(normalizeStatus(item.status))) continue;
      hasSameDateActivity = true;
      if (!["MBW005", "MBW006"].includes(bookedCode) || !Number.isInteger(guests) || guests < 1 || guests > 4) continue;

      // Never attribute a combined itinerary total to a single tour.
      const basis = item.pricing_basis;
      const itemCents = moneyCents(item.price);
      let revenueCents = 0;
      if (itemCents > 0 && ["per_person", "per_guest"].includes(basis)) revenueCents = itemCents * guests;
      else if (itemCents > 0 && ["total", "flat"].includes(basis)) revenueCents = itemCents;
      else if (!itemCents && record.quote_status === "accepted") {
        const lines = tourItems(record);
        if (!lines.length || (lines.length === 1 && productCode(lines[0].product_selected) === bookedCode && lines[0].date === item.date)) {
          revenueCents = moneyCents(record.quoted_amount);
        }
      }

      matching.set(record.inquiry_id, { id: record.inquiry_id, date, guests, productCode: bookedCode,
        departureId: String(record.departure_id ?? "").trim(),
        revenueCents: Number.isSafeInteger(revenueCents) && revenueCents > 0 ? revenueCents : 0,
        stage, quotes: recordedQuotes(record), quoteSent: record.quote_status === "sent" || record.quote_status === "accepted" || Boolean(record.quote_sent_at),
        name: [record.first_name, record.last_name].filter(Boolean).join(" ") || record.invoice_no || record.inquiry_id });
    }
    return { id, date, productCode: code, departureId, guests: Number(fields.guestCountInput.value),
      defaultMaximum: prices[code], booked, hasSameDateActivity, parties: [...matching.values()] };
  }

  mountDepartureQuotePreview(panel, readLead);
}
