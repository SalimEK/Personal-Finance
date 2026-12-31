import test from 'node:test';
import assert from 'node:assert/strict';
import {createDraftGuard,isFinanceStorageEvent} from './drafts.js';
const field=(scope,entry=false)=>({disabled:false,matches:()=>true,closest:s=>s==='form'?{...scope,matches:()=>entry}:null});
const simpleField=scope=>({disabled:false,matches:()=>true,closest:s=>s==='form'?scope:null});
test('draft guard cancels navigation, protects other forms, and blocks stale commits',()=>{
 let ok=false,asked=0;const g=createDraftGuard(()=>{asked++;return ok}),a={},b={},first=simpleField(a),second=simpleField(b);
 g.mark(first);assert.equal(g.dirty,true);assert.equal(g.discard(),false);assert.equal(g.dirty,true);
 g.setAction(first);assert.equal(g.beforeCommit(),true);
 g.mark(second);g.setAction(first);assert.equal(g.beforeCommit(),false);
 assert.equal(g.conflict(),true);assert.throws(()=>g.beforeCommit(),/draft is still here/);
 ok=true;assert.equal(g.discard(),true);assert.equal(g.dirty,false);assert.equal(g.stale,false);assert.ok(asked>=2);
});
test('entry redraws preserve same logical draft and do not ask to discard on own save',()=>{
 const g=createDraftGuard(()=>{throw Error('Should not ask')});g.mark(field({},true));g.setAction(field({},true));assert.equal(g.beforeCommit(),true);g.clear();assert.equal(g.dirty,false);
});
test('only Finance storage changes (including global clear) affect Finance draft',()=>{
 assert.equal(isFinanceStorageEvent({key:'becoming_v1'}),false);assert.equal(isFinanceStorageEvent({key:'praxis_v1'}),false);assert.equal(isFinanceStorageEvent({key:'personal-finance.v1.real'}),true);assert.equal(isFinanceStorageEvent({key:null}),true);
});
test('shell retains dirty screen on unrelated or Finance storage event and on cancelled browser back',async()=>{
 const {createStore}=await import('./settings.js');
 const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const store=createStore({storage});store.getState();
 const appEvents={},winEvents={},actions=[];let renders=0,ok=false;
 const root={dataset:{},style:{},className:'',classList:{add(){}},querySelectorAll(){return []},querySelector(){return null},addEventListener(k,fn){appEvents[k]=fn},prepend(){throw Error('Render failed')},set innerHTML(value){this.html=value;renders++},get innerHTML(){return this.html}};
 const nav={style:{},hidden:false,innerHTML:'',querySelectorAll(){return []}},toast={textContent:'',hidden:true};
 const body={dataset:{}};
 globalThis.localStorage=storage;globalThis.document={querySelector:s=>({'#app':root,'#nav':nav,'#toast':toast})[s],body};
 globalThis.window={addEventListener(k,fn){winEvents[k]=fn},scrollY:0,scrollTo(){},confirm(){return ok}};
 globalThis.history={replaceState(...args){actions.push(args)},pushState(...args){actions.push(args)}};
 globalThis.location={protocol:'file:',pathname:'/',search:''};
 globalThis.requestAnimationFrame=fn=>fn();const savedTimeout=globalThis.setTimeout;globalThis.setTimeout=()=>123;
 try{
  await import('./app.js');
  const old=root.innerHTML,n=renders;appEvents.input({target:simpleField({})});
  winEvents.storage({key:'becoming_v1'});assert.equal(renders,n);assert.equal(root.innerHTML,old);
  winEvents.storage({key:'personal-finance.v1.real'});assert.equal(renders,n);assert.match(toast.textContent,/draft is preserved/);
  const leaving={preventDefault(){this.prevented=true}};winEvents.beforeunload(leaving);assert.equal(leaving.prevented,true);
  winEvents.popstate({state:{name:'budget'}});assert.equal(body.dataset.page,'home');assert.equal(root.innerHTML,old);assert.equal(actions.at(-1)[0].name,'home');
  ok=true;winEvents.popstate({state:{name:'budget'}});assert.equal(body.dataset.page,'budget');assert.match(root.innerHTML,/<h1>Budget<\/h1>/);
  const changed=renders;winEvents.storage({key:'personal-finance.v1.real'});assert.ok(renders>changed);
 }finally{
  globalThis.setTimeout=savedTimeout;
  for(const k of ['localStorage','document','window','history','location','requestAnimationFrame'])delete globalThis[k];
 }
});

test('recurring payment setup is part of the same transaction draft',()=>{
 const g=createDraftGuard(()=>{throw Error('Should not ask to discard transaction fields')});
 const setup=simpleField({matches:s=>s==='[data-recurrence-setup]'});
 g.mark(field({},true));g.mark(setup);g.setAction(field({},true));assert.equal(g.beforeCommit(),true);
});
