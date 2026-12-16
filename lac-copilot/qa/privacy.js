'use strict';
const {backend}=require('../tests/helpers/env');
const {execFileSync}=require('node:child_process');
const generate=require('./generate');
const path=require('node:path');

const categories={
  cookie:['cookie','cookies','setcookie'],
  token:['sessiontoken','accesstoken','refreshtoken','token','apikey','secret'],
  auth:['authorization','authentication','password','passwd'],
  identity:['email','userid','study4userid','phone','fullname','privateid','ipaddress'],
  metadata:['privatemetadata','privateprofile','devicefingerprint'],
  exam:['questiontext','questioncontent','answers','answerkey','correctanswer','transcript','explanation','examcontent']
};
const names=new Map(Object.entries(categories).flatMap(([kind,fields])=>fields.map(f=>[f,kind])));
function scan(value){
  const hits=new Set();
  const key=k=>{const label=names.get(k.toLowerCase().replace(/[-_ ]/g,''));if(label) hits.add(label);};
  function walk(v,depth){
    if(depth>64) throw RangeError('depth limit');
    if(typeof v==='string'){
      if(/\b[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(v)) hits.add('identity');
      if(/\bBearer\s+\S+/i.test(v)) hits.add('auth');
      if(/[?&](?:token|key|code|session|access_token|api_key|email|password)=/i.test(v)) hits.add('url');
      for(const match of v.matchAll(/\b([a-z][a-z0-9_-]*)["']?\s*[:=]/gi)) key(match[1]);
    } else if(v&&typeof v==='object'){
      for(const [k,item] of Object.entries(v)){key(k);walk(item,depth+1);}
      if(v instanceof Error) walk(v.message,depth+1);
    }
  }
  walk(value,0);
  return [...hits].sort();
}

function release(kind){
  if(!['source','install'].includes(kind)) throw Error('unknown artifact');
  const zip=path.resolve(__dirname,'../release/lac-copilot-v0.1.1-'+kind+'.zip');
  const prefix='lac-copilot-v0.1.1'+(kind==='source'?'-source':'');
  // Read selected packaged configuration only, never extract the archive.
  return ['manifest','config/selectors'].map(name=>JSON.parse(execFileSync('unzip',
    ['-p',zip,prefix+'/extension/'+name+'.json'],{maxBuffer:2**20,stdio:['ignore','pipe','ignore']})));
}

async function probe(){
  const {LAC,storage,db}=backend();
  const diag=new LAC.Diagnostics({storage});
  await diag.recordError('synthetic',new Error('demo@example.invalid'));
  const diagnostic=scan((await storage.getDiagnostics()).errors);
  const text=JSON.stringify(generate(100));
  await LAC.JsonExport.importText({db,text});
  const bundle=await LAC.JsonExport.buildBundle({db});
  const checks={export:scan(bundle),session:scan(bundle.data.sessions),install:scan(release('install')),
    source:scan(release('source')),diagnostic};
  return {status:Object.values(checks).some(a=>a.length)?'REVIEW':'PASS',checks};
}
module.exports={scan,probe,release};
if(require.main===module) probe().then(r=>console.log(JSON.stringify(r))).catch(()=>{
  console.error('Privacy probe unavailable');process.exitCode=2;
});
