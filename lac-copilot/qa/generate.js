'use strict';
const modes = ['normal','duplicate','missing','interrupted','multi-tab','invalid-date','orphan'];
function generate(size, mode = 'normal', seed = 42) {
  if (!Number.isInteger(size) || size < 100 || size > 100000 || !modes.includes(mode) ||
      !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('invalid arguments');
  const id = n => seed.toString(16).padStart(8,'0') + '-0000-4000-8000-' + n.toString(16).padStart(12,'0');
  const schemaVersion = '1.1.0', selectorVersion = 'synthetic';
  const data = {sessions:[], events:[], results:[], notes:[], reviewItems:[], knowledge:[]};
  const start = Date.UTC(2026,0,1) + seed;
  const count = Math.floor(size / 10);
  for (let i=0; i<count; i++) {
    const tabs = mode === 'multi-tab' ? 2 : 1;
    const createdAt = start + Math.floor(i/tabs)*20000;
    const tabId = i%tabs + 1;
    const sessionId = id(i+1), testId = String(i+1);
    const interrupted = mode === 'interrupted';
    const n = i === count-1 ? 9 + size%10 : 9;
    const duration = (n-1)*1000;
    const time = {wallClockMs:duration, visibleMs:duration, hiddenMs:0, interactionMs:0,
      audioMs:0, idleMs:0, estimatedFocusedMs:duration, suspendedMs:0,
      visibleIntervals:[[createdAt,createdAt+duration]], focusIntervals:[[createdAt,createdAt+duration]]};
    data.sessions.push({sessionId, testId, kind:'EXAM', startKind:'NEW', schemaVersion,
      status:interrupted?'INTERRUPTED':'ENDED', createdAt, updatedAt:createdAt+duration,
      endedAt:createdAt+duration, tabIds:[tabId], testData:true, time, nextSequence:n+1, eventCount:n});
    for (let j=0;j<n;j++) {
      const globalSeq = data.events.length+1, eventId = id(count+globalSeq), ts = createdAt+1000*j;
      const eventType = !j ? 'PAGE_ENTERED' : j===n-1 && !interrupted ? 'PAGE_LEFT' : 'PART_CHANGED';
      data.events.push({eventId,sessionId,sequence:j+1,globalSeq,schemaVersion,selectorVersion,
        eventType,timestamp:new Date(ts).toISOString(),ts,testId,resultId:null,payload:{},
        syncStatus:'pending',idempotencyKey:eventId,testData:true});
    }
  }
  if (mode==='multi-tab') {
    data.events.sort((a,b)=>a.ts-b.ts);
    data.events.forEach((event,index)=>{event.globalSeq=index+1;});
  }
  const [a,b] = data.events;
  if (mode==='duplicate') b.eventId=a.eventId;
  if (mode==='missing') delete a.timestamp;
  if (mode==='invalid-date') a.timestamp='2026-02-30T00:00:00Z';
  if (mode==='orphan') a.sessionId=id(0);
  const counts = Object.fromEntries(Object.entries(data).map(([k,v])=>[k,v.length]));
  counts.testDataSessions=count;
  return {format:'lac-copilot-export',schemaVersion,extensionVersion:'0.1.1',selectorVersion,
    exportedAt:new Date(start+count*20000).toISOString(),exportPurpose:'test_and_backup',
    includesTestData:true,settings:null,counts,data};
}
module.exports = generate;
if (require.main===module) {
  const [size,mode,seed] = process.argv.slice(2);
  try {
    if (process.argv.length>5 || seed==='') throw Error();
    console.log(JSON.stringify(generate(Number(size),mode,seed===undefined?42:Number(seed))));
  } catch {
    console.error('node qa/generate.js 100..100000 ['+modes.join('|')+'] [seed: uint32]');
    process.exitCode=2;
  }
}
