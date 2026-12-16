const incoming = $input.first().json || {};
const raw = incoming.body?.payload;

if (typeof raw !== 'string' || !raw || raw.length > 16000) {
  throw new Error('A form payload up to 16 KB is required.');
}

let body;
try {
  body = JSON.parse(raw);
} catch {
  throw new Error('Invalid JSON in form payload.');
}

const allowed = new Set([
  'list_inquiries',
  'list_interactions',
  'list_assignments',
  'list_providers',
  'list_bookings',
  'list_payments',
  'list_accounting_deposits',
  'list_supplier_commitments',
  'upsert_supplier_commitment',
  'update_inquiry',
  'create_interaction',
  'update_assignment',
]);

const action = String(body?.action || '').trim();
const amazonCreate = ['create_guest_and_inquiry', 'create_returning_inquiry'].includes(action);
if (amazonCreate) {
  const row = body.record;
  const ref = row?.source_record_id || '';
  const validReference = /^ETA-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(ref);
  if (!validReference || body.request_id !== ref.slice(4) || row.inquiry_id !== 'INQ-' + ref ||
      row.source_type !== 'amazon_referral' || row.marketing_brand_id !== 'experience-the-amazon' ||
      row.service_type !== 'Custom' || row.status !== 'new' || row.quote_status !== 'not_sent' ||
      row.payment_status !== 'unpaid' || !row.guest_id || row.guest_id !== body.guest_row?.guest_id ||
      (action === 'create_guest_and_inquiry' && row.guest_id !== 'G-' + ref)) {
    throw new Error('Invalid Amazon referral backfill.');
  }
  return [{ json: { payload: JSON.stringify({ ...body, inquiry_row: row }), action } }];
}
if (!allowed.has(action)) {
  throw new Error('Unsupported mobile action: ' + (action || 'missing'));
}

return [{ json: { payload: raw, action } }];
