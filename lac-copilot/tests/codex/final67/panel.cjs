'use strict';
// Run in a fresh synthetic extension profile. Observe actual outgoing export options.
const {launch}=require('../../helpers/e2e.js');
async function run() {
 const b=await launch({deviceScaleFactor:1});
 try {
  await b.reset();await b.consent();
  const p=await b.openPanel(null,{width:400,height:900});
  const change=()=>b.swEval(t=>chrome.runtime.sendMessage({type:t,tabId:null}).catch(()=>{}),'LAC_STATE_CHANGED');
  const select=async view=>{
   await p.click('.tab[data-view="'+view+'"]');
   await p.waitForTimeout(700);
  };
  for(let round=0;round<=5;round++) {
   for(const view of ['data','settings','knowledge']) {
    await select(view);
    const loc=view==='data'?p.locator('#view-data label').filter({hasText:'Kèm dữ liệu thử nghiệm'}).locator('input'):p.locator(view==='settings'?'#cloud-url':'#k-search');
    const input=view==='settings'?'https://example.invalid':'sample'+round;
    if(view==='data') await loc.uncheck(); else await loc.fill(input);
    await p.waitForTimeout(500);
    await loc.focus();
    await loc.evaluate(el=>{window.__original=el;if(el.type!=='checkbox')el.setSelectionRange(2,4)});
    if(round)await change();
    await p.waitForTimeout(1250);
    const r=await loc.evaluate(el=>({replaced:window.__original!==el,focused:document.activeElement===el,value:el.type==='checkbox'?el.checked:el.value,range:[el.selectionStart,el.selectionEnd]}));
    if(view==='data'){
     await p.evaluate(()=>{
      if(!window.__observed){
       const send=chrome.runtime.sendMessage.bind(chrome.runtime);
       chrome.runtime.sendMessage=(m,...args)=>{if(Object.hasOwn(m,'includeTestData'))window.__include=m.includeTestData;return send(m,...args)};
       window.__observed=true;
      }
      window.__include=null;
     });
     const download=p.waitForEvent('download');
     await p.getByRole('button',{name:'Xuất JSON',exact:true}).click();
     const file=await download;
     await file.delete();
     r.includeTestData=await p.evaluate(()=>window.__include);
    }
    const ok=view==='data'?r.value===false&&r.includeTestData===false:r.value===input&&r.focused&&String(r.range)==='2,4';
    console.log(JSON.stringify({round,view,...r,ok}));
    if(!ok)process.exitCode=1;
   }
  }
 } finally {await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=2});
