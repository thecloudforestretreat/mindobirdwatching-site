export const HALF_DAY = "MBW005";
export const FULL_DAY = "MBW006";
export const DEPARTURE_GUEST_LIMIT = 4;

// Proposed Chicho terms for the local pilot. No production effective date.
const CHICHO_RATES = Object.freeze({
  maxGuests: DEPARTURE_GUEST_LIMIT,
  halfDayBaseCents: 12000,
  halfDayExtraCents: 4000,
  fullDayBaseCents: 16000,
  fullDayExtraCents: 6000,
  sharedMorningHalfDayCents: 4000,
  reservePerGuestCents: 500,
});

export function calculateChichoPayout({ halfDayGuests, fullDayGuests }) {
  if (![halfDayGuests, fullDayGuests].every(n => Number.isSafeInteger(n) && n >= 0)) {
    throw new RangeError("Guest counts must be whole numbers.");
  }

  const guests = halfDayGuests + fullDayGuests;
  const rates = CHICHO_RATES;
  if (!guests) return { status: "empty" };
  if (guests > rates.maxGuests) {
    return { status: "manual_review", reason: "The rate agreement covers up to four guests." };
  }
  if (guests === 1 || fullDayGuests === 1) {
    return {
      status: "manual_review",
      reason: guests === 1
        ? "Solo guide rates need approval."
        : "A shared departure with one full-day guest needs an agreed guide rate.",
    };
  }

  const halfDayCents = fullDayGuests ? halfDayGuests * rates.sharedMorningHalfDayCents
    : rates.halfDayBaseCents + (halfDayGuests - 2) * rates.halfDayExtraCents;
  const fullDayCents = fullDayGuests ? rates.fullDayBaseCents + (fullDayGuests - 2) * rates.fullDayExtraCents : 0;
  const grossCents = halfDayCents + fullDayCents;
  const reserveCents = guests * rates.reservePerGuestCents;
  return { status: "priced", grossCents, halfDayCents, fullDayCents, reserveCents, cashCents: grossCents - reserveCents };
}

export function calculateQuoteFromGuideCost({ grossCents, guests, ceilingCents, confirmedRevenueCents = 0, feeBps = 500 }) {
  if (!Number.isSafeInteger(grossCents) || grossCents <= 0 || !Number.isSafeInteger(guests) || guests < 1
      || !Number.isSafeInteger(ceilingCents) || ceilingCents < 0
      || !Number.isSafeInteger(confirmedRevenueCents) || confirmedRevenueCents < 0
      || !Number.isSafeInteger(feeBps) || feeBps < 0 || feeBps >= 7000) {
    throw new RangeError("Enter valid pricing inputs and a positive guide cost.");
  }
  const revenueMarginBps = 7000 - feeBps;
  const minimumCents = Math.max(0, Math.ceil(
    (grossCents * 10000 - confirmedRevenueCents * revenueMarginBps) / (revenueMarginBps * guests)
  ));
  return { status: minimumCents <= ceilingCents ? "priced" : "below_target", minimumCents, ceilingCents, targetMarginBps: 3000 };
}

export function calculateDepartureQuote({ productCode, guests, ceilingCents, halfDayGuests = 0,
  fullDayGuests = 0, confirmedRevenueCents = 0, feeBps = 500 }) {
  if (![HALF_DAY, FULL_DAY].includes(productCode) || !Number.isSafeInteger(guests) || guests < 1) {
    throw new RangeError("Enter a valid tour and party size.");
  }
  const rate = calculateChichoPayout({
    halfDayGuests: halfDayGuests + (productCode === HALF_DAY ? guests : 0),
    fullDayGuests: fullDayGuests + (productCode === FULL_DAY ? guests : 0),
  });
  if (rate.status !== "priced") return rate;
  return calculateQuoteFromGuideCost({ grossCents: rate.grossCents, guests, ceilingCents, confirmedRevenueCents, feeBps });
}

