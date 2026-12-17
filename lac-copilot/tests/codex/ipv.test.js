'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {scan}=require('../../qa/privacy');
const {compare,inspect}=require('../../qa/compat');
const audit=require('../../qa/export');
const generate=require('../../qa/generate');

test('unique sequence across different sessions; gaps allowed',()=>{
  const b=generate(100);
  b.data.events[10].globalSeq=1000;
  assert.deepEqual(audit(b),[]);
  b.data.events[10].globalSeq=b.data.events[0].globalSeq;
  assert.ok(audit(b).includes('events:duplicate-globalSeq'));
});

test('report actual source and local contract separately',()=>{
  for(const v of ['1.1','1.2']){
    const b=generate(100);
    b.schemaVersion=v+'.0';
    const r=inspect(b);
    assert.equal(r.source,'lac-'+v);
    assert.ok(require('../../DATA_SCHEMA.json').$id.includes(r.target.slice(4)+'.0/'));
  }
  assert.ok(inspect({...generate(100),schemaVersion:'2.0.0'}).issues.includes('UNVERIFIED:version'));
});

test('integer, nullable union and multipleOf',()=>{
  assert.equal(compare({oneOf:[{type:'string'}]},{oneOf:[{type:'number'}]}).status,'UNVERIFIED');
  const num={type:'number'};
  assert.deepEqual(compare({type:['integer','null']},{type:['number','null']}).issues,[]);
  assert.ok(compare(num,{type:'integer'}).issues.length);
  const step=n=>({...num,multipleOf:n});
  assert.ok(compare(num,step(2)).issues.length);
  assert.ok(compare(step(2),step(3)).issues.length);
  assert.deepEqual(compare(step(0.3),step(0.1)).issues,[]);
  assert.deepEqual(compare({type:'integer'},step(0.5)).issues,[]);
  assert.ok(compare(num,{...num,exclusiveMinimum:1}).issues[0].startsWith('UNVERIFIED'));
});

test('synthetic API key headers and educational labels',()=>{
  for(const k of ['X-API-Key','x_api_key','X-Api-Key'])
    assert.deepEqual(scan({headers:{[k]:'synthetic'}}),['token']);
  assert.deepEqual(scan('X-API-Key: synthetic'),['token']);
  assert.deepEqual(scan({message:'email: disabled',text:'Token: definition'}),[]);
  assert.ok(scan({token:'definition'}).length);
  assert.ok(scan({text:'Token: abc0123456789'}).length);
  assert.ok(scan({message:'email: qa@example.invalid'}).length);
});
