import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {summaryReport} from './report-summary.js';
import {financialTrendData} from './report-trends.js';
import {lookbackReport} from './report-lookback.js';
import {cashFlowForecast} from './forecast.js';
import {createStore} from './settings.js';
import {readFileSync} from 'node:fs';

test('fictional full-year demo retains approved homepage numbers and 12 recorded cycles',()=>{
 const s=C.demoState(),d=C.derive(s);
 assert.equal(d.income,320000);assert.equal(d.expenses,112200);
 assert.equal(d.available,93400);assert.equal(d.priorExpenses,99800);
 assert.ok(s.transactions.length>=900);assert.ok(s.accounts.every(a=>a.opening>=0));
 for(const a of s.accounts)assert.ok(Number.isSafeInteger(a.opening));
 const rows=financialTrendData(s,s.settings.demoDate,{count:12}).rows;
 assert.equal(rows.length,12);assert.ok(rows.every(r=>r.hasRecords&&r.budget.amount!==null));
 assert.ok(rows.every(r=>r.budgetedFlexible!==null));
 assert.ok(C.createState().categories.every(c=>!Object.hasOwn(c,'spendingType')));
});

test('all summary periods reconcile against lookback and raw posted ledger; no forecasts are written as records',()=>{
 const s=C.demoState(),date=s.settings.demoDate;
 const old=JSON.stringify(s);
 for(const period of ['today','week','month','cycle','year','all']){
  const q=summaryReport(s,period,date),l=lookbackReport(s,{start:q.start,end:q.end});
  const rows=s.transactions.filter(t=>t.date>=q.start&&t.date<=q.end);
  const income=rows.filter(t=>t.type==='income').reduce((n,t)=>n+C.usdMinor(t),0);
  const gross=rows.filter(t=>t.type==='expense').reduce((n,t)=>n+C.usdMinor(t),0);
  const returns=rows.filter(t=>t.type==='refund').reduce((n,t)=>n+C.usdMinor(t),0);
  assert.equal(q.income,income);assert.equal(q.grossExpenses,gross);
  assert.equal(q.netSpend,gross-returns);assert.equal(q.surplus,income-gross+returns);
  assert.equal(l.net,q.netSpend);assert.equal(l.wholeIncome,income);assert.equal(l.wholeNetCashFlow,q.surplus);
 }
 for(const period of ['cycle','month'])for(const count of [3,6,12]){
  const {rows}=financialTrendData(s,date,{period,count});
  for(const r of rows){const l=lookbackReport(s,{start:r.start,end:r.end});if(r.hasRecords){assert.equal(r.net,l.net);assert.equal(r.income,l.wholeIncome);assert.equal(r.surplus,l.wholeNetCashFlow);}}
 }
 for(const months of [1,3,6,12])for(const includeIncome of [true,false])for(const includeFlexible of [true,false]){
  const f=cashFlowForecast(s,{date,months,includeIncome,includeFlexible});
  const cash=C.accountBalances(s,date).filter(a=>!a.archived&&a.active!==false).reduce((n,a)=>n+C.usdValue(a.balance,a.currency,a.fx||s.settings.fx),0);
  assert.equal(f.starting.total.usd,cash);
  assert.equal(f.commits?.length??f.commitments.length,f.totals.commitments.count);
  assert.equal(f.ending.total.usd,cash-f.totals.commitments.usd+f.totals.income.usd-f.totals.flexible.usd);
  assert.ok(f.income.every(x=>x.date>date));assert.ok(f.commitments.every(x=>x.date>=date));
 }
 assert.equal(JSON.stringify(s),old);
});

test('classification metadata and historical budget records survive exact backup and remain isolated by dataset',()=>{
 const map=new Map,storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const store=createStore({storage});
 const real=store.getState();assert.ok(real.categories.every(c=>!Object.hasOwn(c,'spendingType')));
 store.enterDemo();const original=store.getState();const backup=store.backup();
 store.resetDemo();store.restoreBackup(backup);
 assert.deepEqual(store.getState(),original);
 store.exitDemo();assert.deepEqual(store.getState(),real);
});

test('new runtime views are included in offline cache and production Pages archive',()=>{
 const sw=readFileSync(new URL('./sw.js',import.meta.url),'utf8'),pages=readFileSync(new URL('./.github/workflows/pages.yml',import.meta.url),'utf8'),app=readFileSync(new URL('./app.js',import.meta.url),'utf8');
 for(const file of ['report-summary.js','report-trends.js','report-lookback.js','forecast.js']){assert.ok(sw.includes("'./"+file+"'"));assert.ok(pages.includes(' '+file+' '));}
 for(const route of ['summary','trends','lookback','forecast']){assert.ok(app.includes("'"+route+"'"));}
});

test('the real app shell exposes every Insights view from More and protects private amounts without rewriting demo or personal records',async()=>{
 const m=new Map(),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 const store=createStore({storage});store.getState();store.enterDemo();store.getState();const before=JSON.stringify([...m]);
 const handler={};let back;
 const node=()=>({dataset:{},style:{},classList:{add(){}},innerHTML:'',className:'',hidden:false,querySelector(){return null},querySelectorAll(sel){if(sel==='[data-privacy-eye]')return [{addEventListener(_,fn){handler.eye=fn}}];return []}});
 const root=node(),nav=node(),toast=node();
 globalThis.localStorage=storage;globalThis.document={querySelector:s=>({'#app':root,'#nav':nav,'#toast':toast})[s],body:node()};
 globalThis.window={addEventListener(name,fn){if(name==='popstate')back=fn},scrollY:0,scrollTo(){}};
 globalThis.history={replaceState(){},pushState(){}};globalThis.location={protocol:'file:',pathname:'/',search:''};
 try{
  await import('./app.js?financial-insights-route-test');
  back({state:{name:'more'}});assert.match(root.innerHTML,/Understand your spending, income and financial outlook/);
  const pages=[['summary','Quick Summary'],['trends','Financial trends'],['lookback','Lookback'],['forecast','Cash-flow forecast']];
  for(const [key,title] of pages){assert.ok(root.innerHTML.includes('data-route="'+key+'"'));}
  for(const [key,title] of pages){
   back({state:{name:key}});
   assert.match(root.innerHTML,new RegExp('<h1>'+title+'</h1>'));
   assert.doesNotMatch(root.innerHTML,/Could not open this screen|Unknown detail page|data-view-error/);
   assert.match(nav.innerHTML,/data-route="more" class="active"/);
  }
  back({state:{name:'summary',period:'cycle'}});assert.match(root.innerHTML,/\$3,200/);
  back({state:{name:'lookback',start:'2026-12-27',end:'2026-12-28',showIncome:true}});
  assert.match(root.innerHTML,/2026-12-27/);assert.match(root.innerHTML,/\$1,122/);
  back({state:{name:'home'}});handler.eye();
  for(const [key,title] of pages){
   back({state:{name:key}});
   assert.match(root.innerHTML,new RegExp('<h1>'+title+'</h1>'));
   assert.doesNotMatch(root.innerHTML,/\$3,200|\$1,122|\$3,940.16|\$934/);
  }
  assert.equal(JSON.stringify([...m]),before);
 }finally{for(const k of ['localStorage','document','window','history','location'])delete globalThis[k]}
});
