'use strict';
const { performance } = require('node:perf_hooks');
const audit = require('./export');
const Time = require('../extension/src/shared/timeAccumulator');
const fixture = require('../tests/fixtures/sample-import-39997781.json');

function measure(name, fn) {
  for (let i = 0; i < 10; i++) fn();
  const samples = Array.from({length: 60}, () => {
    const start = performance.now();
    fn();
    return performance.now() - start;
  }).sort((a,b) => a-b);
  const percentile = q => +samples[Math.ceil(q * samples.length) - 1].toFixed(3);
  return { name, medianMs: percentile(.5), p95Ms: percentile(.95) };
}

const results = [];
for (const n of [100, 1000, 10000]) {
  const tabs = Array.from({length: 4}, (_, tab) =>
    Array.from({length: n / 4}, (_, i) => [i * 100 + tab, i * 100 + 50 + tab]));
  results.push(measure('union-' + n, () => {
    if (Time.total(Time.union(tabs)) !== 53 * n / 4) throw Error('invalid union');
  }));
}
for (const n of [7, 700]) {
  const b = structuredClone(fixture);
  b.data.events = Array.from({length:n}, (_, i) => ({
    ...fixture.data.events[i % 7], globalSeq: i + 1,
    eventId: '00000000-0000-4000-8000-' + String(i).padStart(12,'0')
  }));
  b.counts.events = n;
  const text = JSON.stringify(b);
  results.push(measure('parse-audit-' + n, () => {
    const issues = audit(JSON.parse(text));
    if (issues.length) throw Error(issues.join(', '));
  }));
}
console.log(JSON.stringify({ node: process.version, platform: process.platform, arch: process.arch,
  peakRSSMiB:process.resourceUsage().maxRSS/1024, warmup:10, samples:60, results }, null, 2));
