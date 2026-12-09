// Live Code.gs overlay, 2026-12-09. Replace the existing deposit function; keep the rest of Code.gs.
/** Replay staged deposits without rerunning invoice or expense writes. */
function syncStripeDepositsOnly() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return logSyncResult_({ skipped: true, reason: "another_sync_is_running" });
  try {
    var ss = SpreadsheetApp.openById(MBW_SYNC_SPREADSHEET_ID);
    var result = syncUnrecordedStripeDepositsUnlocked_(ss, requireSyncSheet_(ss, MBW_SYNC_SOURCE_SHEET));
    result.ok = !result.failed;
    return logSyncResult_(result);
  } finally {
    lock.releaseLock();
  }
}

function syncUnrecordedStripeDepositsUnlocked_(ss, source) {
  var deposits = requireSyncSheet_(ss, MBW_SYNC_DEPOSITS_SHEET);
  var sourceHeaders = getUniqueHeaders_(source);
  var depositHeaders = getUniqueHeaders_(deposits);
  ["deposit_id", "inquiry_id", "guest_id", "booking_status", "deposit_status", "deposit_date", "tour_date", "balance_due_date", "guest_first_name", "guest_last_name", "guest_email", "guest_phone", "home_country", "party_size", "service_type", "product_selected", "payment_method", "deposit_paid_to", "stripe_payment_intent_id", "deposit_amount_paid", "total_amount_paid", "is_fully_paid", "transfer_to_invoices", "source_system", "notes"].forEach(function (header) {
    if (depositHeaders.index[header] === undefined) throw new Error("Missing required deposits header: " + header);
  });
  var existing = Object.create(null);
  var partial = Object.create(null);
  var lastRow = deposits.getLastRow();
  var templateRow = 0;
  var index = depositHeaders.index;
  if (lastRow > 1) {
    deposits.getRange(2, 1, lastRow - 1, depositHeaders.values.length).getDisplayValues().forEach(function (row, i) {
      var pi = cleanSyncValue_(row[index.stripe_payment_intent_id]);
      var id = cleanSyncValue_(row[index.deposit_id]);
      var generated = /^DEP-STRIPE-(pi_[A-Za-z0-9]+)$/.exec(id);
      if (pi && (!generated || cleanSyncValue_(row[index.deposit_amount_paid]) !== "")) {
        existing[pi] = true;
        templateRow = i + 2;
      } else if (generated && (!pi || pi === generated[1]) && !cleanSyncValue_(row[index.invoice_id]) &&
                 cleanSyncValue_(row[index.deposit_amount_paid]) === "" && !partial[generated[1]]) {
        partial[generated[1]] = i + 2;
      }
    });
  }
  var created = 0;
  var alreadyExisting = 0;
  var repaired = 0;
  var failed = 0;
  var attempted = Object.create(null);
  var timezone = ss.getSpreadsheetTimeZone();
  function sheetDate(value) {
    if (value instanceof Date) return isNaN(value.getTime()) ? "" : value;
    var valueText = cleanSyncValue_(value);
    return /^\d{4}-\d{2}-\d{2}$/.test(valueText)
      ? Utilities.parseDate(valueText, timezone, "yyyy-MM-dd") : "";
  }
  var sourceIdentityCol = sourceHeaders.index.transaction_id !== undefined
    ? sourceHeaders.index.transaction_id + 1
    : (sourceHeaders.index.invoice_id !== undefined ? sourceHeaders.index.invoice_id + 1 : 1);
  var lastSourceDataRow = getLastNonBlankRowInColumn_(source, sourceIdentityCol);
  if (lastSourceDataRow <= 1) return { created: 0, existing: 0 };
  var rows = source.getRange(2, 1, lastSourceDataRow - 1, sourceHeaders.values.length).getValues();
  rows.forEach(function (row, sourceIndex) {
      
    var item = rowToObject_(sourceHeaders.values, row);
    var purpose = cleanSyncValue_(item.payment_purpose).toLowerCase();
    var status = cleanSyncValue_(item.record_status).toLowerCase();
    var depositStatus = cleanSyncValue_(item.deposit_status).toLowerCase();
    var paymentIntent = cleanSyncValue_(item.stripe_payment_intent || item.transaction_id);
    if (purpose !== "tour_deposit" || !/^pi_[A-Za-z0-9]+$/.test(paymentIntent)) return;
    if (status && status !== "paid") return;
    if (depositStatus && depositStatus !== "available" && depositStatus !== "paid") return;
    if (existing[paymentIntent]) { alreadyExisting++; return; }
    if (attempted[paymentIntent]) return;
    attempted[paymentIntent] = true;
    var currency = cleanSyncValue_(item.currency).toUpperCase();
    var amount = parseSyncMoney_(item.amount_received || item.gross_payment_amount || 0);
    if ((currency && currency !== "USD") || amount <= 0) {
      failed++;
      console.warn("Stripe deposit staging row " + (sourceIndex + 2) + ": invalid amount or currency.");
      return;
    }
    try {
    var output = new Array(depositHeaders.values.length).fill("");
    function put(name, value) {
      if (depositHeaders.index[name] !== undefined) output[depositHeaders.index[name]] = value;
    }
    put("deposit_id", "DEP-STRIPE-" + paymentIntent);
    put("inquiry_id", cleanSyncValue_(item.inquiry_id));
    put("guest_id", cleanSyncValue_(item.guest_id));
    put("booking_status", "Deposit Paid");
    put("deposit_status", "Deposit Paid");
    put("deposit_date", sheetDate(item.date_paid));
    put("guest_first_name", cleanSyncValue_(item.guest_first_name));
    put("guest_last_name", cleanSyncValue_(item.guest_last_name));
    put("guest_email", cleanSyncValue_(item.guest_email));
    put("guest_phone", cleanSyncValue_(item.guest_phone));
    var country = cleanSyncValue_(item.home_country);
    var countryAliases = { US: "United States", AR: "Argentina", GB: "United Kingdom", CA: "Canada", AU: "Australia", NL: "Netherlands", DE: "Germany", IT: "Italy", PT: "Portugal", RO: "Romania", LU: "Luxembourg" };
    country = countryAliases[country.toUpperCase()] || country;
    put("home_country", country);
    put("party_size", cleanSyncValue_(item.party_size));
    var tourDate = sheetDate(item.tour_date);
    var balanceDueDate = "";
    if (tourDate) {
      var dateParts = Utilities.formatDate(tourDate, timezone, "yyyy-MM-dd").split("-");
      var dueDate = new Date(Date.UTC(Number(dateParts[0]), Number(dateParts[1]) - 1, Number(dateParts[2]) - 14));
      if (!isNaN(dueDate.getTime())) {
        balanceDueDate = sheetDate(dueDate.toISOString().slice(0, 10));
      }
    }
    put("tour_date", tourDate);
    put("balance_due_date", balanceDueDate);
    // Stripe's reservation_deposit is a machine value; Sheets expects the dropdown label.
    put("service_type", "Reservation Deposit");
    put("product_selected", cleanSyncValue_(item.product_selected) || "DEP001");
    put("payment_method", "Stripe");
    put("deposit_paid_to", "Stripe");
    put("tour_guide", cleanSyncValue_(item.tour_guide || item.guide_name || item.guide));
    put("receipt_link", cleanSyncValue_(item.receipt_link || item.receipt_url || item.hosted_invoice_url));
    var bookingTotal = Number(item.total_booking_price || item.booking_total || item.accepted_quote_total || 0);
    put("total_booking_price", bookingTotal > 0 ? bookingTotal : "");
    put("marketing_brand_id", cleanSyncValue_(item.marketing_brand_id || item.selling_brand) || "mbw");
    put("billing_brand_id", cleanSyncValue_(item.billing_brand_id || item.billing_brand) || "mbw");
    put("stripe_payment_intent_id", paymentIntent);
    put("deposit_amount_paid", amount);
    put("total_amount_paid", amount);
    put("is_fully_paid", "No");
    put("transfer_to_invoices", "No");
    put("source_system", "stripe_checkout");
    put("notes", "Paid Stripe tour deposit; booking total and remaining balance pending final itinerary invoice.");
    put("calendar_sync", "No");
    var repairRow = partial[paymentIntent];
    var nextRow = repairRow || deposits.getLastRow() + 1;
    if (nextRow > deposits.getMaxRows()) deposits.insertRowsAfter(deposits.getMaxRows(), 1);
    var destination = deposits.getRange(nextRow, 1, 1, output.length);
    if (templateRow && templateRow !== nextRow) {
      deposits.getRange(templateRow, 1, 1, output.length)
        .copyTo(destination, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    }
    var countryRule = deposits.getRange(nextRow, index.home_country + 1).getDataValidation();
    if (country && countryRule && !countryRule.getAllowInvalid() &&
        countryRule.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST &&
        countryRule.getCriteriaValues()[0].indexOf(country) === -1) {
      put("home_country", "");
      output[index.notes] += " Stripe country: " + country + " (not in country dropdown).";
    }
    deposits.getRange(nextRow, index.deposit_date + 1).setNumberFormat("yyyy-mm-dd");
    deposits.getRange(nextRow, index.tour_date + 1).setNumberFormat("yyyy-mm-dd");
    deposits.getRange(nextRow, index.balance_due_date + 1).setNumberFormat("yyyy-mm-dd");
    destination.setValues([output]);
    SpreadsheetApp.flush();
    existing[paymentIntent] = true;
    if (repairRow) repaired++;
    else created++;
    } catch (error) {
      failed++;
      console.warn("Stripe deposit staging row " + (sourceIndex + 2) + ": " + error.message);
    }
  });
  return { created: created, repaired: repaired, existing: alreadyExisting, failed: failed };
}
