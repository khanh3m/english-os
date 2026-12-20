'use strict';
// Test the private fixture server without Chrome. Load the existing helper in memory.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const https=require('node:https');
const path=require('node:path');
const {createRequire}=require('node:module');
const file=require.resolve('../helpers/e2e.js');
const local=require('node:os').tmpdir();
test('F10 local fallback: finish redirect and result fixture',async()=>{
  const state={requests:[],finished:[],nextResultId:60000001,missingResults:new Set()};
  const factory=new Function('require','module','__dirname',fs.readFileSync(file,'utf8')+'\nreturn startFallback;');
  const start=factory(createRequire(file),{exports:{}},path.dirname(file));
  const dir=fs.mkdtempSync(path.join(local,'ipv-fallback-'));
  const old=process.env.TMPDIR;
  process.env.TMPDIR=dir;
  let server;
  try {
    server=await start(state);
    assert.ok(server);
    const ca=fs.readFileSync(path.join(dir,fs.readdirSync(dir)[0],'c.pem'));
    const get=p=>new Promise((resolve,reject)=>{
      https.get({host:'127.0.0.1',port:server.port,path:p,servername:'study4.com',ca,timeout:3000},r=>{
        r.resume();
        r.on('end',()=>resolve(r));
      }).on('error',reject).on('timeout',function(){this.destroy(new Error('timeout'));});
    });
    const first=await get('/tests/123/finish/');
    assert.equal(first.statusCode,302);
    const target=new URL(first.headers.location);
    assert.equal(target.origin,'https://study4.com');
    assert.match(target.pathname,/\/results\/60000001\/$/);
    const result=await get(target.pathname);
    assert.equal(result.statusCode,200);
    assert.match(result.headers['content-type'],/text\/html/);
    assert.equal(state.fallbackHits,2);
  } finally {
    if(old===undefined)delete process.env.TMPDIR;else process.env.TMPDIR=old;
    await server?.close();
    fs.rmdirSync(dir);
  }
});
