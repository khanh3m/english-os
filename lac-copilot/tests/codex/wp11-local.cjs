'use strict';
// Node >= 20. Only synthetic records in a fresh fake IndexedDB for every case.
const test = require('node:test');
const assert = require('node:assert/strict');
const { backend } = require('../helpers/env');
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
async function fixture(n) {
  const src = backend();
  const { knowledgeId } = await src.tracker.saveKnowledge({
    type: 'vocabulary', fields: { term: 'synthetic', meaning: 'tổng hợp' }
  });
  const b = await src.LAC.JsonExport.buildBundle({
    db: src.db, settings: src.LAC.Constants.DEFAULT_SETTINGS, selectorVersion: 'qa'
  });
  b.data.reviewLog = Array.from({length:n}, (_,i) => ({
    reviewId:id(i+1), knowledgeId, kind:'graded', grade:'good', status:null,
    reviewedAt:1800000000000+i, createdAt:1800000000000+i, installId:id(0),
    clientSeq:i+1, effectiveAt:null, clockSkew:false, schemaVersion:'1.3.0', testData:false
  }));
  b.counts.reviewLog = n;
  return b;
}
const send = (x,b) => x.LAC.JsonExport.importText({db:x.db,text:JSON.stringify(b)});
test('Codex: orphan or test review must roll back the whole import',async()=>{
  for (const change of [{knowledgeId:id(999)}, {testData:true}]) {
    const x=backend(), b=await fixture(3);
    Object.assign(b.data.reviewLog[2],change);
    await assert.rejects(send(x,b),{code:change.testData?'review_test_data_mismatch':'orphan_review_log'});
    for(const store of ['knowledge','reviewLog']) assert.equal((await x.db.getAll(store)).length,0);
  }
});
test('Codex: valid limit, replay and duplicate file',async()=>{
  const x=backend(), b=await fixture(10000);
  await send(x,b);
  await send(x,b);
  assert.equal((await x.db.getAll('reviewLog')).length,10000);
  assert.equal((await x.db.getAll('knowledge'))[0].srs.intervalDays,3650);
});
test('Codex: import must respect WP1 per-item review limit',async t=>{
  const x=backend(), b=await fixture(10001);
  t.diagnostic('bytes='+Buffer.byteLength(JSON.stringify(b)));
  try { await send(x,b); } catch (e) { t.diagnostic('import rejected: '+e.code); if(!e.code)throw e; }
  const count=(await x.db.getAll('reviewLog')).length;
  t.diagnostic('stored='+count);
  assert.ok(count<=10000,'WP1_REPORT: maximum 10000 reviews per item');
});
test('Codex E4: five good reviews plus orphan, then corrected backup',async()=>{
  const x=backend(), b=await fixture(6);
  b.data.reviewLog[5].knowledgeId=id(888);
  await assert.rejects(send(x,b),{code:'orphan_review_log'});
  for(const store of ['knowledge','reviewLog']) assert.equal((await x.db.getAll(store)).length,0);
  b.data.reviewLog.pop();
  b.counts.reviewLog=5;
  await send(x,b);
  const [k]=await x.db.getAll('knowledge');
  assert.deepEqual([k.learningStatus,k.mastery.level,k.mastery.reviewCount,k.srs.intervalDays],['mastered',5,5,50]);
});
