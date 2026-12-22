import { mountDepartureQuotePreview, QUOTE_PRODUCTS } from "./departure-quote-preview.mjs?v=20261222-plans";

const NEARBY_DAYS = 7;
const DAY_MS = 86400000;

const moneyCents = value => {
  const amount = String(value ?? "").trim().replace(/[$,]/g, "");
  return /^\d+(?:\.\d{1,2})?$/.test(amount) ? Math.round(Number(amount) * 100) : 0;
};
const quotedTotal = (cents, basis, guests) => {
  if (["per_person", "per_guest"].includes(basis)) return cents * guests;
  return ["total", "flat"].includes(basis) ? cents : 0;
};

function readArray(value) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function recordedQuotes(record) {
  return readArray(record.quote_options_json).flatMap(option => {
    const code = String(option?.code ?? "").toUpperCase();
    const cents = moneyCents(option?.price);
    return Object.hasOwn(QUOTE_PRODUCTS, code) && cents && quotedTotal(cents, option.basis, 1)
      ? [{ code, cents, basis: option.basis }] : [];
  });
}

export function readQuoteParties({ records, leadId, date, toDate, productCode, isArchived, normalizeStatus,
  tourItems, primaryItem }) {
  const matching = new Map();
  let hasSameDateActivity = false;
  for (const record of records) {
    const status = normalizeStatus(record.status);
    const payment = normalizeStatus(record.payment_status);
    if (!record.inquiry_id || record.inquiry_id === leadId || isArchived(record)
        || !["booked", "deposit_paid", "quoted", "payment_pending"].includes(status)
        || payment === "refunded") continue;
    const primary = primaryItem(record);
    const storedItems = tourItems(record);
    const items = storedItems.length ? storedItems : [primary];
    const rawItems = readArray(record.tour_items_json || record.tour_items);
    const quotes = recordedQuotes(record);
    const quoteStatus = normalizeStatus(record.quote_status);
    for (const [index, item] of items.entries()) {
      const itemDate = toDate(item.date);
      const distance = Math.abs(Date.parse(itemDate) - Date.parse(date));
      if (!(distance <= NEARBY_DAYS * DAY_MS) || ["cancelled", "did_not_book", "completed", "duplicate"].includes(normalizeStatus(item.status))) continue;
      hasSameDateActivity ||= itemDate === date;
      const code = productCode(item.product_selected);
      if (!Object.hasOwn(QUOTE_PRODUCTS, code)) continue;
      const guests = Number(item.guests);
      if (!Number.isSafeInteger(guests) || guests < 1) continue;
      const isPrimary = item.date === primary.date && code === productCode(primary.product_selected);
      const actuallyBooked = status === "booked" || status === "deposit_paid" || payment === "paid" || payment === "deposit_paid";
      const stage = actuallyBooked ? payment === "deposit_paid" || status === "deposit_paid" && payment !== "paid"
        ? "deposit_paid" : "booked" : "quoted";
      const matchingQuote = quotes.find(quote => quote.code === code);
      const itemPrice = moneyCents(item.price);
      const rawItem = rawItems.find(raw => raw && raw.id && raw.id === item.id);
      // The CRM's Tour Items price field is per person unless an explicit basis was imported.
      const basis = item.pricing_basis || rawItem?.pricing_basis || rawItem?.pricing_model || "per_person";
      let revenueCents = actuallyBooked ? quotedTotal(itemPrice, basis, guests) : 0;
      if (!revenueCents && actuallyBooked && quoteStatus === "accepted") {
        if (matchingQuote && !items.some(other => other !== item && productCode(other.product_selected) === code)) {
          revenueCents = quotedTotal(matchingQuote.cents, matchingQuote.basis, guests);
        } else if (items.length === 1 && isPrimary) {
          revenueCents = moneyCents(record.quoted_amount);
        }
      }
      // Booking-level deposits may cover other tours. Display them separately from the price of this tour.
      const paidCents = stage === "deposit_paid"
        ? moneyCents(record.deposit_amount_paid || record.deposit_amount)
        : payment === "paid" && items.length === 1
          ? moneyCents(record.amount_paid || record.paid_amount || record.total_amount_paid) : 0;
      const departureId = String(item.departure_id || rawItem?.departure_id || (isPrimary ? record.departure_id : "") || "").trim();
      const id = isPrimary ? record.inquiry_id : `${record.inquiry_id}:${index}`;
      matching.set(id, { id, inquiryId: record.inquiry_id, date: itemDate, guests, productCode: code, departureId,
        revenueCents, paidCents, payment, stage, quotes,
        privateOnly: normalizeStatus(record.grouping_preference) === "private_only",
        grandfathered: actuallyBooked && [record.date_paid, record.confirmed_date]
          .map(toDate).some(bookedDate => bookedDate && bookedDate < "2027-01-01"),
        quoteSent: ["sent", "accepted"].includes(quoteStatus) || Boolean(record.quote_sent_at),
        name: [record.first_name, record.last_name].filter(Boolean).join(" ") || record.invoice_no || record.inquiry_id });
    }
  }
  return { parties: [...matching.values()], hasSameDateActivity };
}

export function attachDepartureQuoteToCrm({ panel, fields, getRecords, getSelected, toDate, productCode,
  isArchived, normalizeStatus, tourItems, primaryItem }) {
  function readLead() {
    const id = fields.inquiryIdDisplay.value;
    const date = fields.dateInput.value;
    const selected = getSelected();
    const booked = normalizeStatus(fields.recordStatusInput?.value
      || (selected?.inquiry_id === id ? selected.status : "")) === "booked";
    const departureId = selected?.inquiry_id === id && toDate(selected.requested_date_start || selected.requested_date) === date
      ? String(selected.departure_id ?? "").trim() : "";
    return { id, date, departureId, guests: Number(fields.guestCountInput.value), booked,
      ...readQuoteParties({ records: getRecords(), leadId: id, date, toDate, productCode, isArchived, normalizeStatus, tourItems, primaryItem }) };
  }

  mountDepartureQuotePreview(panel, readLead);
}
