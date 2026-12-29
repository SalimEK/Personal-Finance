import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {createStore,exportTransactionsCSV,previewCSV} from './settings.js';
const balances=s=>Object.fromEntries(C.accountBalances(s).map(a=>[a.id,a.balance]));
const make=()=>{let s=C.demoState();return {s,expense:C.addTransaction(s,{type:'expense',date:'2026-11-28',amount:10000,currency:'USD',accountId:'cash',categoryId:'health',subcategory:'Doctor',payee:'QA doctor',reimbursementExpectedUSD:8000})}};
const receipt=(s,e,amount=6000,extra={})=>C.addTransaction(s,{type:'refund',refundOf:e.id,reimbursement:true,date:'2026-12-28',amount,currency:'USD',accountId:'bank',categoryId:e.categoryId,subcategory:e.subcategory,payee:'QA insurance',...extra});
test('marking reimbursement creates only the actual expense, receipt credits receiving account in a later cycle',()=>{
 const base=C.demoState(),before=balances(base),{s,expense}=make();let claim=C.reimbursementClaim(s,expense.id);
 assert.equal(balances(s).cash,before.cash-10000);assert.equal(balances(s).bank,before.bank);
 assert.equal(claim.outstanding,8000);assert.equal(claim.received,0);assert.equal(claim.netCost,10000);
 const old={...expense};const credit=receipt(s,expense);assert.deepEqual(s.transactions.find(t=>t.id===expense.id),old);
 assert.equal(balances(s).cash,before.cash-10000);assert.equal(balances(s).bank,before.bank+6000);
 claim=C.reimbursementClaim(s,expense.id);assert.equal(claim.received,6000);assert.equal(claim.outstanding,2000);assert.equal(claim.netCost,4000);assert.equal(claim.receipts[0].id,credit.id);
 const prior=C.spendingReport(s,{start:'2026-11-27',end:'2026-12-26',categoryId:'health'});
 const now=C.spendingReport(s,{start:'2026-12-27',end:'2026-12-28',categoryId:'health'});
 assert.equal(prior.grossExpenses,C.spendingReport(base,{start:'2026-11-27',end:'2026-12-26',categoryId:'health'}).grossExpenses+10000);
 assert.equal(now.reimbursements,6000);assert.equal(now.refunds,0);assert.equal(now.income,0);assert.equal(C.derive(s).income,C.derive(base).income);
 assert.equal(C.derive(s).expenses,C.derive(base).expenses-6000);assert.equal(C.validateState(s),true);
});
test('final lower settlement can change expectation, receipt corrections recalculate and deletion reopens claim',()=>{
 const {s,expense}=make(),credit=receipt(s,expense);
 C.updateTransaction(s,expense.id,{reimbursementExpectedUSD:6000});
 let claim=C.reimbursementClaim(s,expense.id);assert.equal(claim.outstanding,0);assert.equal(claim.netCost,4000);
 const old=balances(s);C.updateTransaction(s,credit.id,{amount:7000});
 assert.equal(balances(s).bank,old.bank+1000);assert.equal(C.reimbursementClaim(s,expense.id).netCost,3000);
 C.deleteTransaction(s,credit.id);assert.equal(C.reimbursementClaim(s,expense.id).outstanding,6000);assert.equal(balances(s).bank,old.bank-6000);
 assert.equal(C.validateState(s),true);
});
test('linked credits and refunds together cannot exceed expense, invalid expectations and links are rejected',()=>{
 const {s,expense}=make();receipt(s,expense);
 assert.throws(()=>receipt(s,expense,5000),/exceeds/);assert.throws(()=>receipt(s,expense,1000,{refundOf:'missing'}));assert.throws(()=>receipt(s,expense,1000,{refundOf:undefined}));
 assert.throws(()=>C.updateTransaction(s,expense.id,{reimbursementExpectedUSD:11000}),/Expected reimbursement/);
 C.addTransaction(s,{type:'refund',refundOf:expense.id,currency:'USD',accountId:'cash',amount:1000,date:'2026-12-28',categoryId:'health'});
 assert.throws(()=>receipt(s,expense,4000));assert.throws(()=>C.deleteTransaction(s,expense.id));
 assert.equal(C.reimbursementClaim(s,expense.id).netCost,3000);
});
test('correcting original category and subcategory keeps reimbursement linked, without touching credit',()=>{
 const {s,expense}=make(),credit=receipt(s,expense);const old=balances(s);
 C.updateTransaction(s,expense.id,{categoryId:'home',subcategory:'Maintenance'});
 const linked=s.transactions.find(t=>t.id===credit.id);
 assert.equal(linked.categoryId,'home');assert.equal(linked.subcategory,'Maintenance');assert.equal(linked.amount,6000);assert.equal(linked.accountId,'bank');assert.deepEqual(balances(s),old);assert.equal(C.validateState(s),true);
});
test('expected and received reimbursement survive JSON and flat/record CSV',()=>{
 const {s,expense}=make();receipt(s,expense);const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const store=createStore({storage});store.enterDemo();store.getState();store.save(s);
 const restored=JSON.parse(store.backup()).state;assert.equal(C.reimbursementClaim(restored,expense.id).outstanding,2000);
 const start=structuredClone(s);start.transactions=[];const imported=previewCSV(exportTransactionsCSV(s),start);
 assert.equal(C.reimbursementClaim(imported.state,expense.id).received,6000);
});

