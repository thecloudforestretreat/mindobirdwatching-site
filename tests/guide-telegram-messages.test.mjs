import assert from "node:assert/strict";
import test from "node:test";
import { guestChecklistMessages, guideReceiptMessage } from "../n8n/guide_telegram_messages.mjs";

const receipt = {tour_date:"2099-12-30", species_count:300, recap_id:"recap_qa_fixture"};
const checklist = {
  guideName:"Test <Guide>", bookingReference:"TEST-INTERNAL", tourType:"full_day", routeName:"Test & route",
  species:Array.from({length:300},(_,i)=>({
    englishName:"Species "+String(i+1).padStart(3,"0")+" & "+"a".repeat(105),
    spanishName:"Ave "+"b".repeat(112), quantity:2, seen_or_heard:"heard",
  })),
};

test("complete guest copy splits long checklists without leaking internal details", () => {
  const parts = guestChecklistMessages(checklist,receipt);
  assert.ok(parts.length>1);
  assert.ok(parts.every(text=>text.length<4096&&text.includes("#MBWFullDay")&&text.includes("<pre>")));
  assert.match(parts[0],/Test &amp; route/);
  assert.match(parts[0],/heard \/ oída/);
  assert.doesNotMatch(parts.join("\n"),/TEST-INTERNAL|recap_qa_fixture|Test &lt;Guide/);
  const numbers = parts.flatMap(text=>text.split("\n").map(s=>/^(\d+)\. /.exec(s)?.[1]).filter(Boolean).map(Number));
  assert.deepEqual(numbers,Array.from({length:300},(_,i)=>i+1));
});

test("half-day copy remains separate from the Spanish guide confirmation", () => {
  const report = {...checklist,tourType:"half_day",species:checklist.species.slice(0,1)};
  const verified = {...receipt,species_count:1};
  assert.match(guestChecklistMessages(report,verified)[0],/#MBWHalfDay/);
  assert.deepEqual(guestChecklistMessages(report,receipt),[]);
  const confirmation=guideReceiptMessage(report,verified);
  assert.match(confirmation,/<pre>Hola, Test &lt;Guide&gt;/);
  assert.match(confirmation,/Fecha del tour: 2099-12-30\nEspecies registradas: 1\nReferencia: recap_qa_fixture/);
  assert.doesNotMatch(confirmation,/Species 001/);
});
