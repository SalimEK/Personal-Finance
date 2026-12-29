import test from 'node:test';
import assert from 'node:assert/strict';
import {waitForUpdate,activateUpdate} from './settings.js';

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
