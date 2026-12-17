'use strict';
const fs = require('node:fs');
const Ajv = require('ajv');
const ajv = new Ajv({ strict: false, ownProperties: true });
ajv.addFormat('date-time', s => {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/i.test(s)) return false;
  const date = s.slice(0, 10);
  return Number(s.slice(11, 13)) < 24 && Number.isFinite(Date.parse(s)) && new Date(date).toISOString().startsWith(date);
});
const validate = ajv.compile(require('../DATA_SCHEMA.json'));
const keys = {
  sessions: 'sessionId', events: 'eventId', results: 'resultId',
  notes: 'noteId', reviewItems: 'reviewItemId', knowledge: 'knowledgeId'
};

// Standalone backups only. Never echo IDs, text, payloads or unknown property names.
function audit(bundle) {
  if (!validate(bundle)) return ['schema:' + validate.errors[0].keyword];
  const { data, counts } = bundle;
  const issues = new Set();
  const seq = new Set();
  for (const event of data.events) {
    if (seq.has(event.globalSeq)) issues.add('events:duplicate-globalSeq');
    seq.add(event.globalSeq);
  }
  const sessions = new Set(data.sessions.map(s => s.sessionId));
  for (const [name, key] of Object.entries(keys)) {
    const rows = data[name];
    if (counts[name] !== rows.length) issues.add(name + ':count');
    if (!bundle.includesTestData && rows.some(r => r.testData)) issues.add(name + ':unexpected-test-data');
    const ids = new Set();
    for (const row of rows) {
      if (ids.has(row[key])) issues.add(name + ':duplicate');
      ids.add(row[key]);
      if (row.sessionId != null && !sessions.has(row.sessionId)) issues.add(name + ':orphan');
      if (name === 'results' && row.reviewSessionIds?.some(id => !sessions.has(id)))
        issues.add('results:review-orphan');
    }
  }
  if (bundle.includesTestData && counts.testDataSessions !== data.sessions.filter(s => s.testData).length)
    issues.add('sessions:test-count');
  return [...issues];
}

module.exports = audit;
if (require.main === module) {
  try {
    const issues = audit(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
    console.log(JSON.stringify({ ok: !issues.length, issues }));
    process.exitCode = issues.length ? 1 : 0;
  } catch (err) {
    console.error(err instanceof SyntaxError ? 'Invalid JSON' : 'Cannot read or inspect export');
    process.exitCode = 2;
  }
}
