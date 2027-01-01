import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequestDelete } from '../functions/api/attribution/session.js';

const migration = readFileSync(new URL('../db/migrations/20270101_attribution_relationship_indexes.sql', import.meta.url), 'utf8');
const firstId = 'qa_v_' + 'a'.repeat(32);
const testId = 'qa_s_' + 'b'.repeat(32);
const fixture = () => ({
  request: new Request('https://mindobirdwatching.com/api/attribution/session', {
    method: 'DELETE', headers: {origin: 'https://mindobirdwatching.com','content-type': 'application/json'},
    body: JSON.stringify({visitor_id: firstId, session_id:testId, purge_fixture:true})
  })
});

function store(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE visitors(visitor_id TEXT PRIMARY KEY);
    CREATE TABLE sessions(session_id TEXT PRIMARY KEY, visitor_id TEXT NOT NULL REFERENCES visitors ON DELETE CASCADE);
    CREATE INDEX session_visitor ON sessions(visitor_id);
    CREATE TABLE contact_intents(contact_intent_id TEXT PRIMARY KEY,
      visitor_id TEXT NOT NULL REFERENCES visitors ON DELETE CASCADE, session_id TEXT NOT NULL REFERENCES sessions ON DELETE CASCADE);
    CREATE INDEX contact_session ON contact_intents(session_id);
    CREATE TABLE crm_contacts(inquiry_id TEXT PRIMARY KEY, visitor_id TEXT REFERENCES visitors ON DELETE SET NULL,
      session_id TEXT REFERENCES sessions ON DELETE SET NULL, contact_intent_id TEXT REFERENCES contact_intents ON DELETE SET NULL);
    CREATE TABLE attribution_events(event_id TEXT PRIMARY KEY, event_source TEXT,
      visitor_id TEXT REFERENCES visitors ON DELETE SET NULL, session_id TEXT REFERENCES sessions ON DELETE SET NULL);
    CREATE INDEX journey_only ON attribution_events(session_id,visitor_id) WHERE event_source='website_journey';
  `);
  const reads=[],purges=[];
  const driver={
    prepare(query) {
      return {bind(...args) {
        return {query,args,first: () => {
          reads.push(query);
          return db.prepare(query).get(...args);
        }};
      }};
    },
    batch(stmts) {
      db.exec('BEGIN');
      try {
        for(const {query,args} of stmts){
          purges.push([query,args]);
          db.prepare(query).run(...args);
        }
        db.exec('COMMIT');
      }catch(err){db.exec('ROLLBACK');throw err;}
    }
  };
  return {db,reads,purges,driver};
}
test('no cleanup scan for an absent or mismatched QA pair',async t=>{
  const {db,reads,purges,driver}=store(t);
  db.prepare('INSERT INTO visitors VALUES (?)').run(firstId);
  db.prepare('INSERT INTO sessions VALUES (?, ?)').run('different',firstId);
  let response=await onRequestDelete({...fixture(),env:{MBW_ATTRIBUTION_DB:driver}});
  assert.equal(response.status,200);
  assert.equal(purges.length,0);
  assert.equal(reads.length,1);
  assert.ok(db.prepare('SELECT 1 FROM sessions WHERE session_id=?').get('different'));
});
test('cleanup uses indexed lookups and leaves other journeys and contact records intact',async t=>{
  const {db,reads,purges,driver}=store(t);
  db.exec(migration);
  db.exec(migration);
  for(const [v,s,id] of [[firstId,testId,'qa'],['v_live','s_live','live']]){
    db.prepare('INSERT INTO visitors VALUES (?)').run(v);
    db.prepare('INSERT INTO sessions VALUES (?,?)').run(s,v);
    db.prepare('INSERT INTO attribution_events VALUES (?,?,?,?)').run(id,'website_journey',v,s);
  }
  db.exec("INSERT INTO contact_intents VALUES ('ci_keep','v_live','s_live');INSERT INTO crm_contacts VALUES ('inq_keep','v_live','s_live','ci_keep')");
  const response=await onRequestDelete({...fixture(),env:{MBW_ATTRIBUTION_DB:driver}});
  assert.equal(response.status,200);
  assert.equal(purges.length,3);
  for(const [query,args] of purges){
    const details=db.prepare('EXPLAIN QUERY PLAN '+query).all(...args).map(x=>x.detail);
    assert.ok(details.every(detail=>!detail.startsWith('SCAN ')),details.join(', '));
    assert.ok(details.some(detail=>detail.startsWith('SEARCH ')));
  }
  for(const table of ['sessions','visitors','attribution_events','contact_intents','crm_contacts']){
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n,1);
  }
  assert.equal(db.prepare('SELECT visitor_id FROM crm_contacts').get().visitor_id,'v_live');
  assert.equal(db.prepare('SELECT session_id FROM attribution_events').get().session_id,'s_live');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  await onRequestDelete({...fixture(),env:{MBW_ATTRIBUTION_DB:driver}});
  assert.equal(purges.length,3);
  assert.equal(reads.length,2);
});
