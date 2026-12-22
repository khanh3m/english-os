'use strict';
// Real worker broadcast, wait for the status chip to be redrawn. No clock or data-service mocks.
const {launch,URL}=require('../../helpers/e2e.js');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
(async()=>{
 const b=await launch({deviceScaleFactor:1});
 try {
  await b.reset();await b.consent();
  const exam=await b.openStudy4(URL.practice);
  const p=await b.openPanel(exam._lacTabId,{width:400,height:1000});
  await p.waitForSelector('#view-now textarea');
  const sid=(await b.all('sessions')).find(s=>s.kind==='EXAM').sessionId;
  const flag=await p.evaluate(sessionId=>chrome.runtime.sendMessage({type:'LAC_FLAG_TEST_DATA',data:{sessionId,testData:true}}),sid);
  assert.equal(flag.ok,true);
  await p.waitForTimeout(1000);
  for(let i=0;i<=(process.env.QA_TIMER?1:5);i++){
   for(const v of ['settings','knowledge','data']){
    await p.click('.tab[data-view="'+v+'"]');
    await p.waitForTimeout(600);
    const x=v==='data'?p.locator('#view-data label').filter({hasText:'Kèm dữ liệu thử nghiệm'}).locator('input'):p.locator(v==='settings'?'#cloud-url':'#k-search');
    const text=v==='settings'?'https://draft.invalid':'filter'+i;
    if(v==='data')await x.uncheck();else await x.fill(text);
    await p.waitForTimeout(650);
    await x.focus();
    await x.evaluate(el=>{
     if(el.type!=='checkbox')el.setSelectionRange(1,3);
     el.blur();window.beforeReload=el;
     window.redrawn=false;
     const obs=new MutationObserver(()=>{window.redrawn=true;obs.disconnect()});
     obs.observe(document.querySelector('#statusChip'),{childList:true,attributes:true});
    });
    if(i){
     if(!process.env.QA_TIMER)await b.swEval(()=>chrome.runtime.sendMessage({type:'LAC_STATE_CHANGED',tabId:null}).catch(()=>{}));
     await p.waitForFunction(()=>window.redrawn,null,{timeout:process.env.QA_TIMER?35000:5000});
    }else await p.waitForTimeout(500);
    const r=await x.evaluate(el=>({reloaded:window.redrawn,replaced:el!==window.beforeReload,focused:el===document.activeElement,value:el.type==='checkbox'?el.checked:el.value,selection:[el.selectionStart,el.selectionEnd]}));
    if(v==='data'){
     const download=p.waitForEvent('download');
     await p.getByRole('button',{name:'Xuất JSON',exact:true}).click();
     const f=await download;
     const json=JSON.parse(await fs.readFile(await f.path(),'utf8'));
     r.flaggedSessionIncluded=json.data.sessions.some(s=>s.sessionId===sid&&s.testData);
     await f.delete();
    }
    const ok=v==='data'?!r.value&&!r.flaggedSessionIncluded:r.value===text;
    console.log(JSON.stringify({i,v,...r,ok}));
    if(!ok)process.exitCode=1;
   }
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=2});
