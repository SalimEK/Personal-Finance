import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {payeeTotals,renderPayees,updateManagedPayee} from './payees.js';
import {addPayee,deletePayee} from './settings.js';

const make=()=>{
 const s=C.demoState();
 const e=C.addTransaction(s,{type:'expense',date:'2026-11-28',amount:10000,currency:'USD',accountId:'cash',categoryId:'health',subcategory:'Doctor',payee:'QA Doctor',reimbursementExpectedUSD:6000});
 C.addTransaction(s,{type:'expense',date:'2026-12-28',amount:895000,currency:'LBP',fx:'89500',accountId:'cash',categoryId:'groceries',payee:'qa doctor',allocations:[{categoryId:'groceries',amount:400000},{categoryId:'home',amount:495000}]});
 C.addTransaction(s,{type:'refund',date:'2026-12-28',amount:2000,currency:'USD',accountId:'cash',categoryId:'health',payee:'QA Doctor',refundOf:e.id});
 C.addTransaction(s,{type:'refund',date:'2026-12-28',amount:6000,currency:'USD',accountId:'bank',categoryId:'health',subcategory:'Doctor',payee:'QA Insurer',refundOf:e.id,reimbursement:true});
 C.addTransaction(s,{type:'income',date:'2026-12-28',amount:30000,currency:'USD',accountId:'cash',payee:'QA Doctor'});
 addPayee(s,'QA Empty');deletePayee(s,'QA Doctor');
 return s;
};
test('payee lifetime totals merge case variants, attribute linked credits, conserve split amounts with historical FX, ignore income and retain historical names',()=>{
 const s=make(),before=JSON.stringify(s),rows=payeeTotals(s),p=rows.find(r=>r.key==='qa doctor');
 assert.equal(p.gross,11000);assert.equal(p.refunds,2000);assert.equal(p.reimbursements,6000);assert.equal(p.net,3000);
 assert.equal(p.transactions.length,4);assert.ok(p.transactions.some(t=>t.payee==='QA Insurer'));
 assert.equal(rows.find(r=>r.key==='qa insurer').net,0);assert.equal(rows.find(r=>r.key==='qa empty').transactions.length,0);
 assert.equal(rows.filter(r=>r.key==='qa doctor').length,1);assert.equal(JSON.stringify(s),before);
 const old=payeeTotals(s,'2026-11-30').find(r=>r.key==='qa doctor');assert.equal(old.net,10000);assert.equal(old.transactions.length,1);
 assert.deepEqual(rows.map(x=>x.name),[...rows.map(x=>x.name)].sort((a,b)=>a.localeCompare(b,undefined,{sensitivity:'base'})));
});
class Fake {
 constructor(){this.innerHTML='';this.events={};this.dataset={};this.classList={add(){}};}
 addEventListener(t,fn){this.events[t]=fn}
 querySelector(sel){return this.querySelectorAll(sel)[0]||null}
 querySelectorAll(sel){
  let a=sel.match(/^\[data-([\w-]+)\]$/)?.[1];if(!a)return [];
  const result=[];
  for(const match of this.innerHTML.matchAll(new RegExp('data-'+a+'(?:="([^"]*)")?(?=\\s|>)','g'))){
   const k=a.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());const f=new Fake();f.dataset[k]=match[1]||'';result.push(f);
  }
  return result;
 }
}
test('dedicated list and detail render; rows navigate to payee then transaction editing; privacy masks monetary values',()=>{
 const s=make();let navigated=null,edited=null;
 const ctx={state:s,date:'2026-12-28',privacy:false,navigate(...v){navigated=v},openEntry(v){edited=v}};
 const makeScreen=()=>{
  const r=new Fake();const saved=new Map();const query=r.querySelectorAll.bind(r);r.querySelectorAll=sel=>{if(!saved.has(sel))saved.set(sel,query(sel));return saved.get(sel)};return r;
 };
 let r=makeScreen();renderPayees(r,ctx);
 assert.match(r.innerHTML,/Net spent = expenses minus refunds and reimbursements/);
 assert.match(r.innerHTML,/QA Empty/);assert.match(r.innerHTML,/QA Insurer/);
 r.querySelectorAll('[data-payee-key]').find(x=>x.dataset.payeeKey==='qa doctor').events.click();
 assert.deepEqual(navigated,['payees',{payeeKey:'qa doctor'}]);
 r=makeScreen();renderPayees(r,ctx,'qa doctor');
 assert.match(r.innerHTML,/Gross spending[\s\S]*?\$110/);
 assert.match(r.innerHTML,/Net spent[\s\S]*?\$30/);
 assert.match(r.innerHTML,/Reimbursement · QA Insurer/);
 const row=r.querySelectorAll('[data-payee-transaction]')[0];row.events.click();
 assert.deepEqual(edited,{transactionId:row.dataset.payeeTransaction});
 r=makeScreen();renderPayees(r,{...ctx,privacy:true},'qa doctor');
 assert.doesNotMatch(r.innerHTML,/\$110|\$30|LBP\s895,000/);assert.match(r.innerHTML,/••••/);
});
test('empty list renders safely and payee labels cannot inject markup',()=>{
 const r=new Fake();const s=C.createState();renderPayees(r,{state:s,date:'2026-12-28'});assert.match(r.innerHTML,/No matching payees/);
 addPayee(s,'<img src=x onerror=alert(1)>');renderPayees(r,{state:s,date:'2026-12-28'});assert.match(r.innerHTML,/&lt;img/);assert.doesNotMatch(r.innerHTML,/<img src=/);
});
test('manager add, restore, rename historical-only, remove and collision checks preserve ledger totals',()=>{
 const s=make(),before=JSON.stringify(s),old=payeeTotals(s).find(r=>r.key==='qa doctor');
 assert.equal(old.active,false);
 let n=updateManagedPayee(s,'rename','QA Doctor','New Doctor');
 assert.equal(JSON.stringify(s),before);
 assert.equal(payeeTotals(n).find(r=>r.key==='new doctor').net,old.net);
 assert.equal(payeeTotals(n).find(r=>r.key==='new doctor').active,false);
 assert.equal(payeeTotals(n).some(r=>r.key==='qa doctor'),false);
 assert.equal(n.transactions.filter(t=>t.payee==='New Doctor').length,s.transactions.filter(t=>C.payeeKey(t.payee)==='qa doctor').length);
 assert.deepEqual(n.transactions.map(t=>[t.id,t.amount,t.accountId,t.date]),s.transactions.map(t=>[t.id,t.amount,t.accountId,t.date]));
 n=updateManagedPayee(n,'add',null,'New Doctor');
 assert.equal(payeeTotals(n).find(r=>r.key==='new doctor').active,true);
 n=updateManagedPayee(n,'remove','New Doctor');
 assert.equal(payeeTotals(n).find(r=>r.key==='new doctor').active,false);
 assert.equal(payeeTotals(n).find(r=>r.key==='new doctor').net,old.net);
 n=updateManagedPayee(n,'add',null,'Other');
 assert.equal(payeeTotals(n).find(r=>r.key==='other').net,0);
 assert.throws(()=>updateManagedPayee(n,'rename','Other','new doctor'),/historical/);
 assert.throws(()=>updateManagedPayee(n,'add',null,'OTHER'),/already exists/);
 assert.throws(()=>updateManagedPayee(n,'add',null,'   '),/required/);
});
test('actual application More navigation reaches the payee report and detail',async()=>{
 const {createStore}=await import('./settings.js');
 const map=new Map();const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const store=createStore({storage});store.getState();store.enterDemo();store.getState();store.save(make());
 const unesc=s=>s.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
 class Element{
  constructor(){this.value='';this.events={};this.dataset={};this.classList={add(){}};this.style={};this.hidden=false;}
  addEventListener(k,fn){this.events[k]=fn;}
  click(){(this.events.click||this.onclick)?.({preventDefault(){}})}
 }
 class Screen extends Element{
  set innerHTML(html){
   this.html=html;this.buttons={};
   for(const m of html.matchAll(/<(?:button|input|form|p)\b([^>]*)>/g)){
    const n=new Element();n.value=unesc(m[1].match(/\bvalue="([^"]*)"/)?.[1]||'');for(const [,key,val] of m[1].matchAll(/\bdata-([\w-]+)(?:="([^"]*)")?/g)){
     n.dataset[key.replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=unesc(val||'');
     (this.buttons['[data-'+key+']']??=[]).push(n);
    }
   }
  }
  get innerHTML(){return this.html;}
  querySelectorAll(s){return this.buttons[s]||[]}
  querySelector(s){return this.querySelectorAll(s)[0]||null}
 }
 const app=new Screen(),nav=new Screen(),toast=new Screen();let route;
 Object.assign(globalThis,{localStorage:storage,document:{querySelector:s=>({'#app':app,'#nav':nav,'#toast':toast})[s],body:{dataset:{}},addEventListener(){}},window:{addEventListener(){},scrollTo(){},scrollY:0,confirm:()=>true},history:{pushState:s=>{route=s},replaceState:s=>{route=s}},location:{protocol:'file:',pathname:'/',search:''},requestAnimationFrame:fn=>fn()});
 try{
  await import('./app.js');
  nav.querySelectorAll('[data-route]').find(b=>b.dataset.route==='more').click();assert.equal(route.name,'more');
  app.querySelectorAll('[data-route]').find(b=>b.dataset.route==='payees').click();assert.equal(route.name,'payees');assert.match(app.innerHTML,/Lifetime net spending/);assert.match(app.innerHTML,/Payee Manager/);assert.doesNotMatch(app.innerHTML,/data-payees-manage/);
  app.querySelector('[data-payee-name]').value='QA New';app.querySelector('[data-payee-form]').events.submit({preventDefault(){}});assert.ok(store.getState().payees.includes('QA New'));assert.match(app.innerHTML,/QA New/);
  app.querySelectorAll('[data-payee-key]').find(b=>b.dataset.payeeKey==='qa doctor').click();assert.equal(route.payeeKey,'qa doctor');assert.match(app.innerHTML,/Spending history/);
  assert.ok(app.querySelectorAll('[data-payee-transaction]').length>0);
  app.querySelector('[data-payee-name]').value='QA Renamed';app.querySelector('[data-payee-form]').events.submit({preventDefault(){}});assert.equal(route.payeeKey,'qa renamed');assert.match(app.innerHTML,/QA Renamed/);assert.match(app.innerHTML,/Spending history/);
  app.querySelector('[data-payee-restore]').click();assert.ok(store.getState().payees.includes('QA Renamed'));assert.match(app.innerHTML,/Remove from suggestions/);
  app.querySelector('[data-payee-remove]').click();assert.ok(!store.getState().payees.includes('QA Renamed'));assert.match(app.innerHTML,/Spending history/);assert.match(app.innerHTML,/Restore to suggestions/);
 }finally{for(const k of ['localStorage','document','window','history','location','requestAnimationFrame'])delete globalThis[k];}
});
