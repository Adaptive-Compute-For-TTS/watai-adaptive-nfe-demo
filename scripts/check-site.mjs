import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>JSON.parse(fs.readFileSync(path.join(root,name),'utf8'));
const sha=name=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,name))).digest('hex');
const data=read('data/demo.json'),provenance=read('data/provenance.json');
assert.equal(data.cases.length,10);assert.equal(data.patchSeconds,.16);
assert.equal(provenance.fullPolicyHumanLabels,0);
assert.equal(provenance.diagnosticFigure.humanVerdict,'Fail');
assert.equal(provenance.diagnosticFigure.reviewNote,'Weird sound');
for(const [name,digest]of Object.entries(provenance.assets))assert.equal(sha(name),digest,name);
let count=0;const totals={},audio=new Set();
for(const example of data.cases){
 assert.equal(example.policies.length,4);assert.equal(new Set(example.policies.map(p=>p.id)).size,4);
 for(const policy of example.policies){
  count++;assert.equal(policy.humanQuality,null);assert.equal(policy.schedule.length,policy.patches);
  assert.equal(policy.schedule.reduce((a,b)=>a+b,0),policy.evaluations);
  assert.equal(sha(policy.audio),policy.fileSha256);audio.add(policy.audio);
  assert(Math.abs(policy.duration-policy.patches*.16)<.00001);
  totals[policy.id]=(totals[policy.id]||0)+policy.evaluations;
  if(policy.id==='native_default_10'||policy.id==='fixed_4')assert(policy.schedule.every(n=>n===(policy.id==='fixed_4'?4:10)));
  if(policy.id==='adaptive'){
   assert.equal(policy.decisions.length,policy.patches);
   policy.decisions.forEach((d,i)=>{
    assert.equal(d.patchIndex,i);assert.equal(d.nfe,policy.schedule[i]);
    assert.deepEqual(Object.keys(d.scores),['4','8','16','32']);
    Object.values(d.scores).forEach(s=>assert(Number.isFinite(s)&&s>=0&&s<=1));
   });
  }
 }
}
assert.equal(count,40);assert.equal(audio.size,34);
assert.deepEqual(totals,{fixed_32:6496,adaptive:4256,native_default_10:2000,fixed_4:836});
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
assert.equal((html.match(/<img\b/g)||[]).length,1,'Include exactly one diagnostic image');
for(const match of html.matchAll(/(?:href|src)="([^"#]+)"/g)){
 const name=match[1];if(/^https?:/.test(name))continue;
 assert(!name.startsWith('/'),'Project Pages must use relative asset URLs: '+name);
 assert(fs.existsSync(path.join(root,name)),name);
}
for(const name of ['index.html','styles.css','app.js','data/demo.json','data/provenance.json']){
 const text=fs.readFileSync(path.join(root,name),'utf8');
 assert(!/C:\\Users\\|C:\/Users\//.test(text),'Local workstation path in '+name);
}
assert(fs.existsSync(path.join(root,'.nojekyll')));
console.log(JSON.stringify({cases:data.cases.length,policyRecordings:count,uniqueAudio:audio.size,
 diagnosticFigures:1,assetHashesChecked:Object.keys(provenance.assets).length,
 physicalEvaluations:totals,newHumanLabels:0},null,2));
