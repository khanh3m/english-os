import fs from 'fs';import http from 'http';import {createRequire} from 'module';
const {chromium}=createRequire('/home/user/english-os-wt/wp2/lac-copilot/package.json')('playwright');
const html='<!doctype html><title>x</title><p>x</p>';fs.writeFileSync('plain.html',html);
const srv=http.createServer((q,r)=>{r.setHeader('content-type','text/html');r.end(html)}).listen(8899);
const b=await chromium.launch();
for(const url of ['file:///tmp/claude-0/s/463108422496/scratchpad/plain.html','http://localhost:8899/'])for(const init of [false,true])for(const wait of [0,300]){let lost=0,late=0;const N=40;
const one=async()=>{const c=await b.newContext();if(init)await c.addInitScript(()=>{window.__had=localStorage.getItem('a');localStorage.setItem('seed','1')});const p=await c.newPage();await p.goto(url);await p.evaluate(()=>localStorage.setItem('a','1'));if(wait)await p.waitForTimeout(wait);await p.reload();const v=await p.evaluate(()=>localStorage.getItem('a'));if(v!=='1'){lost++;await p.waitForTimeout(500);if(await p.evaluate(()=>localStorage.getItem('a'))==='1')late++}await c.close()};
for(let i=0;i<N/8;i++)await Promise.all(Array.from({length:8},one));console.log(url.slice(0,5),'init',init,'wait',wait,'lost',lost,'/',N,'late',late)}
await b.close();srv.close();
