// Local advisory lock only. Exercise backend error translation, no product tables.
import {createRequire} from 'node:module';
import {toApiError} from '../../../../backend/supabase/functions/_shared/eos/errors.js';
const {Client}=createRequire(new URL('../../../../backend/package.json',import.meta.url))('pg');
const clients=[1,2].map(()=>new Client({host:'127.0.0.1',port:54322,database:'postgres',user:'postgres',ssl:false}));
const [a,b]=clients;
try{
 await Promise.all(clients.map(c=>c.connect()));
 await a.query('begin');
 await a.query('select pg_advisory_xact_lock(671101)');
 await b.query("set lock_timeout = '150ms'");
 const err=await b.query('select pg_advisory_xact_lock(671101)').then(()=>null,e=>e);
 if(err?.code!=='55P03')throw Error('Expected 55P03');
 for(const [mode,input] of [['native',err],['synthetic-message',{code:err.code,message:'verrou indisponible'}]]){
  const {status,code,retry,headers}=toApiError(input);
  console.log(JSON.stringify({mode,state:input.code,status,code,retry,headers}));
  if(status!==503||retry!=='backoff')process.exitCode=1;
 }
}finally{await Promise.all(clients.map(c=>c.end()))}
