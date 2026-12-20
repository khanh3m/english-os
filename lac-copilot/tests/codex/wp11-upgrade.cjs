'use strict';
// Use two Git snapshots, one synthetic IndexedDB factory and no browser profile.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const stores = ['sessions','events','results','notes','reviewItems','knowledge'];
const read = x => Promise.all(stores.map(s=>x.db.getAll(s)));
test('Codex: 0.3.1 to 0.4.0, preserve records and replay migration', async t=>{
  assert.ok(process.env.OLD_LAC, 'set OLD_LAC to the 0.3.1 lac-copilot directory');
  const root = path.resolve(process.env.OLD_LAC);
  assert.equal(require(path.join(root,'extension/manifest.json')).version,'0.3.1');
  assert.equal(require('../../extension/manifest.json').version,'0.4.0');
  const a = require(path.join(root,'tests/helpers/env.js')).backend();
  const bundle = require('../../../backend/tests/fixtures/synthetic-v1.2.0-export.json');
  await new a.LAC.Migrations({db:a.db}).run();
  await a.LAC.JsonExport.importText({db:a.db,text:JSON.stringify(bundle)});
  const before = await read(a);
  assert.deepEqual(before.map(rows=>rows.length),[6,19,3,1,1,2]);
  await a.db.close();
  delete globalThis.LAC;
  const b = require('../helpers/env').backend({name:a.name, factory:a.factory, local:a.storage.local});
  const migrate = async()=>assert.ok(!(await new b.LAC.Migrations({db:b.db}).run()).error);
  await migrate();
  const after = await read(b);
  t.diagnostic(stores.map((s,i)=>s+'='+after[i].length).join(' '));
  assert.deepEqual(after.slice(0,5),before.slice(0,5));
  assert.equal(after[5].length,2);
  for (const k of before[5]) {
    const upgraded = after[5].find(v=>v.knowledgeId===k.knowledgeId);
    assert.equal(upgraded.schemaVersion,'1.3.0');
    for(const field of ['fields','title','testData','tags']) assert.deepEqual(upgraded[field],k[field],field);
  }
  await migrate();
  assert.deepEqual(await read(b),after);
  await b.db.close();
});
