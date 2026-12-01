// DOM interaction checks, not real-browser audio decoding or visual inspection.
// Test-only dependency: npm install --prefix .local/qa --ignore-scripts jsdom
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(path.join(root,'.local/qa/package.json'));
const {JSDOM}=require('jsdom');
const base=process.argv[2]||'http://127.0.0.1:8876/watai-adaptive-nfe-demo/';
const data=await(await fetch(new URL('data/demo.json',base))).json();
const html=await(await fetch(base)).text();
const script=fs.readFileSync(path.join(root,'app.js'),'utf8');
const durations=new Map(data.cases.flatMap(c=>c.policies.map(p=>[p.audio,p.duration])));
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function open(url,failed=false){
 const dom=new JSDOM(html,{url,runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window;const errors=[];
 w.console.error=error=>errors.push(String(error));
 w.fetch=async relative=>{
  if(failed)throw Error('Expected test network failure');
  return fetch(new URL(relative,url));
 };
 // Media functions are mocked so these tests do not claim browser playback.
 Object.defineProperty(w.HTMLMediaElement.prototype,'paused',{configurable:true,get(){return !this._playing;}});
 Object.defineProperty(w.HTMLMediaElement.prototype,'readyState',{configurable:true,get(){return 1;}});
 Object.defineProperty(w.HTMLMediaElement.prototype,'duration',{configurable:true,get(){
  return durations.get(this.getAttribute('src'))||0;
 }});
 w.HTMLMediaElement.prototype.pause=function(){this._playing=false;};
 w.HTMLMediaElement.prototype.play=function(){this._playing=true;this.dispatchEvent(new w.Event('play'));return Promise.resolve();};
 w.HTMLMediaElement.prototype.load=function(){};
 w.eval(script);
 for(let i=0;i<80;i++){
  if(w.document.documentElement.dataset.demoReady==='true'||w.document.getElementById('load-status').classList.contains('error'))break;
  await wait(25);
 }
 return {dom,w,doc:w.document,errors};
}

const {dom,w,doc,errors}=await open(base);
assert.equal(doc.documentElement.dataset.demoReady,'true');
const style=doc.createElement('style');style.textContent=fs.readFileSync(path.join(root,'styles.css'),'utf8');doc.head.appendChild(style);
assert(style.sheet.cssRules.length>100,'Stylesheet must parse successfully');
assert.equal(doc.getElementById('case-text').textContent,data.cases.find(c=>c.id===data.defaultCase).text);
assert.equal(doc.querySelectorAll('img').length,1);
assert.equal(doc.querySelectorAll('.example-button').length,10);
assert(doc.querySelector('#analysis').textContent.includes('Weird sound'));
assert(doc.querySelector('#model').textContent.includes('average word length'));
let previousPlaying;
for(const example of data.cases){
 const select=doc.getElementById('example-select');select.value=example.id;
 select.dispatchEvent(new w.Event('change',{bubbles:true}));
 if(previousPlaying)assert(previousPlaying.paused,'Changing examples must stop old audio');
 assert.equal(doc.getElementById('case-text').textContent,example.text);
 assert.equal(new URL(w.location.href).searchParams.get('example'),example.id);
 assert.equal(doc.querySelectorAll('.audio-card').length,4);
 const adaptive=example.policies.find(p=>p.id==='adaptive');
 assert.equal(doc.querySelectorAll('.patch-button').length,adaptive.patches);
 for(const policy of example.policies){
  const card=doc.querySelector(`[data-mode="${policy.id}"]`);
  assert(card.querySelector('audio').src.endsWith(policy.audio));
  assert.equal(Number(card.querySelector('.policy-stat strong').textContent.replaceAll(',','')),policy.evaluations);
 }
 assert.equal(doc.querySelector('.patch-button[aria-pressed=true]').dataset.patch,'0');
 const last=adaptive.patches-1;
 doc.querySelector(`[data-patch="${last}"]`).click();
 assert.equal(doc.getElementById('patch-choice').textContent,`Selected NFE ${adaptive.schedule[last]}`);
 for(const [i,budget] of [4,8,16,32].entries()){
  const bar=doc.querySelectorAll('[role=meter]')[i];
  assert.equal(Number(bar.getAttribute('aria-valuenow')),adaptive.decisions[last].scores[String(budget)]);
 }
 const [first,second]=doc.querySelectorAll('audio');
 await first.play();await second.play();assert(first.paused&&!second.paused,'Only one audio player may play');
 doc.getElementById('play-patch').click();await wait(0);
 const generated=doc.querySelector('[data-mode=adaptive] audio');
 assert(Math.abs(generated.currentTime-last*.16)<.00001);
 assert(!generated.paused);
 doc.getElementById('reset-audio').click();
 doc.querySelectorAll('audio').forEach(a=>{assert(a.paused);assert.equal(a.currentTime,0);});
 await second.play();previousPlaying=second;
}
doc.querySelector('[data-example="p004-42"]').click();
assert(previousPlaying.paused);
assert.equal(doc.getElementById('example-select').value,'p004-42');
assert.deepEqual(errors,[]);dom.window.close();

const deep=await open(new URL('?example=state-holdout-006-106',base).href);
assert.equal(deep.doc.getElementById('case-text').textContent,data.cases.at(-1).text);deep.dom.window.close();
const fallback=await open(new URL('?example=missing',base).href);
assert.equal(fallback.doc.getElementById('example-select').value,data.defaultCase);fallback.dom.window.close();
const failure=await open(base,true);
assert.equal(failure.doc.getElementById('load-status').getAttribute('role'),'alert');
assert(failure.doc.getElementById('demo').hidden);
assert.equal(failure.errors.length,1);failure.dom.window.close();
console.log(JSON.stringify({casesChecked:10,policyCardsChecked:40,patchSelection:true,scoreIdentity:true,
 caseChangesPauseOldMedia:true,singlePlayerEventLogic:true,patchSeekLogic:true,reset:true,
 deepLink:true,invalidExampleFallback:true,networkErrorState:true,diagnosticFigures:1,
 scope:'DOM tests with mocked media; not browser playback or visual QA'},null,2));
