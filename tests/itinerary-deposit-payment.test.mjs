import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../admin/itinerary-generator/index.html',import.meta.url),'utf8');
function source(name){const start=html.indexOf('function '+name+'(');assert.ok(start>=0,name);const indent=html.slice(html.lastIndexOf('\n',start)+1,start);const end=html.indexOf('\n'+indent+'function ',start+1);return html.slice(start,end<0?undefined:end)}

test('guest itinerary deposit produces an exact remaining balance',()=>{
  const c={itineraryStage:data=>data.itineraryStage,billableGuestItems:(data,items)=>items,groupTotal:items=>items.reduce((sum,item)=>sum+item.quantity*item.unitPrice,0)};vm.createContext(c);vm.runInContext(source('totals'),c);
  const result=c.totals({itineraryStage:'deposit_received',depositReceivedAmount:100,discount:-25,items:[{quantity:2,unitPrice:125},{quantity:1,unitPrice:180}]});
  assert.deepEqual(JSON.parse(JSON.stringify(result)),{subtotal:430,adjustment:-25,total:405,received:100,balance:305});
  assert.equal(c.totals({...result,itineraryStage:'paid_in_full',items:[{quantity:1,unitPrice:405}],discount:0}).balance,0);
});

test('itinerary generator loads shared assets from the admin host root and fails visibly',()=>{
  assert.match(html,/<script src="\/assets\/js\/communication-library\.js\?v=20261106-custom-tour-images"><\/script>/);
  assert.match(html,/<link rel="stylesheet" href="\/assets\/css\/communication-brand\.css\?v=20261105-1">/);
  assert.doesNotMatch(html,/src="\/admin\/assets\/js\/communication-library\.js/);
  assert.match(html,/if\(!communications\)/);
  assert.match(html,/Itinerary tools could not load\./);
});

test('money fields require direct text entry rather than native number spinners',()=>{
  assert.match(html,/id="discount" type="text" inputmode="decimal"/);
  assert.match(html,/data-money-input data-field="unitPrice"/);
  assert.doesNotMatch(html,/type="number"[^>]*data-field="unitPrice"/);
});

test('saved itinerary retains deposit evidence and balance copy in both languages',()=>{
  for(const field of ['depositReceivedAmount','depositReceivedDate','depositReceivedMethod','depositReceivedReference']) assert.match(html,new RegExp(field));
  for(const text of ['Deposit received','Balance due','Depósito recibido','Saldo pendiente']) assert.ok(html.includes(text),text);
  assert.match(html,/prior_payment_amount:data\.depositPaid/);
  assert.match(html,/paymentStatus === 'paid' \? 'paid_in_full' : savedStage \|\|/);
});

test('confirmed itinerary replaces legacy proposal copy and uses a structured receipt card',()=>{
  assert.ok(html.includes('We received your deposit. The services, dates, and remaining balance are summarized below.'));
  assert.ok(html.includes('Hemos recibido su depósito. A continuación encontrará los servicios, las fechas y el saldo pendiente.'));
  assert.ok(html.includes('Thank you for choosing Mindo Bird Watching. Below is your proposed itinerary.'));
  assert.match(html,/function effectiveOpening\(data\)/);
  assert.match(html,/class="paymentReceipt"/);
  assert.match(html,/class="paymentReceiptItem"/);
  assert.match(html,/\.guestHeroImage\{[^}]*aspect-ratio:16\/7;[^}]*object-fit:cover/);
});

test('confirmed layout removes duplicate dates and redundant deposit messaging',()=>{
  assert.match(html,/stripSubjectDates\(data\.tripTitle \|\| c\.defaultTitle\)/);
  assert.ok(html.includes("paymentTitle:'DEPOSIT RECEIVED'"));
  assert.ok(html.includes("paymentText:'Your deposit has been applied to this reservation.\\nThe remaining balance is shown below.'"));
  assert.match(html,/data\.pricingNote && stage !== 'deposit_received'/);
  assert.match(html,/class="nextStepsCard\$\{stage === 'deposit_received' \? ' confirmedNextSteps' : ''\}"/);
  assert.match(html,/function multilineHtml\(value\)/);
});

