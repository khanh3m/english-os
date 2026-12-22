// Browser-level tests with a local synthetic API, independent of the OTP tests.
import {chromium} from 'playwright';
import {startFrontend} from '../../../../backend/scripts/serve-frontend.mjs';
const server=await startFrontend({port:8789});
const browser=await chromium.launch();
try{
 const pg=await browser.newPage({timezoneId:'America/Los_Angeles'});
 await pg.route('**/*',r=>r.request().url().startsWith(server.url+'/')?r.continue():r.abort());
 await pg.goto(server.url+'/v3.8');
 const records=await pg.evaluate(async()=>{
  const list=[],check=(id,ok,detail)=>list.push({id,ok:!!ok,detail});
  check('performance',typeof performance==='object'&&Number.isFinite(performance.now()));
  for(const [date,mon,first] of [['2027-01-01','2026-12-28','2027-01-01'],['2028-02-29','2028-02-28','2028-02-01'],['2028-12-31','2028-12-25','2028-12-01']]){
   check('period '+date,v38WeekStart(date)===mon&&v38MonthStart(date)===first&&v38RowFor([{week_start:'2020-01-01'}],'week_start',mon)===null);
  }
  for(const [tz,day,clock] of [['Pacific/Kiritimati','01/01/2027','01:45'],['Asia/Ho_Chi_Minh','31/12/2026','18:45'],['Asia/Kathmandu','31/12/2026','17:30']]){
   const ms=Date.UTC(2026,11,31,11,45);
   v38SetTz(tz);
   check('local day '+tz,v38Day(ms)===day&&v38Clock(ms)===clock,[v38Day(ms),v38Clock(ms)]);
  }
  const div=document.createElement('div');
  div.innerHTML=v38Bars([{label:'A & B',v:'bad number'},{label:'sample',v:Infinity}],'qa','count');
  check('nonfinite chart',!/(NaN|Infinity|bad number)/.test(div.innerHTML)&&div.querySelectorAll('rect').length===2);
  for(let i=0;i<5;i++){
   const account=id=>{EOSC.st.session={userId:id};EOSC.st.cache={};v38AcctSync()};
   account('A');V38.bank.q='alpha';V38.bank.status='reviewing';V38.proto.skills=true;
   const pending=[];
   EOSC.api=(method,path)=>new Promise(resolve=>pending.push({method,path,resolve}));
   const old=['me','daily','progress'].map(k=>v38Get(k,'/v1/'+k).then(()=>false,e=>e.code==='stale_account'));
   account('B');
   const reset=!V38.bank.q&&V38.bank.status==='all'&&!V38.proto.skills&&!V38.tz;
   account('A');
   const fresh=v38Get('me','/v1/me');
   pending.pop().resolve({profile:{displayName:'current',timezone:'Asia/Kathmandu'}});
   await fresh;
   for(const item of pending.reverse())item.resolve({timezone:'UTC',profile:{displayName:'old',timezone:'UTC'}});
   const rejected=await Promise.all(old);
   check('A-B-A '+i,reset&&rejected.every(Boolean)&&V38.displayName==='current'&&V38.tz==='Asia/Kathmandu'&&Object.keys(v38Cache()).length===1&&pending.every(x=>x.method==='GET'),rejected);
  }
  return list;
 });
 for(const row of records)console.log(JSON.stringify(row));
 if(records.some(r=>!r.ok))process.exitCode=1;
}finally{await browser.close();await server.close()}
