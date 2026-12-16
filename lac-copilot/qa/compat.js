'use strict';
const fs = require('node:fs');
const audit = require('./export');
const defs = require('../DATA_SCHEMA.json').definitions;
const stores = {sessions:defs.Session, events:defs.Event, results:defs.Result,
  notes:defs.Note, reviewItems:defs.ReviewItem, knowledge:defs.Knowledge};
const keys = {sessions:'sessionId', events:'eventId', results:'resultId', notes:'noteId',
  reviewItems:'reviewItemId', knowledge:'knowledgeId'};
const widths = {vocabulary:5, grammar:3, tips:3, errors:3};
const lac = 'lac-1.1', os = 'os-3.6';
const object = x => !!x && typeof x==='object' && !Array.isArray(x);
const rows = x => Array.isArray(x) ? x.filter(object) : [];

function inspect(b, target=lac) {
  if (!object(b) || ![lac,os].includes(target)) throw Error('unsupported input');
  const issues = new Set();
  const source = b.format==='lac-copilot-export' || b.data ? lac : os;
  if (source!==target) issues.add('breaking:unmapped-format');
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
    for (const issue of audit(b)) issues.add(issue);
    for (const field of defs.ExportBundle.required)
      if (!Object.hasOwn(b,field)) issues.add('missing:'+field);
    if (!['1.0.0','1.1.0'].includes(b.schemaVersion)) issues.add('unverified:version');
    const sessions = new Set(rows(b.data?.sessions).map(s=>s.sessionId));
    for (const [name,key] of Object.entries(keys)) {
      if (!Array.isArray(b.data?.[name])) issues.add('missing-or-invalid:'+name);
      const seen = new Set();
      for (const row of rows(b.data?.[name])) {
        for (const field of stores[name].required||[])
          if (!Object.hasOwn(row,field)) issues.add('missing:'+name+'.'+field);
        if (target!==lac) issues.add('loss:'+name);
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

// Static comparison of selected draft-07 constraints. Never execute input schemas.
function compare(before,after) {
  const issues = new Set();
  if (![before,after].every(s=>object(s)&&(s.properties||s.definitions||s.type||s.$ref)))
    throw Error('expected schemas');
  function walk(a,b,path) {
    if (!object(a)||!object(b)) {
      if (a!==b) issues.add('review:'+path);
      return;
    }
    const flag = kind=>issues.add(kind+':'+path);
    if (JSON.stringify(a)===JSON.stringify(b)) return;
    for (const k of b.required||[]) if (!a.required?.includes(k)) issues.add('required:'+path+'.'+k);
    if (b.type && (!a.type || [a.type].flat().some(t=>![b.type].flat().includes(t)))) flag('type');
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
    if (a.items||b.items) walk(a.items,b.items,path+'[]');
    for (const k of ['const','pattern','format','$ref','oneOf','anyOf','allOf','not','if','then','else'])
      if (JSON.stringify(a[k])!==JSON.stringify(b[k])) flag('review-'+k);
  }
  walk(before,after,'$');
  return {issues:[...issues]};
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
    console.error('Expected data FILE|- [lac-1.1|os-3.6] or schema OLD.json NEW.json; check JSON and paths');
    process.exitCode=2;
  }
}