test('confirmed itinerary uses a first-name greeting, full guest field, and non-repetitive receipt copy',()=>{
  assert.ok(html.includes("opening:'We received your deposit. The services, dates, and remaining balance are summarized below.'"));
  assert.ok(html.includes("closing:'We look forward to welcoming you.\\nSee you soon!'"));
  assert.match(html,/\$\{escapeHtml\(c\.hi\)\} \$\{escapeHtml\(guestFirstName\(data\.guestName\) \|\| c\.guest\)\}/);
  assert.match(html,/const guestName = data\.guestName \|\|/);
  assert.match(html,/const greetingName = guestFirstName\(data\.guestName\)/);
  assert.match(html,/const crmFullName = matchingCrmRecord\?\.full_name/);
  assert.match(html,/function effectiveClosing\(data\)/);
  assert.match(html,/Pay the US\$\$\{amount\} deposit to secure your reservation\./);
  assert.match(html,/Pague el depósito de US\$\$\{amount\} para confirmar su reserva\./);
  assert.match(html,/depositReceivedBox/);
  assert.match(html,/\.paymentReceiptItem\{[^}]*text-align:center/);
});

test('secure deposit is optional on a proposal and suppressed after payment', () => {
  const c = { URL, itineraryStage: data => data.itineraryStage };
  vm.createContext(c);
  for (const name of ['validHttpsUrl', 'validDepositUrl', 'canOfferDeposit', 'itineraryDepositUrl']) vm.runInContext(source(name), c);
  const depositLink = 'https://mbw-shop-api.thecloudforestretreat.workers.dev/deposits/start?token=test';
  for (const itineraryStage of ['preliminary', 'approved_pending']) {
    assert.equal(c.itineraryDepositUrl({ itineraryStage, depositLink }), depositLink);
    assert.equal(c.itineraryDepositUrl({ itineraryStage, depositLink, showDeposit:false }), '');
    assert.equal(c.itineraryDepositUrl({ itineraryStage }), '');
    assert.equal(c.itineraryDepositUrl({ itineraryStage, depositLink: 'https://example.com' }), '');
  }
  for (const itineraryStage of ['deposit_received', 'paid_in_full']) {
    assert.equal(c.itineraryDepositUrl({ itineraryStage, depositLink }), '');
  }
});

test('pre-send review uses guest totals, accepts zero, and warns about repeated services', () => {
  const c = {
    billableGuestItems: (data, items) => items.filter(item => !item.guestDirect),
    timelineGuestItems: (data, items) => items,
    itineraryStage: data => data.itineraryStage,
    itineraryDepositUrl: data => data.depositLink,
    productDisplayName: item => item.name,
  };
  vm.createContext(c);
  for (const name of ['groupTotal', 'totals', 'preSendReview']) vm.runInContext(source(name), c);
  const birding = { name: 'Birding', date: '2027-01-26', quantity: 2, unitPrice: 75 };
  const data = { itineraryStage: 'preliminary', depositLink: 'test', depositAmount: 100, items: [
    birding, { ...birding, unitPrice: 0 }, { name: 'Hotel', guestDirect: true },
  ] };
  let result = c.preSendReview(data);
  assert.equal(result.total, 150);
  assert.equal(result.balance, 50);
  assert.equal(result.errors.length, 0);
  assert.match(result.warnings[0], /Birding/);
  assert.equal(result.rows[0].time, '');
  assert.equal(result.rows[2].amount, null);

  result = c.preSendReview({ ...data, depositAmount: 500, items: [birding, { name: 'Night Walk', unitPrice: '' }] });
  assert.match(result.errors[0], /Night Walk/);
  assert.match(result.errors[1], /exceeds the balance/);
  assert.equal(result.warnings.length, 0);
});
