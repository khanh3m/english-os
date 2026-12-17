'use strict';
// Register the target's CommonJS test declarations, including parameterized loops.
// This process never runs test bodies or lifecycle hooks.
function inventory(files) {
  const Module = require('node:module');
  const load = Module._load;
  let tests=0, skipped=0;
  function register(name,opts) {
    tests++;
    if (opts?.skip || opts?.todo) skipped++;
  }
  register.skip=register.todo=()=>{ tests++; skipped++; };
  register.test=register;
  register.before=register.after=register.beforeEach=register.afterEach=()=>{};
  Module._load=function(id,...args) {
    return id==='node:test'?register:load.call(this,id,...args);
  };
  try {
    for(const file of files) {
      const before=tests;
      require(require('node:path').resolve(file));
      if(tests===before) throw Error('unsupported test file');
    }
  } finally { Module._load=load; }
  return {tests,skipped};
}

async function probe() {
  const {chromium}=require('playwright');
  if(!require('node:fs').existsSync(chromium.executablePath())) return 'Playwright Chromium unavailable';
  // Use the same temporary profile, isolated network and service worker check as the suite.
  const browser=await require('../tests/helpers/e2e').launch();
  await browser.ctx.close();
  return null;
}

(async()=>{
  const [mode,...files]=process.argv.slice(2);
  if(mode==='list') console.log(JSON.stringify(inventory(files)));
  else if(mode==='probe') console.log(JSON.stringify({reason:await probe()}));
  else throw Error();
})().catch(()=>{console.error('E2E discovery or extension startup unavailable');process.exit(2);});
