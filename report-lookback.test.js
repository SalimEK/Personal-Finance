import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {addCategory,addSubcategory,createStore} from './settings.js';
import {lookbackReport,lookbackRange,setCategorySpendingType,renderLookback} from './report-lookback.js';
const DATE='2026-12-28',FULL={start:'2025-01-01',end:DATE};
const total=(rows,fn)=>rows.reduce((n,r)=>n+fn(r),0);
function fixture(){
 const s=C.createState();s.demo=true;s.settings.demoDate=DATE;s.settings.payday=1;
 s.accounts=[{id:'cash',name:'QA Cash USD',currency:'USD',opening:10000000},{id:'lbp',name:'QA LBP',currency:'LBP',opening:1000000000,fx:'89500'},{id:'bank',name:'QA Bank',currency:'USD',opening:10000000},{id:'card',name:'QA Card',currency:'USD',opening:10000000}];
 addCategory(s,'QA Repairs');const repairs=s.categories.at(-1).id;addSubcategory(s,repairs,'Electrical');addSubcategory(s,'personal','Haircut');
 for(let i=0;i<24;i++){
  const y=2025+Math.floor(i/12),m=String(i%12+1).padStart(2,'0'),d=n=>y+'-'+m+'-'+String(n).padStart(2,'0'),prefix=y+m;
  const p=C.addTransaction(s,{id:prefix+'-split',type:'expense',date:d(2),currency:'USD',amount:10000,accountId:'cash',categoryId:'groceries',payee:i%2?'qa marché':'QA Marché',tipAmount:500,tags:['Christmas','Project A'],allocations:[{categoryId:'groceries',subcategory:'Supermarket',amount:6500},{categoryId:'home',subcategory:'Maintenance',amount:3500}],payments:[{accountId:'cash',amount:6000},{accountId:'lbp',amount:3580000,fx:'89500'}]});
  C.addTransaction(s,{id:prefix+'-refund',type:'refund',refundOf:p.id,date:d(7),currency:'USD',amount:500,accountId:'bank',categoryId:'home',subcategory:'Maintenance',payee:'QA Returns'});
  C.addTransaction(s,{id:prefix+'-reimb',type:'refund',refundOf:p.id,reimbursement:true,date:d(10),currency:'USD',amount:1000,accountId:'bank',categoryId:'home',subcategory:'Maintenance',payee:'QA Insurance',tags:['Insurance']});
  C.addTransaction(s,{id:prefix+'-repair',type:'expense',date:d(12),currency:'LBP',amount:1790000,fx:'89500',accountId:'lbp',categoryId:repairs,subcategory:'Electrical',payee:'QA Crafts',tags:['Project B']});
  C.addTransaction(s,{id:prefix+'-hair',type:'expense',date:d(18),currency:'USD',amount:3500,accountId:'card',categoryId:'personal',subcategory:'Haircut',payee:'QA Barber'});
  C.addTransaction(s,{id:prefix+'-cafe',type:'expense',date:d(22),currency:'USD',amount:1400,accountId:'cash',categoryId:'groceries',subcategory:'Market',payee:'QA Café',cashChange:{accountId:'lbp',tenderedAmount:2000,receivedAmount:537000}});
  C.saveTransferWithFee(s,{id:prefix+'-transfer',type:'transfer',date:d(27),currency:'USD',amount:10000,accountId:'bank',toAccountId:'cash',tags:['Project A']},{amount:200,categoryId:'other',payee:'QA Bank'});
  C.addTransaction(s,{id:prefix+'-income',type:'income',date:d(27),currency:'USD',amount:100000,accountId:'bank',payee:'QA Salary'});
  C.addTransaction(s,{id:prefix+'-adjust',type:'adjustment',date:d(28),currency:'USD',amount:500,accountId:'cash',direction:'increase'});
  C.addTransaction(s,{id:prefix+'-rent',type:'expense',date:d(1),currency:'USD',amount:4000,accountId:'bank',categoryId:'home',subcategory:'Rent',payee:'QA Landlord',fixed:true});
  if(i<23)s.budgetPeriods[d(1)]={budgets:{groceries:8000,home:2500,other:0,...(i%2===0?{[repairs]:2200}:{})}};
 }
 assert.equal(s.transactions.length,264);assert.equal(C.validateState(s),true);
 return {s,repairs};
}
const F=fixture();
test('24-month history: 264 posted transactions, exact net/gross/refund/reimbursement/income amounts, every grouping reconciles without duplication',()=>{
 for(const group of ['category','subcategory','payee','account','tags','spendingType']){
  const r=lookbackReport(F.s,{...FULL,group});
  assert.equal(r.gross,21100*24,group);assert.equal(r.refunds,500*24,group);assert.equal(r.reimbursements,1000*24,group);assert.equal(r.net,19600*24,group);
  assert.equal(r.wholeIncome,100000*24);assert.equal(r.wholeNetCashFlow,80400*24);assert.equal(r.transactionCount,8*24);assert.equal(new Set(r.entries.map(e=>e.transaction.id)).size,r.transactionCount);
  assert.equal(total(r.groups,g=>g.net),r.net);assert.equal(total(r.groups,g=>g.gross),r.gross);assert.equal(total(r.groups,g=>g.refunds),r.refunds);
 }
 const cats=lookbackReport(F.s,{...FULL,group:'category'}).groups;
 assert.equal(cats.find(g=>g.key==='groceries').net,7900*24);assert.equal(cats.find(g=>g.key==='home').net,6000*24);assert.equal(cats.find(g=>g.key===F.repairs).net,2000*24);
});
test('actual payee, account, category and subcategory filters respect split amounts and credit attribution across 24 months',()=>{
 const r=lookbackReport(F.s,{...FULL,group:'payee',payee:'QA MARCHÉ'});
 assert.equal(r.net,8500*24);assert.equal(r.transactionCount,72);assert.equal(r.groups.length,1);assert.equal(r.groups[0].label,'QA Marché');
 assert.equal(lookbackReport(F.s,{...FULL,payee:'QA Insurance'}).net,0);
 assert.equal(lookbackReport(F.s,{...FULL,accountId:'lbp'}).net,6000*24);
 assert.equal(lookbackReport(F.s,{...FULL,categoryId:'groceries',subcategory:'Supermarket',accountId:'cash'}).net,3900*24);
 assert.equal(lookbackReport(F.s,{...FULL,categoryId:'home',subcategory:'Maintenance',accountId:'bank'}).net,-1500*24);
 assert.equal(lookbackReport(F.s,{...FULL,categoryId:'home',subcategory:'Rent'}).net,4000*24);
 assert.equal(lookbackReport(F.s,{...FULL,categoryId:F.repairs}).net,2000*24);
});
test('tags filter includes inherited linked refunds/fees and groups by exclusive combinations; untagged actuals remain separate',()=>{
 const r=lookbackReport(F.s,{...FULL,tag:'Christmas',group:'tags'});
 assert.equal(r.net,8500*24);assert.equal(r.transactionCount,72);assert.equal(total(r.groups,g=>g.net),r.net);
 assert.equal(r.groups.length,2);assert.ok(r.groups.some(g=>g.label.includes('Insurance')));
 assert.equal(lookbackReport(F.s,{...FULL,tag:'project a'}).net,8700*24);
 const untagged=lookbackReport(F.s,{...FULL,untagged:true,group:'tags'});
 assert.equal(untagged.groups.length,1);assert.equal(untagged.groups[0].label,'Untagged');assert.equal(untagged.net,(3500+1400+4000)*24);
});
test('classification is exclusively user-assigned, allocates split categories correctly and changes no posted records',()=>{
 const s=structuredClone(F.s),before=JSON.stringify(s.transactions),initial=lookbackReport(s,{...FULL,group:'spendingType'});
 assert.equal(initial.groups.length,1);assert.equal(initial.groups[0].key,'unclassified');assert.equal(initial.groups[0].net,19600*24);
 for(const [id,type] of [['home','fixed'],['groceries','variable'],[F.repairs,'variable'],['personal','discretionary']])setCategorySpendingType(s,id,type);
 const r=lookbackReport(s,{...FULL,group:'spendingType'});
 for(const [type,value] of [['fixed',6000],['variable',9900],['discretionary',3500],['unclassified',200]])assert.equal(r.groups.find(g=>g.key===type).net,value*24);
 assert.equal(lookbackReport(s,{...FULL,spendingType:'fixed',accountId:'lbp'}).net,1400*24);
 assert.equal(JSON.stringify(s.transactions),before);assert.equal(C.validateState(s),true);assert.throws(()=>setCategorySpendingType(s,'home','other'));
 setCategorySpendingType(s,'home','unclassified');assert.equal(s.categories.find(c=>c.id==='home').spendingType,undefined);
 const bad=structuredClone(s);bad.categories[0].spendingType='bogus';assert.throws(()=>C.validateState(bad),/spending type/);
});
test('budget comparison uses only matching full-cycle explicit historical budgets; exact zero and partial categories, never current defaults',()=>{
 const s=structuredClone(F.s),year={start:'2025-01-01',end:'2025-12-31'};
 const r=lookbackReport(s,year),b=r.budget;
 assert.equal(b.status,'available');assert.equal(b.cycles.length,12);assert.deepEqual(b.rows.map(x=>x.categoryId).sort(),['groceries','home','other']);
 assert.equal(b.planned,10500*12);assert.equal(b.actual,10100*12);assert.equal(b.remaining,400*12);assert.equal(b.unbudgetedActual,5500*12);assert.equal(b.rows.find(x=>x.categoryId==='other').planned,0);
 assert.ok(b.partialCategories.includes('QA Repairs'));assert.ok(b.partialCategories.includes('Personal'));
 assert.equal(lookbackReport(s,{...year,categoryId:'home'}).budget.actual,2000*12); // fixed actual rent is excluded by plan semantics
 assert.equal(lookbackReport(s,{...year,categoryId:F.repairs}).budget.status,'unavailable');
 for(const f of [{...year,subcategory:'Supermarket'},{...year,tag:'Christmas'},{...year,payee:'QA Marché'},{...year,accountId:'cash'},{start:'2025-01-02',end:'2025-12-31'},{start:'2025-01-01',end:'2025-12-30'}])assert.equal(lookbackReport(s,f).budget.status,'unavailable');
 delete s.budgetPeriods['2025-08-01'];s.budgets={groceries:999999};
 const missing=lookbackReport(s,year).budget;assert.equal(missing.status,'unavailable');assert.deepEqual(missing.missingCycles,['2025-08-01']);
 assert.equal(lookbackReport(s,{start:'2026-12-01',end:DATE}).budget.status,'unavailable');
});
test('date presets cover prior/current year/month and full history; reject invalid/future dates',()=>{
 const s=F.s;
 assert.deepEqual(lookbackRange(s,'all'),FULL);assert.deepEqual(lookbackRange(s,'prevyear'),{start:'2025-01-01',end:'2025-12-31'});
 assert.deepEqual(lookbackRange(s,'prevcycle'),{start:'2026-11-01',end:'2026-11-30'});
 assert.deepEqual(lookbackRange(s,'prevmonth'),{start:'2026-11-01',end:'2026-11-30'});
 assert.deepEqual(lookbackRange(s,'month'),{start:'2026-12-01',end:DATE});
 for(const range of [{start:'2026-12-29',end:DATE},{start:'2026-12-01',end:'2026-12-29'},{start:'2026-02-30',end:DATE}])assert.throws(()=>lookbackReport(s,range));
});
test('saved spending type survives store save/reload (no invented category defaults)',()=>{
 const storeData=new Map(),storage={getItem:k=>storeData.get(k)||null,setItem:(k,v)=>storeData.set(k,v),removeItem:k=>storeData.delete(k)};
 const store=createStore({storage});let s=store.getState();assert.ok(s.categories.every(c=>c.spendingType===undefined));
 setCategorySpendingType(s,'home','fixed');store.save(s);
 const restored=createStore({storage}).getState();assert.equal(restored.categories.find(c=>c.id==='home').spendingType,'fixed');assert.ok(restored.categories.filter(c=>c.id!=='home').every(c=>c.spendingType===undefined));
});
function mockRoot(){
 const nodes=new Map(),node=(key,dataset={})=>{
  if(nodes.has(key))return nodes.get(key);const n={innerHTML:'',dataset,value:'',open:false,listeners:{},classList:{add(){}},addEventListener(k,fn){this.listeners[k]=fn},fire(k,value){if(value!==undefined)this.value=value;assert.equal(typeof this.listeners[k],'function',key+':'+k);this.listeners[k]({target:this,preventDefault(){}})},querySelector(sel){return node(key+'|'+sel)},querySelectorAll(sel){
   const attr=sel.match(/^\[(data-[a-z-]+)\]$/)?.[1];if(!attr)return [];
   const field=attr.replace(/^data-/,'').replace(/-([a-z])/g,(_,c)=>c.toUpperCase());return [...this.innerHTML.matchAll(new RegExp(attr+'="([^"]*)"','g'))].map(m=>node(key+'|'+sel+'#'+m[1],{[field]:m[1]}));
  }};nodes.set(key,n);return n;
 };return node('root');
}
test('Lookback UI route parameters, filters, grouped drilldown and real transaction click; privacy masks every saved amount',()=>{
 let s=structuredClone(F.s),opens=[],nav=[],saved;
 const root=mockRoot(),route={start:'2025-01-01',end:'2025-12-31',categoryId:'groceries',accountId:'cash',subcategory:'Supermarket'};
 const ctx={state:s,date:DATE,privacy:false,openEntry(o){opens.push(o)},navigate(...a){nav.push(a)},onChange(next){saved=next},confirmDiscard(){return true}};
 renderLookback(root,ctx,route);
 assert.match(root.innerHTML,/Net spending matching filters<\/p><strong class="v-value">\$468/);
 assert.match(root.innerHTML,/data-lb-start value="2025-01-01"/);assert.match(root.innerHTML,/data-lb-end value="2025-12-31"/);
 const group=root.querySelectorAll('[data-lb-group]')[0];group.fire('click');assert.match(root.innerHTML,/Transactions · Groceries · 12/);
 root.querySelectorAll('[data-lookback-entry]').find(n=>n.dataset.lookbackEntry.endsWith('-split')).fire('click');assert.ok(opens[0].transactionId.endsWith('-split'));
 assert.match(root.innerHTML,/Posted income transactions · 12/);root.querySelectorAll('[data-lookback-entry]').find(n=>n.dataset.lookbackEntry.endsWith('-income')).fire('click');assert.ok(opens[1].transactionId.endsWith('-income'));
 root.querySelector('[data-lb-undrill]').fire('click');assert.match(root.innerHTML,/Matching transactions · 12/);
 root.querySelector('[data-lb-clear]').fire('click');assert.match(root.innerHTML,/Net spending matching filters<\/p><strong class="v-value">\$2,352/);
 const tag=root.querySelectorAll('[data-lb-filter]').find(i=>i.dataset.lbFilter==='tag');tag.fire('change','tag:christmas');
 assert.match(root.innerHTML,/Net spending matching filters<\/p><strong class="v-value">\$1,020/);
 // Entry return route is a shallow clone of the current route. Preserve filters and dates.
 const returned={...route};renderLookback(root,ctx,returned);assert.match(root.innerHTML,/Net spending matching filters<\/p><strong class="v-value">\$1,020/);assert.match(root.innerHTML,/value="tag:christmas" selected/);
 renderLookback(root,{...ctx,privacy:true},route);assert.doesNotMatch(root.innerHTML,/\$[\d,]+|3,580,000|1,790,000/);
 root.querySelector('[data-lb-period]').fire('change','prevmonth');assert.match(root.innerHTML,/data-lb-start value="2026-11-01"/);
 const form=root.querySelector('[data-lb-classification]');form.querySelectorAll=()=>[{dataset:{lbClassSelect:'groceries'},value:'variable'}];form.fire('submit');
 assert.equal(saved.categories.find(x=>x.id==='groceries').spendingType,'variable');
});

test('private ordering is alphabetical, budget outcomes and signed amount prefixes are hidden; income list is whole-range and drillable',()=>{
 const s=structuredClone(F.s),root=mockRoot(),route={start:'2025-01-01',end:'2025-12-31',showIncome:true};
 renderLookback(root,{state:s,date:DATE,privacy:true,navigate(){},openEntry(){},onChange(){},confirmDiscard(){return true}},route);
 assert.match(root.innerHTML,/data-lb-income-details open/);assert.match(root.innerHTML,/Posted income transactions · 12/);
 assert.doesNotMatch(root.innerHTML,/Remaining budget|Over budget|>[-+−]••••/);
 assert.match(root.innerHTML,/Budget variance/);
 const labels=[...root.innerHTML.matchAll(/data-lb-group="[^"]*" aria-pressed="[^"]*"><span><strong>([^<]+)<\/strong>/g)].map(x=>x[1]);
 assert.deepEqual(labels,[...labels].sort((a,b)=>a.localeCompare(b)));
});
