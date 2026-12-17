'use strict';
const fs = require('node:fs');
const audit = require('./export');
const defs = require('../DATA_SCHEMA.json').definitions;
const stores = {sessions:defs.Session, events:defs.Event, results:defs.Result,
  notes:defs.Note, reviewItems:defs.ReviewItem, knowledge:defs.Knowledge};
const keys = {sessions:'sessionId', events:'eventId', results:'resultId', notes:'noteId',
  reviewItems:'reviewItemId', knowledge:'knowledgeId'};
const widths = {vocabulary:5, grammar:3, tips:3, errors:3};
const profiles={'1.0.0':'lac-1.0','1.1.0':'lac-1.1','1.2.0':'lac-1.2'};
const lac = profiles[require('../DATA_SCHEMA.json').$id.split('/').at(-2)], os = 'os-3.6';
const object = x => !!x && typeof x==='object' && !Array.isArray(x);
const rows = x => Array.isArray(x) ? x.filter(object) : [];

function inspect(b, target=lac) {
  if (!object(b) || ![os,'lac-1.1','lac-1.2'].includes(target)) throw Error('unsupported input');
  const issues = new Set();
  const source = b.format==='lac-copilot-export' || b.data ? (Object.hasOwn(profiles,b.schemaVersion) ? profiles[b.schemaVersion] : 'unknown') : os;
  const targetSchemaAvailable=target===lac;
  if(target!==os && !targetSchemaAvailable) issues.add('UNVERIFIED:target-schema-unavailable');
  if ((source===os)!==(target===os)) issues.add('breaking:unmapped-format');
  if (source===os) {
    if (typeof b.demo!=='boolean') issues.add('missing-or-invalid:demo');
    for (const [name,width] of Object.entries(widths)) {
      const list=b[name];
      if (!Array.isArray(list)) issues.add('missing-or-invalid:'+name);
      else {
        if (list.some(r=>!Array.isArray(r)||r.length!==width||r.some(v=>typeof v!=='string')))
          issues.add('breaking:tuple:'+name);
        if (list.length && target!==os) issues.add('loss:'+name);
      }
    }
    if (Object.keys(b).some(k=>k!=='demo'&&!Object.hasOwn(widths,k))) issues.add('loss:unknown-field');
  } else {
    if (targetSchemaAvailable) for (const issue of audit(b)) issues.add(issue);
    for (const field of defs.ExportBundle.required)
      if (!Object.hasOwn(b,field)) issues.add('missing:'+field);
    if (source==='unknown') issues.add('UNVERIFIED:version');
    const sessions = new Set(rows(b.data?.sessions).map(s=>s.sessionId));
    for (const [name,key] of Object.entries(keys)) {
      if (!Array.isArray(b.data?.[name])) issues.add('missing-or-invalid:'+name);
      const seen = new Set();
      for (const row of rows(b.data?.[name])) {
        for (const field of stores[name].required||[])
          if (!Object.hasOwn(row,field)) issues.add('missing:'+name+'.'+field);
        if (target===os) issues.add('loss:'+name);
        if (!row[key]) issues.add('missing:'+name+'.'+key);
        else if (seen.has(row[key])) issues.add(name+':duplicate');
        seen.add(row[key]);
        for (const field of ['sessionId','linkedExamSessionId'])
          if (row[field]!=null&&!sessions.has(row[field])) issues.add(name+':orphan');
        if (Array.isArray(row.reviewSessionIds)&&row.reviewSessionIds.some(id=>!sessions.has(id)))
          issues.add(name+':review-orphan');
      }
    }
  }
  return {source,target,issues:[...issues]};
}

// Compare decimal steps as rational numbers, including scientific notation.
function multiple(a,b) {
  const parts=n=>{
    const [mantissa,exp=0]=String(n).split('e');
    return [BigInt(mantissa.replace('.','')),Number(exp)-(mantissa.split('.')[1]||'').length];
  };
  const [x,i]=parts(a), [y,j]=parts(b);
  return x*10n**BigInt(Math.max(0,i-j)) % (y*10n**BigInt(Math.max(0,j-i))) === 0n;
}

