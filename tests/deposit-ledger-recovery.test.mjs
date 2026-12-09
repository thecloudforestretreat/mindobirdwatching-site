import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../deployment/multi-invoice-ledger/stripe-deposit-ledger-hotfix.gs', import.meta.url), 'utf8');
const headers = 'deposit_id inquiry_id guest_id booking_status deposit_status deposit_date tour_date balance_due_date guest_first_name guest_last_name guest_email guest_phone home_country party_size service_type product_selected tour_guide payment_method deposit_paid_to stripe_payment_intent_id invoice_id total_booking_price deposit_amount_paid additional_amount_paid total_amount_paid percent_paid balance_remaining is_fully_paid transfer_to_invoices source_system notes calendar_sync marketing_brand_id billing_brand_id'.split(' ');
const stageHeaders = 'stripe_payment_intent transaction_id payment_purpose record_status deposit_status date_paid tour_date service_type product_selected amount_received currency home_country inquiry_id'.split(' ');
const stage = (pi, extra = {}) => ({ stripe_payment_intent: pi, transaction_id: pi, payment_purpose: 'tour_deposit', record_status: 'paid', deposit_status: 'available', date_paid: '2026-12-08', tour_date: '2027-01-31', service_type: 'reservation_deposit', product_selected: 'DEP001', amount_received: 100, currency: 'USD', ...extra });
const row = (h, o) => h.map(k => o[k] ?? '');
const col = k => headers.indexOf(k);

function fixture(inputs, { existing = [], breakOnce = '' } = {}) {
  const rows = [headers, ...existing.map(o => row(headers, o))];
  let threw = false;
  const rule = { getAllowInvalid: () => false, getCriteriaType: () => 'list', getCriteriaValues: () => [['United States']] };
  const dep = {
    getLastRow: () => rows.length, getMaxRows: () => 992,
    getRange(r, c, height = 1, width = 1) {
      return {
        copyTo() {}, setNumberFormat() {},
        getDataValidation: () => c === col('home_country') + 1 ? rule : null,
        getDisplayValues: () => rows.slice(r - 1, r - 1 + height).map(a => a.slice(c - 1, c - 1 + width)),
        setValues([values]) {
          assert.equal(values[col('service_type')], 'Reservation Deposit');
          if (!threw && values[0] === 'DEP-STRIPE-' + breakOnce) {
            threw = true;
            rows[r - 1] = values.slice(0, 14); // Sheets may persist a prefix despite a rejection.
            throw Error('fixture write rejected');
          }
          rows[r - 1] = Array.from(values);
        },
      };
    },
  };
  const s = { getRange: () => ({ getValues: () => inputs.map(o => row(stageHeaders, o)) }) };
  const context = {
    Date, console: { warn() {} },
    MBW_SYNC_DEPOSITS_SHEET: 'deposits',
    cleanSyncValue_: x => x == null ? '' : String(x).trim(),
    parseSyncMoney_: x => Number(String(x).replace(/[$,]/g, '')) || 0,
    rowToObject_: (h, values) => Object.fromEntries(h.map((k, i) => [k, values[i]])),
    SpreadsheetApp: { CopyPasteType: { PASTE_FORMAT: 'style' }, DataValidationCriteria: { VALUE_IN_LIST: 'list' }, flush() {} },
    Utilities: { parseDate: v => new Date(v + 'T00:00:00Z'), formatDate: d => d.toISOString().slice(0, 10) },
  };
  runInNewContext(source, context);
  context.requireSyncSheet_ = () => dep;
  context.getUniqueHeaders_ = sheet => {
    const values = sheet === dep ? headers : stageHeaders;
    return { values, index: Object.fromEntries(values.map((h, i) => [h, i])) };
  };
  context.getLastNonBlankRowInColumn_ = () => inputs.length + 1;
  return { rows, sync: () => JSON.parse(JSON.stringify(context.syncUnrecordedStripeDepositsUnlocked_({ getSpreadsheetTimeZone: () => 'America/Guayaquil' }, s))) };
}

test('repairs one incomplete row, posts the next paid deposit, and replays without new rows', () => {
  const f = fixture([stage('pi_First', { home_country: 'US' }), stage('pi_Second', { home_country: 'AR' }), stage('pi_Invoice', { payment_purpose: 'tour_invoice', amount_received: 450 })], {
    existing: [{ deposit_id: 'DEP-STRIPE-pi_First', inquiry_id: 'test' }, { deposit_id: 'DEP-STRIPE-pi_First' }],
  });
  assert.deepEqual(f.sync(), { created: 1, repaired: 1, existing: 0, failed: 0 });
  assert.equal(f.rows[1][col('stripe_payment_intent_id')], 'pi_First');
  assert.equal(f.rows[1][col('home_country')], 'United States');
  assert.equal(f.rows[1][col('balance_due_date')].toISOString().slice(0, 10), '2027-01-17');
  assert.equal(f.rows[3][col('stripe_payment_intent_id')], 'pi_Second');
  assert.equal(f.rows[3][col('home_country')], '');
  assert.match(f.rows[3][col('notes')], /Stripe country: Argentina/);
  assert.deepEqual(f.sync(), { created: 0, repaired: 0, existing: 2, failed: 0 });
  assert.equal(f.rows.length, 4);
});

test('a failed prefix write is isolated, retries the same row, and ignores unpaid and non-USD data', () => {
  const f = fixture([stage('pi_First'), stage('pi_Second'), stage('pi_NotPaid', { record_status: 'open' }), stage('pi_EUR', { currency: 'EUR' })], { breakOnce: 'pi_First' });
  assert.deepEqual(f.sync(), { created: 1, repaired: 0, existing: 0, failed: 2 });
  assert.deepEqual(f.sync(), { created: 0, repaired: 1, existing: 1, failed: 1 });
  assert.deepEqual(f.rows.slice(1).map(r => r[col('stripe_payment_intent_id')]), ['pi_First', 'pi_Second']);
});
