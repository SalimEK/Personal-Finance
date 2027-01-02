import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from './settings.js';
test('Insights contains reports only; Settings exposes one link to each classification manager',async()=>{
 const m=new Map(),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 const store=createStore({storage});store.enterDemo();store.getState();
 class El{
  constructor(tag){this.tagName=tag;this.children=[];this.listeners={};this.dataset={};this.style={};this.classList={add(){},toggle(){}};this.innerHTML='';this.className='';this.hidden=false}
  append(...xs){this.children.push(...xs)}replaceChildren(...xs){this.children=xs}
  addEventListener(k,fn){this.listeners[k]=fn}setAttribute(){}querySelector(){return null}querySelectorAll(){return []}
  all(fn){return (fn(this)?[this]:[]).concat(this.children.flatMap(x=>x.all?.(fn)||[]))}
 }
 const root=new El('root'),nav=new El('nav'),toast=new El('toast');let pop,route;
 globalThis.localStorage=storage;globalThis.document={querySelector:s=>({'#app':root,'#nav':nav,'#toast':toast})[s],body:new El('body'),createElement:t=>new El(t)};
 globalThis.window={addEventListener(n,f){if(n==='popstate')pop=f},scrollY:0,scrollTo(){}};
 globalThis.history={replaceState(){},pushState(){}};globalThis.location={protocol:'file:',pathname:'/',search:''};
 try{
  await import('./app.js?test-manager-nav');
  pop({state:{name:'more'}});assert.doesNotMatch(root.innerHTML,/data-route="(?:payees|lists|bills|tags|income|reimbursements|favourites)"/);assert.match(root.innerHTML,/<h1>Insights<\/h1>/);
  assert.deepEqual([...root.innerHTML.matchAll(/data-route="([^"]+)"/g)].map(m=>m[1]),['summary','dashboard','health','trends','lookback','reports','forecast']);
  const {renderSettings}=await import('./settings.js');renderSettings(root,{store,onNavigate:r=>{route=r}});
  for(const key of ['lists','payees','tags']){
   const rows=root.all(e=>e.dataset.settingsRoute===key);assert.equal(rows.length,1);
   rows[0].listeners.click();assert.equal(route,key);
  }
  assert.equal(root.all(e=>e.textContent==='Expected monthly income (USD)').length,0);
  assert.equal(root.all(e=>e.textContent==='Monthly savings target (USD)').length,0);
 }finally{for(const k of ['localStorage','document','window','history','location'])delete globalThis[k]}
});

test('manager amounts reconcile with actual all-time reporting and all-time linked credits', async()=>{
 const C=await import('./core.js'),{categoryManagerTotals}=await import('./settings.js'),{payeeTotals}=await import('./payees.js');
 const s=C.demoState(),date=s.settings.demoDate;
 const original=C.addTransaction(s,{type:'expense',date,currency:'USD',amount:10000,accountId:'bank',categoryId:'groceries',payee:'Fictional QA manager',allocations:[{categoryId:'groceries',amount:7000},{categoryId:'home',amount:3000}]});
 C.addTransaction(s,{type:'refund',date,currency:'USD',amount:4000,accountId:'bank',categoryId:'groceries',payee:'QA repayment',refundOf:original.id,reimbursement:true});
 const start=s.transactions.reduce((a,t)=>t.date<a?t.date:a,date),report=C.spendingReport(s,{start,end:date});
 const {spending,income}=categoryManagerTotals(s,date);
 const total=[...spending.values()].reduce((x,r)=>x+r.total,0);
 assert.equal(total,report.expenses);
 assert.equal([...income.values()].reduce((x,r)=>x+r.total,0),report.income);
 const payee=payeeTotals(s,date).find(r=>r.key==='fictional qa manager');
 assert.equal(payee.net,6000);
});
