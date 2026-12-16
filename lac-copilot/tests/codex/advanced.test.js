'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {scenarios,replay}=require('../../qa/replay');
const {scan,release,probe}=require('../../qa/privacy');
const {compare,fixture,rules}=require('../../qa/dom');
const {run,measure}=require('../../qa/stress');

for(const name of scenarios) test('replay '+name,async()=>{
  const r=await replay(name,19);
  assert.deepEqual(r.actual,r.expected);
});
test('repeatable timeline and invalid input',async()=>{
  const timeline=async seed=>(await replay('reordered',seed)).timeline;
  assert.deepEqual(await timeline(7),await timeline(7));
  assert.notDeepEqual(await timeline(7),await timeline(8));
  await assert.rejects(replay('unknown'));
  await assert.rejects(replay('tabs',-1));
});

test('mixed round trip and mutation controls',async()=>{
  const r=await measure(100);
  assert.equal(r.accuracy,1);
  assert.equal(r.roundTrip,'PASS');
});
test('stress limits',()=>{
  assert.throws(()=>run(-1));
  assert.equal(run(1000000).status,'SKIPPED');
  assert.equal(run(100,1).status,'BLOCKED');
});

const bad={cookies:'cookie',sessionToken:'token',access_token:'token',apiKey:'token',
  authorization:'auth',password:'auth',email:'identity',study4UserId:'identity',
  privateMetadata:'metadata',questionText:'exam',transcript:'exam',correctAnswer:'exam'};
for(const surface of ['export','diagnostics','logs','error','session','report','release'])
  test('synthetic privacy matrix '+surface,()=>{
    for(const [key,kind] of Object.entries(bad)){
      const marker='QA_CANARY';
      const data=surface==='error'?new Error(key+'='+marker):{[surface]:[{[key]:marker}]};
      assert.deepEqual(scan(data),[kind]);
    }
    assert.ok(scan({[surface]:'https://example.invalid/?access_token=synthetic'}).includes('url'));
    assert.deepEqual(scan({[surface]:{sessionId:'allowed',testId:'12',answeredCount:1}}),[]);
  });
test('no sensitive values in findings; depth bound',()=>{
  assert.deepEqual(scan('demo@example.invalid'),['identity']);
  assert.deepEqual(scan('Bearer synthetic'),['auth']);
  const a={};a.self=a;
  assert.throws(()=>scan(a),RangeError);
  assert.throws(()=>release('other'));
});
test('production probes report categories only',async()=>{
  const r=await probe();
  for(const key of ['install','source','session','export']) assert.deepEqual(r.checks[key],[]);
  assert.ok(!JSON.stringify(r).includes('@'));
  assert.equal(r.status,r.checks.diagnostic.length?'REVIEW':'PASS');
});

test('fixture comparison and route filters',()=>{
  const a=fixture('exam-practice.html');
  assert.deepEqual(compare(a,a,'exam').changes,[]);
  const diff=compare(a,fixture('exam-missing-selectors.html'),'exam');
  assert.ok(diff.changes.some(x=>x.key==='exam.questionWrapper'&&x.type==='missing-required'));
  assert.ok(rules('review').every(r=>r.key.startsWith('review.')));
  assert.throws(()=>fixture('../other.html'));
  assert.throws(()=>rules('invalid'));
});
test('synthetic changes and invalid syntax',()=>{
  const a={name:'a',html:'<p id="a" class="old"></p>'};
  const b={name:'b',html:'<div><p id="a" class="new"></p><p id="a"></p></div>'};
  const changes=compare(a,b,'exam',['#a','.old','.new','['].map(selector=>({selector,unique:true}))).changes;
  for(const type of ['added','removed','attributes','hierarchy','duplicate-id','ambiguous','invalid-selector','count-change'])
    assert.ok(changes.some(x=>x.type===type),type);
});
