'use strict';
const generate=require('./generate');
const audit=require('./export');
const {backend}=require('../tests/helpers/env');
const {spawnSync}=require('node:child_process');
const {isDeepStrictEqual}=require('node:util');
const sizes=[100,1000,10000,100000,1000000];
const cap=Object.values(require('../DATA_SCHEMA.json').definitions.ExportBundle.properties.data.properties)
  .reduce((n,s)=>n+s.maxItems,0);

function mixed(n,LAC) {
  if (!sizes.includes(n)||n>cap) throw RangeError('unsupported size');
  const b=generate(Math.max(100,n*0.6),'multi-tab');
  const d=b.data;
  if (n===100) {
    d.sessions.splice(6);
    d.events=d.events.filter(e=>d.sessions.some(s=>s.sessionId===e.sessionId));
  }
  for(let i=0;i<n/10;i++) {
    const s=d.sessions[i%d.sessions.length];
    const common={createdAt:s.createdAt,updatedAt:s.updatedAt,testData:true};
    const id=k=>'00000000-0000-4000-800'+k+'-'+i.toString(16).padStart(12,'0');
    d.notes.push({...common,noteId:id(1),sessionId:s.sessionId,scope:'session',text:'synthetic'});
    d.reviewItems.push({...common,reviewItemId:s.sessionId+':'+i,sessionId:s.sessionId,status:'todo'});
    d.knowledge.push({...common,knowledgeId:id(3),type:'tip',fields:{text:'synthetic'},mastery:{level:i%6}});
    d.results.push({resultId:String(80000000+i),testId:s.testId,origin:'observed',
      firstSeenAt:s.createdAt,summary:LAC.ResultParser.notCollectedSummary(),summaryStatus:'not_collected',testData:true});
  }
  for(const name of Object.keys(d)) b.counts[name]=d[name].length;
  b.counts.testDataSessions=d.sessions.length;
  return b;
}

async function measure(n) {
  const start=performance.now();
  const {db,LAC}=backend();
  const api=LAC.JsonExport;
  const text=JSON.stringify(mixed(n,LAC));
  const t=performance.now(), b=JSON.parse(text), parsed=performance.now();
  const events=b.data.events;
  const saved=events[1].eventId;
  const valid=audit(b);
  events[1].eventId=events[0].eventId;
  const duplicate=audit(b);
  events[1].eventId=saved;
  const stamp=events[2].timestamp;
  events[2].timestamp='invalid';
  const invalid=audit(b);
  events[1].eventId=events[0].eventId;
  const both=require('./compat').inspect(b).issues;
  events[2].timestamp=stamp;
  events[1].eventId=saved;
  const checks=[!valid.length,duplicate.includes('events:duplicate'),invalid.includes('schema:format'),
    both.includes('schema:format')&&both.includes('events:duplicate')];
  const validationMs=performance.now()-parsed;
  const bytes=Buffer.byteLength(text);
  let roundTrip=valid.length?'BLOCKED: invalid generator output':'SKIPPED: exceeds 10 MiB import limit';
  if(bytes<=api.MAX_IMPORT_BYTES && !valid.length) {
    await api.importText({db,text});
    const out=await api.buildBundle({db});
    const normalize=d=>Object.entries(d).map(([k,v])=>[k,v.map(r=>{
      const {importedGlobalSeq,...rest}=r;
      return JSON.stringify(rest);
    }).sort()]);
    roundTrip=!audit(out).length && isDeepStrictEqual(normalize(b.data),normalize(out.data))?'PASS':'FAIL';
  }
  const ms=performance.now()-start;
  const errors=checks.filter(ok=>!ok).length;
  return {n,bytes,status:errors||roundTrip==='FAIL'?'FAIL':'PASS',roundTrip,ms,parseMs:parsed-t,
    validationMs,recordsPerSec:Math.round(n*1000/ms),peakMiB:process.resourceUsage().maxRSS/1024,
    accuracy:1-errors/checks.length,errorRate:errors/checks.length,valid};
}

function run(n,timeout=90000) {
  if(!sizes.includes(n)) throw RangeError('unsupported size');
  if(n>cap) return {n,status:'SKIPPED',reason:'schema maximum '+cap};
  const p=spawnSync(process.execPath,['--max-old-space-size=768',__filename,'worker',String(n)],
    {timeout,killSignal:'SIGKILL',encoding:'utf8'});
  if(p.error||p.signal) return {n,status:'BLOCKED',reason:p.error?.code||p.signal};
  if(p.status) return {n,status:'FAIL',reason:'processing failed',exit:p.status};
  return {...JSON.parse(p.stdout),timeoutMs:timeout};
}
module.exports={mixed,run,measure};
if(require.main===module) {
  const [arg,size]=process.argv.slice(2);
  if(arg==='worker') measure(Number(size)).then(r=>console.log(JSON.stringify(r))).catch(e=>{
    console.error(e.name,e.code||'processing failure');process.exitCode=1;
  });
  else {
    try {
      const rows=(arg?[Number(arg)]:sizes).map(n=>run(n));
      console.log(JSON.stringify(rows,null,2));
      process.exitCode=rows.some(r=>r.status==='FAIL')?1:rows.some(r=>r.status==='BLOCKED')?2:0;
    } catch { console.error('Use a supported stress size');process.exitCode=2; }
  }
}
