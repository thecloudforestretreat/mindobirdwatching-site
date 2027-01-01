import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { patchJanuaryInstagramReach } from '../n8n/january-instagram-reach.mjs';

const patches = JSON.parse(fs.readFileSync(new URL('../n8n/social-performance-patches.json', import.meta.url)));
const workflow = process.env.MBW_ANALYTICS_QA_EXPORT ? JSON.parse(fs.readFileSync(process.env.MBW_ANALYTICS_QA_EXPORT)) : null;
const nodeName = '[REPORT] Build Dashboard Payload';
const original = workflow?.nodes.find(node => node.name === nodeName).parameters.jsCode ?? patches['1aXsKx5WtUiHdEVC'][nodeName].jsCode;

test('January Instagram reels persist only measured reach at both post ages', () => {
  const patched = patchJanuaryInstagramReach(original);
  assert.equal(patchJanuaryInstagramReach(patched), patched);
  const buildReport = new Function('$', '$getWorkflowStaticData', 'Date', patched);
  const id = '12345678901234567';
  const publishedAt = '2027-01-02T00:05:00.000Z';
  const record = { id: 'first', title: 'January Test', type: 'reel', cohort: 'current', published_date: '2027-01-02',
    scheduled_date: '2027-01-01', instagram_post_id: id };
  const oldValue = { published_at: publishedAt, value: 999 };
  const state = { timing_24h_samples_v1: { 'Instagram|first': oldValue }, timing_v2_samples: { 'Instagram|first': oldValue } };

  function collect(at, reach) {
    const FakeDate = class extends Date {
      constructor(...values) { super(...(values.length ? values : [at])); }
      static now() { return Date.parse(at); }
    };
    const insights = [{ name: 'views', values: [{ value: 500 }] }];
    if (reach !== undefined) insights.push({ name: 'reach', total_value: { value: reach } });
    const input = {
      '[CORE] Prepare Batch Queries': { period: '90d', previous_start_date: '2026-07-01', start_date: '2026-10-01', records: [record] },
      '[META] Instagram Batch Insights': { [id]: { id, timestamp: publishedAt, insights: { data: insights } } },
      '[META] Instagram Media Library': { data: [{ id, timestamp: publishedAt }] },
      '[META] Load Page Access': { id: '753092067877601' }
    };
    const selector = name => ({ first: () => ({ json: input[name] || {} }), all: () => input[name] ? [{ json: input[name] }] : [] });
    return buildReport(selector, () => state, FakeDate)[0].json.post_results.find(post => post.platform === 'Instagram');
  }

  assert.equal(collect('2027-01-02T23:35:00Z', 12).normalized_24h_total, null);
  assert.equal(collect('2027-01-03T00:35:00Z').normalized_24h_total, null);
  const day = collect('2027-01-03T01:35:00Z', 0);
  assert.equal(day.published_date, '2027-01-01');
  assert.equal(day.normalized_24h_total, 0);
  assert.equal(day.measurement_captures.hours_24, '2027-01-03T01:35:00.000Z');
  assert.equal(collect('2027-01-09T00:35:00Z').normalized_7d_total, null);
  const week = collect('2027-01-09T01:35:00Z', 192);
  assert.equal(week.normalized_7d_total, 192);
  assert.equal(week.measurement_captures.days_7, '2027-01-09T01:35:00.000Z');
  const later = collect('2027-01-19T01:35:00Z');
  assert.equal(later.normalized_24h_total, 0);
  assert.equal(later.normalized_7d_total, 192);
  assert.equal(later.result_metric, 'Reach');
});
