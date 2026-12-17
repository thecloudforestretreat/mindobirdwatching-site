import { mountDepartureQuotePreview } from "./departure-quote-preview.mjs";

export function attachDepartureQuoteToCrm({ panel, fields, getRecords, getSelected, toDate, productCode,
  isArchived, normalizeStatus, tourItems, primaryItem, prices }) {
  const moneyCents = value => Math.round(Number(String(value ?? "").replace(/[$,]/g, "")) * 100);
  function readLead() {
    const id = fields.inquiryIdDisplay.value;
    const date = fields.dateInput.value;
    const code = productCode(fields.productSelectedInput.value);
    const selected = getSelected();
    const departureId = selected?.inquiry_id === id && toDate(selected.requested_date_start || selected.requested_date) === date
      ? String(selected.departure_id ?? "").trim() : "";
    const matching = new Map();
    for (const record of getRecords()) {
      if (record.inquiry_id === id || isArchived(record) || normalizeStatus(record.status) !== "booked"
          || toDate(record.requested_date_start || record.requested_date) !== date) continue;
      const item = primaryItem(record);
      const bookedCode = productCode(item.product_selected);
      const guests = Number(item.guests);
      if (item.date !== date || !["MBW005", "MBW006"].includes(bookedCode)
          || !Number.isInteger(guests) || guests < 1 || guests > 4) continue;

      // Never attribute a combined itinerary total to a single tour.
      const basis = item.pricing_basis;
      const itemCents = moneyCents(item.price);
      let revenueCents = 0;
      if (itemCents > 0 && ["per_person", "per_guest"].includes(basis)) revenueCents = itemCents * guests;
      else if (itemCents > 0 && ["total", "flat"].includes(basis)) revenueCents = itemCents;
      else if (!itemCents && tourItems(record).length <= 1 && record.quote_status === "accepted") {
        revenueCents = moneyCents(record.quoted_amount);
      }

      matching.set(record.inquiry_id, { id: record.inquiry_id, date, guests, productCode: bookedCode,
        departureId: String(record.departure_id ?? "").trim(),
        revenueCents: Number.isSafeInteger(revenueCents) && revenueCents > 0 ? revenueCents : 0,
        reference: record.invoice_no || record.inquiry_id });
    }
    return { id, date, productCode: code, departureId, guests: Number(fields.guestCountInput.value),
      defaultMaximum: prices[code], parties: [...matching.values()] };
  }

  mountDepartureQuotePreview(panel, readLead);
}
