'use strict';
const {backend,page,EXAM_DET}=require('../tests/helpers/env');
const generate=require('./generate');
const {isDeepStrictEqual}=require('node:util');
const scenarios=('normal short long interrupted reload browser-restart extension-restart tabs overlap idle visibility duplicate reordered missing invalid delayed submit result unmatched no-result roundtrip storage').split(' ');

async function replay(name,seed=42) {
  if(!scenarios.includes(name)) throw RangeError('unknown scenario');
  const input=generate(100,'multi-tab',seed).data;
  let b=backend();
  const {now,LAC}=b, T=LAC.TimeAccumulator;
  const start=new Date(2026,0,1,10).getTime()+seed%100000;
  now.set(start);
  const timeline=[];
  const expected={},actual={};
  function check(key,want,got){expected[key]=want;actual[key]=got;}
  let index=0,instance=0;
  function open(tab=1,result=false) {
    return page(LAC,now,{tabId:tab,instanceId:input.sessions[instance++].sessionId,
      pageType:result?LAC.Constants.PageType.RESULT:LAC.Constants.PageType.EXAM_PRACTICE,
      detection:EXAM_DET,resultId:result?'50000001':null});
  }
  const accepted=new Set();
  async function send(events,tabId=1,rejected=0) {
    for(const e of events) if(!e.fixed) {
      e.eventId=input.events[index++].eventId;
      Object.defineProperty(e,'fixed',{value:true});
    }
    timeline.push({at:now()-start,tabId,batch:structuredClone(events)});
    const r=await b.tracker.ingest(events,{tabId});
    check('rejected'+timeline.length,rejected,r.rejected.length);
    for(const id of r.accepted) accepted.add(id);
    return r;
  }
  const p=open(), mk=(type,payload)=>p.mk(type,payload);
  if(name!=='unmatched') await send([p.enter()]);
  const duration=({short:500,long:7200000,idle:400000})[name]||12000+seed%500;
  const timer=new T({startTs:start,visible:true});
  timer.interaction(start);
  if(name==='visibility') {
    timer.setVisible(false,start+1000);
    timer.setVisible(true,start+3000);
    now.add(1000);await send([mk('PAGE_HIDDEN')]);now.add(2000);await send([mk('PAGE_VISIBLE')]);
  }
  for(let t=60000;t<(name==='idle'?350000:duration);t+=60000) timer.advance(start+t);
  if(name==='idle') timer.interaction(start+350000);
  now.set(start+duration);
  const time=timer.snapshot(now());
  check('visibleMs',duration-(name==='visibility'?2000:0),time.visibleMs);
  if(name==='idle') check('idleMs',20000,time.idleMs);
  const part=()=>mk('PART_CHANGED',{toPart:'Part 5'});
  const leave=()=>mk('PAGE_LEFT',{reason:'pagehide',time});
  switch(name) {
    case 'tabs': case 'overlap': {
      const q=open(2);
      const offset=name==='tabs'?duration:1000;
      now.set(start+offset);
      await send([q.enter()],2);
      const t=new T({startTs:now(),visible:true});
      now.set(start+duration);await send([leave()]);now.set(start+offset+duration);
      const second=t.snapshot(now());
      await send([q.mk('PAGE_LEFT',{reason:'pagehide',time:second})],2);
      check('unionMs',duration+offset,T.total(T.union([time.visibleIntervals,second.visibleIntervals])));
      break;
    }
    case 'reload': case 'browser-restart':
      await send([leave()]);
      if(name==='browser-restart') b=backend({factory:b.factory,name:b.name,now});
      now.add(1000);
      await send([open().enter('reload')]);break;
    case 'extension-restart':
      b=backend({factory:b.factory,name:b.name,now});await send([part()]);break;
    case 'duplicate': {
      const e=part();await send([e]);check('duplicates',1,(await send([e])).duplicates.length);break;
    }
    case 'reordered': {
      const a=part(),c=mk('PAGE_HIDDEN');await send([c,a]);
      const events=(await b.queue.all()).sort((x,y)=>x.sequence-y.sequence);
      check('ordered',['PART_CHANGED','PAGE_HIDDEN'],events.slice(-2).map(e=>e.eventType));break;
    }
    case 'missing':part();await send([part()]);break;
    case 'invalid':await send([{...part(),ts:'invalid'}],1,1);break;
    case 'delayed': {
      const e=part();now.add(30000);await send([e]);break;
    }
    case 'submit':case 'result':case 'unmatched':case 'no-result': {
      const intent={intentId:'i1'};
      if(name!=='unmatched'){
        const events=[mk('SUBMIT_INTENT',intent)];
        if(name==='submit') events.push(mk('SUBMIT_INTENT',intent));
        await send([...events,mk('SUBMIT_NAVIGATION',intent),leave()]);
      }
      if(name!=='no-result') {
        now.add(2000);
        await send([open(1,true).enter('navigate',{referrerFromExam:name!=='unmatched'})]);
        if(name==='result') await send([open(1,true).enter()]);
      }
      check('submissions',Number(['submit','result'].includes(name)),
        (await b.queue.all()).filter(e=>e.eventType==='EXAM_SUBMITTED').length);
      break;
    }
    case 'storage': {
      const write=b.db.write, e=part();
      b.db.write=async()=>{throw Error('simulated write failure');};
      let failed=false;
      try {await send([e]);} catch(err){failed=err.message==='simulated write failure';}
      finally {b.db.write=write;}
      check('writeFailed',true,failed);
      check('partialWrite',false,!!await b.queue.has(e.eventId));
      await send([e]);break;
    }
    case 'interrupted':await send([leave()]);now.add(1000);await send([open().enter()]);break;
    default:await send([part(),leave()]);
  }
  if(name==='tabs'||name==='overlap') {
    const saved=LAC.Views.learningTime(await b.db.getAll('sessions'),now());
    check('storedUnionMs',expected.unionMs,saved.uniqueVisibleMs);
  }
  const data=async()=> (await LAC.JsonExport.buildBundle({db:b.db})).data;
  const d=await data(), ids=new Set(d.sessions.map(s=>s.sessionId));
  check('exams',name==='unmatched'?0:['tabs','overlap','interrupted'].includes(name)?2:1,
    d.sessions.filter(s=>s.kind==='EXAM').length);
  if(name==='interrupted') check('interrupted',true,d.sessions.some(s=>s.status==='INTERRUPTED'));
  check('results',['submit','result','unmatched'].includes(name)?1:0,d.results.length);
  check('orphans',0,d.events.filter(e=>!ids.has(e.sessionId)).length);
  check('retainedOnce',true,[...accepted].every(id=>d.events.filter(e=>e.eventId===id).length===1));
  if(name==='roundtrip') {
    const text=JSON.stringify(await LAC.JsonExport.buildBundle({db:b.db}));
    b=backend();
    await LAC.JsonExport.importText({db:b.db,text});
    check('restored',d.events.map(e=>e.eventId),(await data()).events.map(e=>e.eventId));
  }
  return {name,seed,status:isDeepStrictEqual(expected,actual)?'PASS':'FAIL',expected,actual,timeline};
}
module.exports={scenarios,replay};
if(require.main===module) (async()=>{
  const [, ,scenario,arg='42']=process.argv;
  for(const name of scenario?[scenario]:scenarios){
    const r=await replay(name,Number(arg));
    console.log(JSON.stringify(scenario||r.status==='FAIL'?r:{name,status:r.status,seed:r.seed}));
    if(r.status==='FAIL') process.exitCode=1;
  }
})().catch(e=>{console.error(e.name,e.code||'replay failed',e.stack.split('\n')[1]);process.exitCode=1;});
