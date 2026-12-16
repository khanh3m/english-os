'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const generate = require('../../qa/generate');
const {inspect,compare} = require('../../qa/compat');
const audit = require('../../qa/export');

test('seed, exact count including remainder, and test flags',()=>{
  const a=generate(107);
  assert.deepEqual(a,generate(107,'normal',42));
  assert.notDeepEqual(a,generate(107,'normal',1));
  const records=Object.values(a.data).flat();
  assert.equal(records.length,107);
  assert.ok(records.every(r=>r.testData));
  assert.deepEqual(audit(a),[]);
});

test('boundary and invalid arguments',()=>{
  for (const n of [99,100001,100.5,NaN]) assert.throws(()=>generate(n),RangeError);
  assert.throws(()=>generate(100,'unknown'),RangeError);
  assert.throws(()=>generate(100,'normal',-1),RangeError);
});

test('100k records serialize, parse and satisfy current contract',()=>{
  const b=JSON.parse(JSON.stringify(generate(100000)));
  assert.equal(b.data.events.length+b.data.sessions.length,100000);
  assert.deepEqual(inspect(b).issues,[]);
});

test('interrupted sessions omit exit events',()=>{
  const b=generate(100,'interrupted');
  assert.ok(b.data.sessions.every(s=>s.status==='INTERRUPTED'));
  assert.ok(!b.data.events.some(e=>e.eventType==='PAGE_LEFT'));
  assert.deepEqual(audit(b),[]);
});

test('simultaneous distinct tabs',()=>{
  const b=generate(100,'multi-tab');
  const [a,c]=b.data.sessions;
  assert.ok(b.data.events.every((e,i,list)=>e.globalSeq===i+1 && (!i||e.ts>=list[i-1].ts)));
  assert.notEqual(a.tabIds[0],c.tabIds[0]);
  assert.equal(a.createdAt,c.createdAt);
  assert.deepEqual(audit(b),[]);
});

for(const [mode,issue] of Object.entries({duplicate:'events:duplicate',missing:'schema:required',
  orphan:'events:orphan','invalid-date':'schema:format'})) {
  test(mode,()=>assert.ok(inspect(generate(100,mode)).issues.includes(issue)));
}

test('legacy and current data vs v3.6 tuple profile',()=>{
  const bank={demo:true,vocabulary:[['word','meaning','example','source','status']],grammar:[],tips:[],errors:[]};
  assert.deepEqual(inspect(bank,'os-3.6').issues,[]);
  assert.ok(inspect(bank).issues.includes('loss:vocabulary'));
  bank.vocabulary[0].pop();
  assert.ok(inspect(bank,'os-3.6').issues.includes('breaking:tuple:vocabulary'));
  assert.ok(inspect(generate(100),'os-3.6').issues.includes('loss:events'));
  assert.deepEqual(inspect(require('../fixtures/legacy-v0.1.0-export.json')).issues,[]);
});

test('nested schema narrowing and removal, no input mutation',()=>{
  const before={type:'object',properties:{data:{type:'array',items:{type:'string',maxLength:50}},id:{type:'string'}}};
  const after=structuredClone(before);
  delete after.properties.id;
  after.required=['data'];
  after.properties.data.items.maxLength=20;
  assert.deepEqual(compare(before,after).issues.sort(),['loss:$.id','maxLength:$.data[]','required:$.data']);
  assert.deepEqual(compare(before,before).issues,[]);
  assert.equal(before.properties.data.items.maxLength,50);
  assert.throws(()=>compare({},{}));
});

test('CLI errors do not echo private data',()=>{
  for(const args of [['compat.js','data','-'],['generate.js','90']]) {
    const p=spawnSync(process.execPath,[path.resolve(__dirname,'../../qa',args[0]),...args.slice(1)],
      {input:'private-example',encoding:'utf8'});
    assert.equal(p.status,2);
    assert.ok(!p.stderr.includes('private-example'));
  }
});
