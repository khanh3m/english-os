'use strict';
// Unsaved synthetic canaries only. No real auth request.
const {launch}=require('../../helpers/e2e.js');
const assert=require('node:assert/strict');
(async()=>{
 const b=await launch({deviceScaleFactor:1});
 try{
  await b.reset();await b.consent();
  const p=await b.openPanel(null,{width:420,height:1000});
  const logs=[];
  p.context().on('console',m=>logs.push(m.text()));
  const tab=v=>p.click('.tab[data-view="'+v+'"]');
  const key='sb_publishable_FR_DRAFT_77290131', email='fr-canary-882@example.test',otp='932641';
  const check=async phase=>{
   const stores=await b.swEval(async()=>{
    const data=[];
    for(const name of ['local','session','sync'])if(chrome.storage[name])data.push(await chrome.storage[name].get(null));
    for(const info of await indexedDB.databases()){
     const db=await new Promise((ok,no)=>{const q=indexedDB.open(info.name);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
     for(const s of db.objectStoreNames)data.push(await new Promise((ok,no)=>{const q=db.transaction(s).objectStore(s).getAll();q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)}));
     db.close();
    }
    return JSON.stringify(data);
   });
   const web=await p.evaluate(()=>JSON.stringify([{...localStorage},{...sessionStorage}]));
   const diagnostics = p.locator('#diag-section');
   if (!(await diagnostics.evaluate(el => el.open))) await diagnostics.locator('summary').click();
   await p.getByRole('button',{name:'Báo cáo chẩn đoán'}).click();
   const report = diagnostics.locator('pre.json:not([hidden])');
   await report.waitFor();
   const diagnosticText = await report.innerText();
   assert.ok(diagnosticText.trim().length > 2);
   const hits=[stores,web,diagnosticText,logs.join('\n')].map(x=>[key,email,otp].some(v=>x.includes(v)));
   console.log(JSON.stringify({phase,hits}));
   assert.deepEqual(hits,[false,false,false,false]);
  };
  await tab('settings');
  await p.fill('#cloud-url','https://fr.invalid');
  await p.fill('#cloud-key',key);
  await tab('knowledge');await tab('settings');
  await p.locator('#cloud-key').blur();
  await p.waitForTimeout(32000);
  assert.equal(await p.inputValue('#cloud-key'),key);
  await check('key-after-32s');
  await p.click('#cloud-cancel');
  await p.evaluate(()=>{
   const orig=chrome.runtime.sendMessage.bind(chrome.runtime);
   chrome.runtime.sendMessage=async(m,...args)=>{
    if(m.type==='LAC_CLOUD_REQUEST_OTP')return {ok:true,emailMasked:'f***@example.test'};
    const r=await orig(m,...args);
    if(m.type==='LAC_CLOUD_STATUS'&&r.ok)Object.assign(r.status,{configured:true,permission:true,supabaseUrl:'https://fr.invalid',state:'signed_out',account:null});
    return r;
   };
  });
  await b.swEval(()=>chrome.runtime.sendMessage({type:'LAC_STATE_CHANGED',tabId:null}).catch(()=>{}));
  await p.fill('#cloud-email',email);
  await p.click('#cloud-send-otp');
  await p.fill('#cloud-otp',otp);
  await tab('data');await tab('settings');
  await p.waitForTimeout(32000);
  assert.equal(await p.inputValue('#cloud-otp'),otp);
  await check('otp-after-32s');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
