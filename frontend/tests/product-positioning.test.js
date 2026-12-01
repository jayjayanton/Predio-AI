import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const entry = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const methodology = readFileSync(new URL('../../docs/ARCHITECTURAL_ANALYSIS_METHODOLOGY.md', import.meta.url), 'utf8');

test('search and sharing describe the Quito parcel and footprint study', () => {
  const { document } = new JSDOM(entry).window;
  const title = document.querySelector('meta[property="og:title"]').content;
  assert.equal(document.title, title);
  assert.match(title, /predio.*Quito/i);
  for (const selector of ['meta[name="description"]', 'meta[property="og:description"]']) {
    const description = document.querySelector(selector).content;
    assert.match(description, /huella/i);
    assert.match(description, /IRM/);
  }
});
test('methodology still preserves human review and safe measurement boundaries', () => {
  for (const phrase of ['automatic_costs=False','determine_safety=False','decide_coverage=False','calculate_indemnity=False','invalidate_dependent_results']) {
    assert.ok(methodology.includes(phrase),'Missing methodology guardrail: '+phrase);
  }
});
