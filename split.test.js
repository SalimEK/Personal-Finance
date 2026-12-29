import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {addCategory,addSubcategory,renameSubcategory,deleteSubcategory,deleteCategory,exportTransactionsCSV,previewCSV} from './settings.js';
const bal=(s,id)=>C.accountBalances(s).find(a=>a.id===id).balance;
const expense=(s,extra={})=>C.addTransaction(s,{type:'expense',date:'2026-12-28',amount:10000,currency:'USD',accountId:'card',categoryId:'groceries',payee:'QA store',allocations:[{categoryId:'groceries',subcategory:'Supermarket',amount:7000},{categoryId:'home',subcategory:'Maintenance',amount:3000}],...extra});
const count=(r,id)=>r.transactions.filter(t=>t.id===id).length;
test('one split expense debits once, correctly allocates categories and subcategories, and edits without duplicating debit',()=>{
 const s=C.demoState(),before=bal(s,'card'),base=C.derive(s),maintenanceBefore=C.spendingReport(s,{categoryId:'home',subcategory:'Maintenance'}).expenses,n=s.transactions.length,e=expense(s);
 assert.equal(s.transactions.length,n+1);assert.equal(bal(s,'card'),before-10000);assert.equal(C.derive(s).expenses,base.expenses+10000);
 const all=C.spendingReport(s),g=C.spendingReport(s,{categoryId:'groceries'}),h=C.spendingReport(s,{categoryId:'home',subcategory:'Maintenance'});
 assert.equal(count(all,e.id),1);assert.equal(count(g,e.id),1);assert.equal(count(h,e.id),1);
 assert.equal(g.allocationRows.find(x=>x.transactionId===e.id).usdMinor,7000);assert.equal(h.expenses,maintenanceBefore+3000);
 assert.equal(C.derive(s).categories.find(c=>c.id==='groceries').spent,base.categories.find(c=>c.id==='groceries').spent+7000);
 C.updateTransaction(s,e.id,{allocations:[{categoryId:'groceries',subcategory:'Supermarket',amount:6000},{categoryId:'home',subcategory:'Maintenance',amount:4000}]});
 assert.equal(bal(s,'card'),before-10000);assert.equal(C.spendingReport(s,{categoryId:'home',subcategory:'Maintenance'}).expenses,maintenanceBefore+4000);
 C.updateTransaction(s,e.id,{categoryId:'home',subcategory:'Maintenance',allocations:null});
 assert.equal(s.transactions.find(t=>t.id===e.id).allocations,undefined);assert.equal(bal(s,'card'),before-10000);assert.equal(C.validateState(s),true);
});
test('split allocations enforce positive amounts, exact sums and valid categories',()=>{
 const s=C.demoState(),n=s.transactions.length;
 assert.throws(()=>expense(s,{allocations:[{categoryId:'groceries',amount:6000},{categoryId:'home',amount:3000}]}),/must equal/);
 assert.throws(()=>expense(s,{allocations:[{categoryId:'groceries',amount:10000},{categoryId:'home',amount:0}]}));
 assert.throws(()=>expense(s,{allocations:[{categoryId:'missing',amount:7000},{categoryId:'home',amount:3000}]}));
 assert.equal(s.transactions.length,n);
});
test('cross-currency allocation conserves USD cents with exact largest-remainder rounding',()=>{
 const s=C.demoState();
 const t=expense(s,{amount:100000,currency:'LBP',fx:'89500',accountAmount:113,allocations:[{categoryId:'groceries',amount:33333},{categoryId:'home',amount:33333},{categoryId:'health',amount:33334}]});
 const rows=C.transactionAllocations(t);assert.equal(rows.reduce((a,x)=>a+x.amount,0),100000);assert.equal(rows.reduce((a,x)=>a+x.usdMinor,0),C.usdMinor(t));assert.ok(rows.every(r=>Number.isInteger(r.usdMinor)));assert.equal(C.validateState(s),true);
});
test('split refunds and reimbursement allocations can credit another account and never exceed original per-category cap',()=>{
 const s=C.demoState(),maintenanceBefore=C.spendingReport(s,{categoryId:'home',subcategory:'Maintenance'}).expenses,e=expense(s,{reimbursementExpectedUSD:5000}),bank=bal(s,'bank'),card=bal(s,'card');
 const r=C.addTransaction(s,{type:'refund',refundOf:e.id,reimbursement:true,date:'2026-12-28',amount:4000,currency:'USD',accountId:'bank',categoryId:'home',payee:'QA payer',allocations:[{categoryId:'home',subcategory:'Maintenance',amount:3000},{categoryId:'groceries',subcategory:'Supermarket',amount:1000}]});
 assert.equal(bal(s,'bank'),bank+4000);assert.equal(bal(s,'card'),card);assert.equal(C.reimbursementClaim(s,e.id).outstanding,1000);assert.equal(C.reimbursementClaim(s,e.id).netCost,6000);
 assert.equal(C.spendingReport(s,{categoryId:'home',subcategory:'Maintenance'}).expenses,maintenanceBefore);
 assert.throws(()=>C.addTransaction(s,{type:'refund',refundOf:e.id,date:'2026-12-28',amount:100,currency:'USD',accountId:'bank',categoryId:'home',subcategory:'Maintenance'}),/remaining amount/);
 assert.throws(()=>C.updateTransaction(s,e.id,{allocations:[{categoryId:'home',subcategory:'Maintenance',amount:2000},{categoryId:'groceries',subcategory:'Supermarket',amount:8000}]}));
 assert.equal(C.validateState(s),true);C.deleteTransaction(s,r.id);assert.equal(C.reimbursementClaim(s,e.id).outstanding,5000);
});
test('category management preserves secondary split history, subcategory rename and delete affect all allocations',()=>{
 const s=C.demoState();addCategory(s,'QA cleaning');const id=s.categories.at(-1).id;addSubcategory(s,id,'Supplies');
 const e=expense(s,{allocations:[{categoryId:'groceries',amount:7000},{categoryId:id,subcategory:'Supplies',amount:3000}]});
 renameSubcategory(s,id,'Supplies','Cleaning');assert.equal(e.allocations[1].subcategory,'Cleaning');
 deleteSubcategory(s,id,'Cleaning');assert.equal(e.allocations[1].subcategory,undefined);deleteCategory(s,id);assert.equal(s.categories.find(c=>c.id===id).archived,true);assert.equal(C.validateState(s),true);
 const empty=structuredClone(s);empty.transactions=[];const p=previewCSV(exportTransactionsCSV(s),empty);assert.deepEqual(p.state.transactions,JSON.parse(JSON.stringify(s.transactions)));
});
test('default account respects active preference and falls back when archived',()=>{
 const s=C.demoState();s.settings.defaultAccountId='cash';assert.equal(C.defaultAccount(s).id,'cash');s.accounts.find(a=>a.id==='cash').archived=true;assert.equal(C.defaultAccount(s).id,'bank');assert.equal(C.validateState(s),true);
});
