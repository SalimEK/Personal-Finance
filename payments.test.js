import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {exportTransactionsCSV,previewCSV} from './settings.js';
const fixture=()=>{const s=C.demoState();s.accounts.push({id:'lbp',name:'Cash LBP',kind:'cash',currency:'LBP',opening:5000000});C.setDefaultExchangeRate(s,'89500');return s;};
const balances=s=>Object.fromEntries(C.accountBalances(s).map(a=>[a.id,a.balance]));
const input={type:'expense',date:'2026-12-28',amount:10000,currency:'USD',accountId:'cash',categoryId:'groceries',payee:'QA vendor',payments:[{accountId:'cash',amount:6000},{accountId:'lbp',amount:3580000,fx:'89500'}]};
test('one expense, two native balances, same shared ID and exact expense reporting',()=>{
 const s=fixture(),before=balances(s),n=s.transactions.length,report=C.derive(s);
 const t=C.addTransaction(s,input);
 assert.equal(s.transactions.length,n+1);assert.equal(balances(s).cash,before.cash-6000);assert.equal(balances(s).lbp,before.lbp-3580000);
 assert.equal(C.derive(s).expenses,report.expenses+10000);
 assert.equal(C.accountLedger(s,'cash').at(-1).transaction.id,t.id);assert.equal(C.accountLedger(s,'cash').at(-1).delta,-6000);
 assert.equal(C.accountLedger(s,'lbp').at(-1).transaction.id,t.id);assert.equal(C.accountLedger(s,'lbp').at(-1).delta,-3580000);
 assert.equal(C.spendingReport(s,{accountId:'lbp'}).expenses,4000);
 assert.equal(C.spendingReport(s,{payee:'QA vendor'}).expenses,10000);
 assert.equal(C.validateState(s),true);
 C.setDefaultExchangeRate(s,'90000');assert.equal(C.spendingReport(s,{accountId:'lbp'}).expenses,4000);
 C.updateTransaction(s,t.id,{amount:12000,payments:[{accountId:'cash',amount:6000},{accountId:'lbp',amount:5370000,fx:'89500'}]});
 assert.equal(balances(s).lbp,before.lbp-5370000);assert.equal(C.derive(s).expenses,report.expenses+12000);
 C.deleteTransaction(s,t.id);assert.deepEqual(balances(s),before);
});
test('split payment and category split reconcile all accounts, categories, and rounding',()=>{
 const s=fixture();const t=C.addTransaction(s,{...input,allocations:[{categoryId:'groceries',amount:7000},{categoryId:'home',amount:3000}],tipAmount:1000});
 const rows=C.accountCategoryAllocations(t);
 assert.equal(rows.reduce((n,p)=>n+p.amount,0),10000);
 assert.equal(rows.filter(p=>p.accountId==='cash').reduce((n,p)=>n+p.usdMinor,0),6000);
 assert.equal(rows.filter(p=>p.accountId==='lbp').reduce((n,p)=>n+p.usdMinor,0),4000);
 assert.equal(rows.filter(p=>p.categoryId==='home').reduce((n,p)=>n+p.usdMinor,0),3000);
 assert.equal(C.spendingReport(s,{accountId:'lbp',categoryId:'home'}).expenses,1200);
 const blank=structuredClone(s);blank.transactions=[];assert.deepEqual(previewCSV(exportTransactionsCSV(s),blank).state.transactions,JSON.parse(JSON.stringify(s.transactions)));
 assert.equal(C.validateState(s),true);
});
test('LBP purchase paid using three accounts, actual rates and correct historical USD rounding',()=>{
 const s=fixture(),before=balances(s);let t=C.addTransaction(s,{...input,currency:'LBP',fx:'89500',amount:8950000,payments:[{accountId:'cash',amount:2000,fx:'89500'},{accountId:'lbp',amount:3580000},{accountId:'bank',amount:4000,fx:'89500'}]});
 assert.equal(C.usdMinor(t),10000);assert.equal(balances(s).cash,before.cash-2000);assert.equal(balances(s).lbp,before.lbp-3580000);assert.equal(balances(s).bank,before.bank-4000);assert.equal(C.validateState(s),true);
 C.updateTransaction(s,t.id,{payments:null,currency:'USD',amount:10000,accountId:'cash',fx:1});
 assert.equal(balances(s).lbp,before.lbp);assert.equal(balances(s).cash,before.cash-10000);assert.equal(balances(s).bank,before.bank);assert.equal(C.validateState(s),true);
});
test('reject unbalanced, missing, duplicate, archived and incorrect-rate payments atomically',()=>{
 const s=fixture(),before=balances(s),n=s.transactions.length;
 for(const payments of [
 [{accountId:'cash',amount:6000},{accountId:'lbp',amount:3500000,fx:'89500'}],
 [{accountId:'cash',amount:6000},{accountId:'cash',amount:4000}],
 [{accountId:'cash',amount:6000},{accountId:'missing',amount:4000}],
 [{accountId:'cash',amount:6000},{accountId:'lbp',amount:3580000,fx:'0'}]
 ])assert.throws(()=>C.addTransaction(s,{...input,payments}));
 s.accounts.find(a=>a.id==='lbp').archived=true;assert.throws(()=>C.addTransaction(s,input),/active/);
 assert.equal(s.transactions.length,n);assert.deepEqual(balances(s),before);
});
test('verification checks each side of a split payment independently and detects a changed past payment',()=>{
 const s=fixture(),t=C.addTransaction(s,input),cash=C.accountVerificationReview(s,'cash'),lbp=C.accountVerificationReview(s,'lbp');
 C.verifyAccountBalance(s,'cash',cash.date,cash.balance,[t.id]);
 assert.equal(C.accountVerificationReview(s,'cash').rows.find(r=>r.transaction.id===t.id).checked,true);
 assert.equal(C.accountVerificationReview(s,'lbp').rows.find(r=>r.transaction.id===t.id).checked,false);
 C.verifyAccountBalance(s,'lbp',lbp.date,lbp.balance,[t.id]);
 assert.equal(C.accountVerificationStatus(s,'cash').stale,false);assert.equal(C.accountVerificationStatus(s,'lbp').stale,false);
 C.updateTransaction(s,t.id,{payments:[{accountId:'cash',amount:5000},{accountId:'lbp',amount:4475000,fx:'89500'}]});
 assert.equal(C.accountVerificationStatus(s,'cash').stale,true);assert.equal(C.accountVerificationStatus(s,'lbp').stale,true);
 assert.equal(C.validateState(s),true);
});
test('duplicate matching recognizes identical split payments irrespective of account order',()=>{
 const s=fixture(),t=C.addTransaction(s,input);
 const reversed={...input,accountId:'lbp',payments:[...input.payments].reverse(),categoryId:'groceries',payee:'qa VENDOR'};
 assert.deepEqual(C.possibleDuplicateTransactions(s,reversed).map(x=>x.id),[t.id]);
 assert.equal(C.possibleDuplicateTransactions(s,{...reversed,amount:10100}).length,0);
 assert.equal(C.possibleDuplicateTransactions(s,{...reversed,categoryId:'home'}).length,0);
 assert.equal(C.possibleDuplicateTransactions(s,{...reversed,payments:[{accountId:'lbp',amount:4475000,fx:'89500'},{accountId:'cash',amount:5000}]}).length,0);
 assert.equal(C.possibleDuplicateTransactions(s,{...reversed,date:'2026-12-27'}).length,0);
 assert.equal(C.possibleDuplicateTransactions(s,{...reversed,payments:[{accountId:'lbp',amount:8950000,fx:89500}]}).length,0);
});
