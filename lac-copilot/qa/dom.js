'use strict';
const {JSDOM}=require('jsdom');
const {keys}=require('../extension/config/selectors.json');
const fs=require('node:fs'),path=require('node:path');
const single=new Set(['exam.form','exam.testContent','exam.partTabContainer','exam.activePartTab',
  'exam.submitButton','exam.timer','result.container','result.heading','review.testContent']);
function rules(route){
  if(!['exam','review','result'].includes(route)) throw Error('unsupported route');
  return Object.entries(keys).filter(([k])=>k.startsWith(route+'.')).flatMap(([k,v])=>
    v.selectors.map(selector=>({key:k,selector,alternatives:v.selectors,required:v.required,unique:single.has(k)})));
}
function describe(el){
  const attrs=el.getAttributeNames().sort().map(k=>[k,el.getAttribute(k)]);
  const parents=[];
  for(let p=el.parentElement;p;p=p.parentElement)
    parents.push([p.tagName,p.id,p.className,[...p.parentElement?.children||[]].indexOf(p)]);
  return {attrs:JSON.stringify(attrs),parents:JSON.stringify(parents)};
}
function compare(previous,current,route,checks=rules(route)){
  const docs=[previous,current].map(f=>new JSDOM(f.html));
  const changes=[];
  try {
    for(const {key,selector,alternatives=[selector],required,unique} of checks){
      const issue=(type,impact,counts)=>changes.push({key,selector,type,impact,counts});
      let a,b;
      try {
        [a,b]=docs.map(d=>Array.from(d.window.document.querySelectorAll(selector),describe));
      } catch {issue('invalid-selector','lookup error');continue;}
      const counts=[a.length,b.length];
      if(required&&!b.length&&!alternatives.some(s=>docs[1].window.document.querySelector(s)))
        issue('missing-required','route detection or tracking may fail',counts);
      if(!a.length&&b.length) issue('added','new match',counts);
      if(a.length&&!b.length) issue('removed','lost match',counts);
      if(a.length!==b.length) issue('count-change','verify expected cardinality',counts);
      if(unique&&b.length>1) issue('ambiguous','multiple candidates for singleton',counts);
      if(/^#[a-zA-Z0-9_-]+$/.test(selector)&&b.length>1) issue('duplicate-id','unstable ID selection',counts);
      for(const field of ['attrs','parents'])
        if(a.some((v,i)=>b[i]&&v[field]!==b[i][field]))
          issue(field==='attrs'?'attributes':'hierarchy','verify mapping by position',counts);
    }
    return {previous:previous.name,current:current.name,route,changes,
      reproduce:'node qa/dom.js '+[route,previous.name,current.name].join(' ')};
  } finally {for(const d of docs)d.window.close();}
}
function fixture(name){
  if(!/^[a-z0-9._-]+\.html$/i.test(name)) throw Error('invalid fixture');
  const root=fs.realpathSync(path.join(__dirname,'../tests/fixtures'));
  const file=fs.realpathSync(path.join(root,name));
  if(path.dirname(file)!==root) throw Error('outside fixtures');
  return {name,html:fs.readFileSync(file,'utf8')};
}
module.exports={compare,rules,fixture};
if(require.main===module){
  try {
    const [, ,route='exam',a='exam-practice.html',b='exam-missing-selectors.html']=process.argv;
    console.log(JSON.stringify(compare(fixture(a),fixture(b),route),null,2));
  } catch {console.error('Expected exam|review|result and two approved HTML fixture names');process.exitCode=2;}
}
