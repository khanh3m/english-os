'use strict';
const {launch,URL}=require('../../helpers/e2e.js');
const assert=require('node:assert/strict');
(async()=>{
 const b=await launch({deviceScaleFactor:1});
 try{
  await b.reset(); await b.consent();
  const exam=await b.openStudy4(URL.practice);
  const p=await b.openPanel(exam._lacTabId,{width:400,height:1000});
  const field=p.locator('#view-now textarea[aria-label="Ghi chú cá nhân"]');
  await field.waitFor();
  const sid=(await b.all('sessions')).find(s=>s.kind==='EXAM').sessionId;
  let expected='';
  for(let i=0;i<=5;i++){
   if(i){
    for(const v of ['data','knowledge','settings','now']){
     await p.click('.tab[data-view="'+v+'"]');
     await p.waitForTimeout(400);
    }
    assert.equal(await field.inputValue(),expected);
   }
   await field.press('Control+End');
   await field.pressSequentially('step'+i);
   expected=(expected+'step'+i).trim();
   await p.waitForTimeout(1600);
   await p.getByText(/Đã lưu lúc/).first().waitFor();
   const rows=(await b.all('notes')).filter(n=>n.sessionId===sid);
   console.log(JSON.stringify({i,count:rows.length,text:rows.map(n=>n.text)}));
   assert.deepEqual(rows.map(n=>n.text),[expected]);
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
