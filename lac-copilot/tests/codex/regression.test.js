'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { backend } = require('../helpers/env');
const audit = require('../../qa/export');
const sample = require('../fixtures/sample-import-39997781.json');
const Time = require('../../extension/src/shared/timeAccumulator');

test('current and legacy fixtures are self-contained', () => {
  for (const b of [sample, require('../fixtures/legacy-v0.1.0-export.json')])
    assert.deepEqual(audit(b), []);
});

for (const [label, mutate, issue] of [
  ['count drift', b => b.counts.events++, 'events:count'],
  ['duplicate', b => b.data.events.push(b.data.events[0]), 'events:duplicate'],
  ['missing parent', b => b.data.sessions.length = 0, 'events:orphan'],
  ['invalid calendar date', b => b.exportedAt = '2026-02-30T12:00:00Z', 'schema:format'],
  ['unexpected private field', b => b.data.events[0].cookie = 'SECRET', 'schema:additionalProperties'],
  ['test flag mismatch', b => b.data.sessions[0].testData = true, 'sessions:test-count'],
]) {
  test(label, () => {
    const b = structuredClone(sample);
    mutate(b);
    const issues = audit(b);
    assert.ok(issues.includes(issue), JSON.stringify(issues));
    assert.ok(!JSON.stringify(issues).includes('SECRET'));
  });
}

test('re-import preserves records, filtered export excludes flagged rows', async () => {
  const { db, LAC } = backend();
  const api = LAC.JsonExport;
  const text = JSON.stringify(sample);
  await api.importText({ db, text });
  const first = await api.buildBundle({ db, now: 0 });
  assert.equal(first.data.events.length, sample.data.events.length);
  assert.ok(first.counts.testDataSessions > 0);
  await api.importText({ db, text });
  assert.deepEqual(await api.buildBundle({ db, now: 0 }), first);
  for (const b of [first, await api.buildBundle({ db, includeTestData: false })])
    assert.deepEqual(audit(b), []);
});

test('interval union matches discrete clock across 300 generated multi-tab cases', () => {
  let seed = 42;
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % 100;
  for (let i = 0; i < 300; i++) {
    const tabs = Array.from({length: 3}, () => Array.from({length: 5}, () => [next(), next()]));
    const covered = new Set();
    for (const [a,b] of tabs.flat()) for (let t = Math.max(10,a); t < Math.min(85,b); t++) covered.add(t);
    assert.equal(Time.total(Time.union(tabs), 10, 85), covered.size, 'case ' + i);
  }
});

test('manifest retains local-only extension page policy and limited origins', () => {
  const m = require('../../extension/manifest.json');
  assert.deepEqual([...m.permissions].sort(), ['sidePanel', 'storage']);
  for (const k of ['optional_permissions','host_permissions','optional_host_permissions'])
    assert.deepEqual(m[k] ?? [], []);
  assert.match(m.content_security_policy.extension_pages, /(?:^|;)\s*connect-src 'none'\s*(?:;|$)/);
  assert.deepEqual(m.content_scripts.flatMap(s => s.matches).sort(),
    ['https://study4.com/tests/*','https://www.study4.com/tests/*']);
});