test('net spending reports attribute linked reimbursement to original expense payee, not insurer',async()=>{
 const C=await import('./core.js'),s=C.demoState();
 const e=C.addTransaction(s,{type:'expense',date:'2026-12-28',amount:10000,currency:'USD',accountId:'cash',categoryId:'health',subcategory:'Doctor',payee:'QA Doctor',reimbursementExpectedUSD:8000});
 const r=C.addTransaction(s,{type:'refund',date:'2026-12-28',amount:8000,currency:'USD',accountId:'bank',categoryId:'health',subcategory:'Doctor',payee:'QA Insurer',refundOf:e.id,reimbursement:true});
 assert.equal(C.spendingReport(s,{payee:'QA Doctor'}).expenses,2000);assert.equal(C.spendingReport(s,{payee:'QA Insurer'}).expenses,0);
 assert.equal(C.spendingReport(s,{payee:'QA Doctor'}).transactions.find(t=>t.id===r.id).payee,'QA Insurer');
 assert.equal(C.spendingReport(s).allocationRows.find(a=>a.transactionId===r.id).payee,'QA Doctor');
});

test('changing single-category original expense reclassifies every linked ordinary refund and reimbursement without changing actual credits',()=>{
 const {s,expense}=make(),credit=receipt(s,expense),refund=C.addTransaction(s,{type:'refund',refundOf:expense.id,currency:'USD',accountId:'cash',amount:1000,date:'2026-12-28',categoryId:'health',subcategory:'Doctor',payee:'QA merchant'});
 const before=balances(s),actual=({amount,currency,accountId,date,payee,accountAmount,fx})=>({amount,currency,accountId,date,payee,accountAmount,fx});
 const creditBefore=actual(credit),refundBefore=actual(refund);
 C.updateTransaction(s,expense.id,{categoryId:'home',subcategory:'Maintenance'});
 for(const [t,expected] of [[credit,creditBefore],[refund,refundBefore]]){const linked=s.transactions.find(x=>x.id===t.id);assert.equal(linked.categoryId,'home');assert.equal(linked.subcategory,'Maintenance');assert.deepEqual(actual(linked),expected);}
 assert.deepEqual(balances(s),before);assert.equal(C.reimbursementClaim(s,expense.id).netCost,3000);assert.equal(C.validateState(s),true);
 C.updateTransaction(s,expense.id,{subcategory:''});assert.equal(s.transactions.find(x=>x.id===refund.id).subcategory,undefined);assert.equal(C.validateState(s),true);
});