// Static comparison of selected draft-07 constraints. Never execute input schemas.
function compare(before,after) {
  const issues = new Set();
  if (![before,after].every(s=>object(s)&&Object.keys(s).length))
    throw Error('expected schemas');
  const handled=new Set(('type required enum additionalProperties maximum maxLength maxItems maxProperties '+
    'minimum minLength minItems minProperties properties definitions $defs items multipleOf '+
    'title description examples default $id $comment').split(' '));
  function walk(a,b,path) {
    if (!object(a)||!object(b)) {
      if (a!==b) issues.add('UNVERIFIED:'+path);
      return;
    }
    const flag = kind=>issues.add(kind+':'+path);
    if (JSON.stringify(a)===JSON.stringify(b)) return;
    for (const k of new Set([...Object.keys(a),...Object.keys(b)]))
      if (!handled.has(k) && JSON.stringify(a[k])!==JSON.stringify(b[k])) flag('UNVERIFIED-'+k);
    if (b.multipleOf!==undefined && a.multipleOf!==b.multipleOf) {
      const old=a.multipleOf??(a.type==='integer'?1:null);
      if (!(b.multipleOf>0) || !Number.isFinite(b.multipleOf) || (old!==null && !(old>0))) flag('UNVERIFIED-multipleOf');
      else if (old===null || !multiple(old,b.multipleOf)) flag('multipleOf');
    }
    if (object(b.additionalProperties)||object(a.additionalProperties)) flag('UNVERIFIED-additionalProperties');
    for (const k of b.required||[]) if (!a.required?.includes(k)) issues.add('required:'+path+'.'+k);
    if (b.type && (!a.type || [a.type].flat().some(t=>![b.type].flat().some(u=>u===t || (t==='integer' && u==='number'))))) flag('type');
    if (b.enum && (!a.enum||a.enum.some(x=>!b.enum.includes(x)))) flag('enum');
    if (b.additionalProperties===false && a.additionalProperties!==false) flag('closed');
    for (const k of ['maximum','maxLength','maxItems','maxProperties'])
      if (b[k] < (a[k]??Infinity)) flag(k);
    for (const k of ['minimum','minLength','minItems','minProperties'])
      if (b[k] > (a[k]??-Infinity)) flag(k);
    for (const k of ['properties','definitions','$defs']) {
      for (const [name,node] of Object.entries(a[k]||{})) {
        const sub=path+'.'+name;
        if (!Object.hasOwn(b[k]||{},name)) issues.add('loss:'+sub);
        else walk(node,b[k][name],sub);
      }
    }
    if ('items' in a || 'items' in b) walk(a.items,b.items,path+'[]');
    for(const name of Object.keys(b.properties||{}))
      if(!Object.hasOwn(a.properties||{},name) && a.additionalProperties!==false)
        flag('UNVERIFIED-new-property');
  }
  walk(before,after,'$');
  const unverified=[...issues].some(i=>i.startsWith('UNVERIFIED'));
  return {status:unverified?'UNVERIFIED':issues.size?'REVIEW':'NO_CHANGE_DETECTED',issues:[...issues]};
}

module.exports = {inspect,compare};
if (require.main===module) {
  try {
    const [mode,file,arg,...extra]=process.argv.slice(2);
    const read = p=>JSON.parse(fs.readFileSync(p==='-'?0:p,'utf8'));
    if (extra.length || !['data','schema'].includes(mode)) throw Error();
    const result=mode==='schema'?compare(read(file),read(arg)):inspect(read(file),arg);
    console.log(JSON.stringify(result));
    process.exitCode=result.issues.length?1:0;
  } catch {
    console.error('Expected data FILE|- [lac-1.1|lac-1.2|os-3.6] or schema OLD.json NEW.json; check JSON and paths');
    process.exitCode=2;
  }
}
