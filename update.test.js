import test from 'node:test';
import assert from 'node:assert/strict';
import {waitForUpdate,activateUpdate,checkAppUpdate,checkAvailableUpdate} from './settings.js';

class FakeRegistration extends EventTarget{
 waiting=null;installing=null;
 async update(){}
}
test('already installed worker is returned without another network check',async()=>{
 const r=new FakeRegistration();r.waiting={};r.update=()=>{throw Error('unnecessary')};assert.equal(await waitForUpdate(r),r.waiting)
});
test('wait for installing worker rather than reload prematurely',async()=>{
 const r=new FakeRegistration(),w=new EventTarget();w.state='installing';
 let finished=false;const pending=waitForUpdate(r,1000).then(result=>{finished=true;return result});
 r.installing=w;r.dispatchEvent(new Event('updatefound'));await Promise.resolve();assert.equal(finished,false);
 r.waiting=w;w.state='installed';w.dispatchEvent(new Event('statechange'));assert.equal(await pending,w);
});
test('no waiting worker reports timeout instead of pretending to update',async()=>{
 await assert.rejects(waitForUpdate(new FakeRegistration(),10),/not ready/)
});
test('activation waits for actual controller change',async()=>{
 const r=new FakeRegistration(),sw=new EventTarget();let received=false;
 r.waiting={postMessage(msg){assert.equal(msg.type,'SKIP_WAITING');received=true}};
 let finished=false;const pending=activateUpdate(r,sw,1000).then(()=>finished=true);
 await Promise.resolve();assert.equal(received,true);assert.equal(finished,false);
 sw.dispatchEvent(new Event('controllerchange'));await pending;assert.equal(finished,true)
});
test('activation timeout does not falsely reload',async()=>{
 const r=new FakeRegistration();r.waiting={postMessage(){}};
 await assert.rejects(activateUpdate(r,new EventTarget(),10),/still activating/)
});

async function mockRelease(meta,worker,fn){
 const real=globalThis.fetch;const requests=[];
 globalThis.fetch=async(url,opts)=>{
  requests.push({url:String(url),opts});
  if(String(url).includes('version.json')){if(meta instanceof Error)throw meta;return {ok:true,json:async()=>({version:meta})};}
  if(String(url).includes('sw.js')){if(worker instanceof Error)throw worker;return {ok:true,text:async()=>`const CACHE='personal-finance-shell-v${worker}'`};}
  throw Error('unexpected request');
 };
 try{await fn(requests)}finally{globalThis.fetch=real}
}
test('stale metadata does not conceal an already waiting service worker',async()=>{
 const reg=new FakeRegistration();reg.waiting={};reg.update=()=>{throw Error('already ready')};
 await mockRelease('1.0.11','1.0.11',async()=>assert.deepEqual(await checkAvailableUpdate('1.0.11',reg),{available:true,ready:true,latest:null}));
});
test('independent service worker check runs even when release metadata is unchanged',async()=>{
 const reg=new FakeRegistration();let updated=false;reg.update=async()=>{updated=true;reg.waiting={}};
 await mockRelease('1.0.11','1.0.11',async()=>assert.equal((await checkAvailableUpdate('1.0.11',reg)).ready,true));
 assert.equal(updated,true);
});
test('new worker script overrules stale metadata with cache-busted independent probes',async()=>{
 await mockRelease('1.0.11','1.0.12',async(requests)=>{
  assert.deepEqual(await checkAppUpdate('1.0.11'),{latest:'1.0.12',available:true,consistent:false});
  assert.equal(requests.length,2);assert.ok(requests.every(r=>r.url.includes('_check=')&&r.opts.cache==='no-store'));
 });
});
test('latest release confirmed only after both metadata and worker probe agree and update check succeeds',async()=>{
 const reg=new FakeRegistration();await mockRelease('1.0.12','1.0.12',async()=>assert.deepEqual(await checkAvailableUpdate('1.0.12',reg),{available:false,ready:false,latest:'1.0.12'}));
 reg.update=async()=>{throw Error('network error')};
 await mockRelease('1.0.12','1.0.12',async()=>assert.rejects(checkAvailableUpdate('1.0.12',reg),/Could not verify/));
});
test('waiting installed update stays actionable even when both release probes fail',async()=>{
 const reg=new FakeRegistration();reg.waiting={};
 await mockRelease(Error('offline'),Error('offline'),async()=>assert.equal((await checkAvailableUpdate('1.0.11',reg)).ready,true));
});
test('published newer version with worker not ready is not reported as latest',async()=>{
 const reg=new FakeRegistration();await mockRelease('1.0.12','1.0.11',async()=>assert.deepEqual(await checkAvailableUpdate('1.0.11',reg,10),{available:true,ready:false,latest:'1.0.12'}));
});
test('stale or conflicting non-newer metadata cannot falsely certify latest',async()=>{
 const reg=new FakeRegistration();
 await mockRelease('1.0.10','1.0.10',async()=>assert.rejects(checkAvailableUpdate('1.0.11',reg),/Could not verify/));
 await mockRelease(Error('network'),'1.0.11',async()=>assert.rejects(checkAvailableUpdate('1.0.11',reg),/Could not verify/));
});
