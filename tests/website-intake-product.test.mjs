import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {activityChoices,productForFormChoice} from '../functions/_shared/activity-choices.js';

const book=fs.readFileSync(new URL('../functions/api/book-tour/index.js',import.meta.url),'utf8');
const start=book.indexOf('    function canonicalRequestFields(');
const end=book.indexOf('\n    }',start)+6;
const parse=new Function('activityChoices','productForFormChoice',book.slice(start,end)+'\nreturn canonicalRequestFields;')(activityChoices,productForFormChoice);

test('book tour links only explicit activities and preserves add-ons separately',()=>{
  const result=parse(new URLSearchParams({preferred_tour_type:'Activity',activity_choice:'Waterfall Tour',tour_add_ons:'Night Walk | Transportation | Other: Orchid Garden Tour | Other: no canyoning',number_of_guests:'3'}));
  const items=JSON.parse(result.tour_items_json);
  assert.deepEqual(items.map(i=>i.product_selected),['MBW013','MBW016','','ACT009','']);
  assert.equal(items[2].service_type,'Transportation');
  assert.equal(result.product_selected,'MBW013');
});
test('broad birding choices remain unassigned and a named tour links directly',()=>{
  assert.equal(parse(new URLSearchParams({preferred_tour_type:'Custom / Private Tour'})).product_selected,'');
  assert.equal(parse(new URLSearchParams({preferred_tour_type:'Jewels of the Morning Forest'})).product_selected,'MBW004');
  assert.equal(productForFormChoice('Custom'),'');
});

test('explicit half-day birding preference fills the request without choosing a catalog product',()=>{
  const result=parse(new URLSearchParams({preferred_tour_type:'Custom / Private Tour',message_questions:'I want a bird tour with toucans. Looking for half day.'}));
  assert.equal(result.service_type,'Birdwatching');
  assert.equal(result.duration_preference,'Half Day');
  assert.equal(result.product_selected,'');
});