const emptyState = { departures: [], bookings: [], payouts: [] };
export function createDeparturePilot(initial = emptyState) {
  const state = structuredClone(initial);
  // Maps use a single stable key per departure/booking. Booking updates replace,
  // rather than append to, the prior version of the same booking.
  const departures = new Map(state.departures.map(item => [item.id, item]));
  const bookings = new Map(state.bookings.map(item => [item.id, item]));
  const payouts = new Map(state.payouts.map(item => [item.departureId, item]));

  function addDeparture(input) {
    const { id, date, startTime, pickup, kind } = input;
    if (!id?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(startTime)
      || !pickup?.trim() || !["half_day", "quest", "shared_morning"].includes(kind)) {
      throw new Error("Enter a departure ID, date, start time, pickup and tour type.");
    }
    const departure = { id: id.trim(), date, startTime, pickup: pickup.trim(), kind, guide: "Chicho" };
    const previous = departures.get(departure.id);
    if (previous) {
      if (JSON.stringify(previous) !== JSON.stringify(departure)) throw new Error("That departure ID is already in use.");
      return structuredClone(previous);
    }
    departures.set(departure.id, departure);
    return structuredClone(departure);
  }

  function manifest(departureId) {
    const departure = departures.get(departureId);
    if (!departure) throw new Error("Select an existing departure.");
    const rows = [...bookings.values()].filter(item => item.departureId === departureId)
      .sort((a, b) => a.id.localeCompare(b.id));
    const confirmed = rows.filter(item => item.status === "confirmed");
    const halfDayGuests = confirmed.filter(item => item.productCode === HALF_DAY)
      .reduce((total, item) => total + item.guests, 0);
    const fullDayGuests = confirmed.filter(item => item.productCode === FULL_DAY)
      .reduce((total, item) => total + item.guests, 0);
    return structuredClone({
      departure, bookings: rows, halfDayGuests, fullDayGuests,
      confirmedRevenueCents: confirmed.reduce((total, item) => total + item.revenueCents, 0),
      rate: calculateChichoPayout({ halfDayGuests, fullDayGuests }),
      payout: payouts.get(departureId) ?? null,
    });
  }

  function saveBooking(input) {
    const { id, departureId, productCode, guests, status, revenueCents, invoiceRef, inquiryId, tourKey } = input;
    const departure = departures.get(departureId);
    if (!departure || !id?.trim()) throw new Error("Select a departure and enter the tour-item ID.");
    const booking = { id: id.trim(), departureId, productCode, guests, status, revenueCents, invoiceRef: String(invoiceRef ?? "").trim(), inquiryId: String(inquiryId ?? "").trim(), tourKey: String(tourKey ?? "").trim() };
    const previous = bookings.get(booking.id);
    if (previous && JSON.stringify(previous) === JSON.stringify(booking)) return manifest(departureId);
    if (payouts.has(departureId) || (previous && payouts.has(previous.departureId))) {
      throw new Error("The payout is finalized. A late change needs a separate adjustment.");
    }
    if (![HALF_DAY, FULL_DAY].includes(productCode) || !Number.isSafeInteger(guests) || guests < 1
      || !Number.isSafeInteger(revenueCents) || revenueCents < 0
      || !["confirmed", "pending", "cancelled"].includes(status)) {
      throw new Error("Enter a valid product, guest count, booked total and booking status.");
    }
    if ((departure.kind === "half_day" && productCode !== HALF_DAY)
      || (departure.kind === "quest" && productCode !== FULL_DAY)) {
      throw new Error("Create or select an explicit shared morning to mix tour products.");
    }
    if (status === "confirmed") {
      const existing = [...bookings.values()].filter(item => item.departureId === departureId
        && item.id !== booking.id && item.status === "confirmed");
      if (existing.reduce((total, item) => total + item.guests, guests) > CHICHO_RATES.maxGuests) {
        throw new Error("The departure would exceed four guests. Review capacity and rates manually.");
      }
    }
    bookings.set(booking.id, booking);
    return manifest(departureId);
  }

  function finalizeDeparture(departureId) {
    if (payouts.has(departureId)) return structuredClone(payouts.get(departureId));
    const view = manifest(departureId);
    if (view.rate.status !== "priced") {
      throw new Error(view.rate.reason || "The departure has no confirmed guests.");
    }
    const seats = view.bookings.filter(item => item.status === "confirmed");
    const payout = {
      id: `departure:${departureId}:chicho`,
      departureId, guide: view.departure.guide, serviceDate: view.departure.date,
      bookingIds: seats.map(item => item.id),
      invoiceRefs: [...new Set(seats.map(item => item.invoiceRef).filter(Boolean))],
      grossCents: view.rate.grossCents, reserveCents: view.rate.reserveCents,
      cashCents: view.rate.cashCents, status: "due",
    };
    payouts.set(departureId, payout);
    return structuredClone(payout);
  }

  function matchReceipt(departureId, { reference, cashCents }) {
    const payout = payouts.get(departureId);
    const receipt = reference?.trim();
    if (!payout || !receipt || cashCents !== payout.cashCents) {
      throw new Error("Match a receipt reference to the full expected cash amount.");
    }
    if (payout.receiptReference === receipt) return structuredClone(payout);
    if (payout.receiptReference || [...payouts.values()].some(item => item.receiptReference === receipt)) {
      throw new Error("This payout or transfer reference is already matched.");
    }
    const paid = { ...payout, receiptReference: receipt, status: "receipt_matched" };
    payouts.set(departureId, paid);
    return structuredClone(paid);
  }

  function accountingPreview(departureId) {
    const payout = payouts.get(departureId);
    if (!payout) return null;
    const matched = payout.status === "receipt_matched";
    const cashPaidCents = matched ? payout.cashCents : 0;
    const withheldCents = matched ? payout.reserveCents : 0;
    const remainingCents = payout.grossCents - cashPaidCents - withheldCents;
    const shared = {
      sourceId: payout.id, departureId, serviceDate: payout.serviceDate,
      guide: payout.guide, invoiceRefs: payout.invoiceRefs ?? [],
    };
    return {
      expense: { ...shared, grossCents: payout.grossCents, cashPaidCents, status: payout.status },
      paymentQueue: {
        ...shared, amountDueCents: payout.grossCents, plannedCashCents: payout.cashCents,
        plannedReserveCents: payout.reserveCents, cashPaidCents, withheldCents, remainingCents,
      },
      settlement: matched ? { ...shared, cashPaidCents, withheldCents, receiptReference: payout.receiptReference } : null,
      advertisingReserve: matched ? { ...shared, reservedCents: withheldCents, source: "payout_withholding" } : null,
    };
  }

  function quoteNextParty({ departureId, productCode, guests, ceilingCents, feeBps = 500 }) {
    const view = manifest(departureId);
    if (view.payout) return { status: "manual_review", reason: "This departure is already finalized." };
    if (![HALF_DAY, FULL_DAY].includes(productCode)
      || (view.departure.kind === "half_day" && productCode !== HALF_DAY)
      || (view.departure.kind === "quest" && productCode !== FULL_DAY)) {
      return { status: "manual_review", reason: "The product does not match this departure." };
    }
    return calculateDepartureQuote({
      productCode, guests, ceilingCents, feeBps,
      halfDayGuests: view.halfDayGuests, fullDayGuests: view.fullDayGuests,
      confirmedRevenueCents: view.confirmedRevenueCents,
    });
  }

  return {
    addDeparture, saveBooking, manifest, finalizeDeparture, matchReceipt, quoteNextParty, accountingPreview,
    snapshot: () => structuredClone({
      departures: [...departures.values()], bookings: [...bookings.values()], payouts: [...payouts.values()],
    }),
  };
}
