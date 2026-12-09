import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const itinerary = read('../admin/itinerary-generator/index.html');
const email = read('../admin/custom-email-generator/index.html');
const hero = vm.createContext({});
vm.runInContext(itinerary.slice(itinerary.indexOf('const HERO_IMAGES'), itinerary.indexOf('const DEPOSIT_LINK')), hero);

test('automatic hero handles birding, bear products, mixed itineraries and manual choices', () => {
  assert.equal(hero.automaticItineraryHero([{type:'Birdwatching'}]), 'birding');
  assert.equal(hero.automaticItineraryHero([{type:'Birdwatching'}, {productPreset:'OSO002 - Bear'}]), 'spectacled-bear');
  assert.equal(hero.automaticItineraryHero([{name:'Oso de anteojos'}]), 'spectacled-bear');
  assert.equal(hero.automaticItineraryHero([{type:'Transportation'}]), 'cock-of-the-rock');
  assert.equal(hero.itineraryHeroChoice({heroImageMode:'auto',heroImage:'birding'}), 'auto');
  assert.equal(hero.itineraryHeroChoice({heroImage:'hummingbird'}), 'hummingbird');
  for (const key of ['birding','spectacled-bear']) {
    const file = new URL(hero.heroImageUrl(key)).pathname;
    assert.ok(fs.statSync(new URL('../admin' + file, import.meta.url)).size > 0);
  }
});

test('breakfast and lunch move across adjacent sections without losing other selections', () => {
  const blocks = [
    {id:'tour-andean',group:'tours'},
    {id:'meal-breakfast',group:'planning'},
    {id:'meal-lunch',group:'planning'},
    {id:'night-walk',group:'activities'}
  ];
  const state = {selected:new Set(blocks.map(block=>block.id)), order:blocks.map(block=>block.id)};
  let saved;
  const scope = vm.createContext({state, getCatalog:()=>({blocks}), blockPriority:()=>99,
    saveOrder:()=>{saved=Array.from(state.order);}, renderSelectedSummary(){}, updateEmail(){}});
  vm.runInContext(email.slice(email.indexOf('function moveSection'),email.indexOf('function moveGroup')) +
    email.slice(email.indexOf('function orderSelectedBlocks'),email.indexOf('function blockPriority')), scope);
  scope.moveSection('meal-breakfast',-1);
  scope.moveSection('meal-lunch',1);
  assert.deepEqual(saved,['meal-breakfast','tour-andean','night-walk','meal-lunch']);
  assert.deepEqual(Array.from(scope.orderSelectedBlocks(blocks),block=>block.id),saved);
  scope.moveSection('meal-breakfast',-1);
  assert.deepEqual(Array.from(state.order),saved);
});

test('both generator inline scripts parse', () => {
  for (const html of [email,itinerary]) {
    for (const [,script] of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) new vm.Script(script);
  }
});

test('tour meal defaults respect manual choices and restrict lunch to the full-day tour', () => {
  const state = {selected:new Set(), order:[], mealChoices:{}};
  const start = email.indexOf('function applyTourMealDefaults()');
  const end = email.indexOf('function renderBlockToggle(', start);
  const context = vm.createContext({state, insertInRecommendedPosition(id){
    if(!state.order.includes(id)) state.order.push(id);
  }});
  vm.runInContext(email.slice(start,end), context);
  for(const [tours, expected] of [
    [['tour-andean'], ['meal-breakfast']],
    [['tour-full-day'], ['meal-breakfast','meal-lunch']],
    [['tour-andean','tour-full-day'], ['meal-breakfast']],
    [[], []]
  ]){
    state.selected = new Set(tours);
    state.order = [...tours];
    context.applyTourMealDefaults();
    assert.deepEqual([...state.selected].filter(id=>id.startsWith('meal-')),expected);
  }
  state.mealChoices = {'meal-breakfast':false, 'meal-lunch':true};
  for(const [tours, expected] of [
    [['tour-andean','tour-full-day'], ['meal-lunch']],
    [['tour-andean'], []],
    [['tour-full-day'], ['meal-lunch']]
  ]){
    state.selected = new Set(tours);
    context.applyTourMealDefaults();
    assert.deepEqual([...state.selected].filter(id=>id.startsWith('meal-')),expected);
  }
});
