import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from './settings.js';
test('More exposes exactly one Payee Manager and one Category Manager, without the former combined title',async()=>{
 const m=new Map(),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 const store=createStore({storage});store.enterDemo();store.getState();
 const node=()=>({dataset:{},style:{},classList:{add(){}},innerHTML:'',className:'',hidden:false,querySelector(){return null},querySelectorAll(){return []}});
 const root=node(),nav=node(),toast=node();let pop;
 globalThis.localStorage=storage;
 globalThis.document={querySelector:s=>({'#app':root,'#nav':nav,'#toast':toast})[s],body:node()};
 globalThis.window={addEventListener(n,f){if(n==='popstate')pop=f},scrollY:0,scrollTo(){}};
 globalThis.history={replaceState(){},pushState(){}};globalThis.location={protocol:'file:',pathname:'/',search:''};
 try{
  await import('./app.js?test-manager-nav');
  pop({state:{name:'more'}});
  assert.equal((root.innerHTML.match(/<strong>Payee Manager<\/strong>/g)||[]).length,1);
  assert.equal((root.innerHTML.match(/<strong>Category Manager<\/strong>/g)||[]).length,1);
  assert.match(root.innerHTML,/data-route="payees"/);assert.match(root.innerHTML,/data-route="lists"/);
  assert.doesNotMatch(root.innerHTML,/Categories &amp; Payees|<strong>Payees<\/strong>/);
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
