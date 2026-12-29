import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
const date='2026-12-28';
function fixture(){
 const s=C.demoState();
 s.accounts.push({id:'cash-lbp',name:'Cash LBP',currency:'LBP',kind:'cash',opening:4000000,fx:'89500'});
 return s;
}
const review=(s,id='bank',d=date)=>C.accountVerificationReview(s,id,d);
const account=(s,id='bank')=>s.accounts.find(a=>a.id===id);
const snapshot=(s)=>JSON.stringify(s.transactions);
test('matching balance verifies without altering the ledger; unchecked lines remain unchecked',()=>{
 const s=fixture(),r=review(s),before=snapshot(s),b=C.derive(s,date),checks=[r.rows.at(0).transaction.id];
 C.verifyAccountBalance(s,'bank',date,r.balance,checks);
 assert.equal(snapshot(s),before);
 assert.equal(C.derive(s,date).expenses,b.expenses);
 assert.equal(C.accountBalances(s,date).find(a=>a.id==='bank').balance,r.balance);
 assert.equal(C.accountVerificationStatus(s,'bank').stale,false);
 assert.equal(C.accountVerificationStatus(s,'bank').balance,r.balance);
 assert.equal(review(s).rows.filter(t=>t.checked).length,1);
});
test('incorrect statement balance cannot be confirmed or alter check metadata',()=>{
 const s=fixture(),r=review(s),before=JSON.stringify(s);
 assert.throws(()=>C.verifyAccountBalance(s,'bank',date,r.balance-200,[r.rows[0].transaction.id]),/do not match/i);
 assert.equal(JSON.stringify(s),before);
 assert.throws(()=>C.verifyAccountBalance(s,'bank','2026-12-29',r.balance,[]),/future/i);
});
test('checked history saves independently and survives JSON backup',()=>{
 const s=fixture(),r=review(s),ids=r.rows.slice(0,2).map(t=>t.transaction.id);
 C.saveAccountChecks(s,'bank',date,ids);
 assert.equal(C.accountVerificationStatus(s,'bank'),null);
 const imported=JSON.parse(JSON.stringify(s));assert.equal(C.validateState(imported),true);
 assert.deepEqual(review(imported).rows.filter(r=>r.checked).map(r=>r.transaction.id),ids);
 assert.throws(()=>C.saveAccountChecks(s,'bank',date,['unknown']),/only transactions/i);
});
test('snapshot becomes stale after historical edits, insertions, removals even when the balance returns to the previous amount',()=>{
 const s=fixture(),before=review(s),original=before.rows.find(x=>x.transaction.type==='expense').transaction,id=original.id;
 C.verifyAccountBalance(s,'bank',date,before.balance,[id]);
 C.updateTransaction(s,id,{amount:original.amount+100});assert.equal(C.accountVerificationStatus(s,'bank').stale,true);
 assert.equal(review(s).rows.find(x=>x.transaction.id===id).checked,false);
 C.updateTransaction(s,id,{amount:original.amount});
 C.verifyAccountBalance(s,'bank',date,before.balance,[]);assert.equal(C.accountVerificationStatus(s,'bank').stale,false);
 const added=C.addTransaction(s,{type:'expense',currency:'USD',amount:100,accountId:'bank',date,categoryId:'groceries',payee:'Late historical entry'});
 assert.equal(C.accountVerificationStatus(s,'bank').stale,true);
 C.deleteTransaction(s,added.id);
 // The state is now an exact match again; the review is valid.
 assert.equal(C.accountVerificationStatus(s,'bank').stale,false);
 C.deleteTransaction(s,id);assert.equal(C.accountVerificationStatus(s,'bank').stale,true);
 assert.equal(C.validateState(s),true);
});
test('later transactions do not make an earlier statement stale; opening balance changes do',()=>{
 const s=fixture(),past='2026-12-20',r=review(s,'bank',past);
 C.verifyAccountBalance(s,'bank',past,r.balance,[]);
 C.addTransaction(s,{type:'expense',currency:'USD',amount:100,accountId:'bank',date,categoryId:'groceries',payee:'Later purchase'});
 assert.equal(C.accountVerificationStatus(s,'bank').stale,false);
 account(s).opening+=100;
 assert.equal(C.accountVerificationStatus(s,'bank').stale,true);
 assert.equal(C.validateState(s),true);
});
test('transfers and cross-currency change are checked separately per account, LBP amounts remain native',()=>{
 const s=fixture(),t=C.addTransaction(s,{type:'transfer',date,currency:'USD',accountId:'bank',amount:1000,toAccountId:'cash-lbp',toAmount:895000,fx:'89500'});
 C.saveAccountChecks(s,'bank',date,[t.id]);
 assert.equal(review(s).rows.find(r=>r.transaction.id===t.id).checked,true);
 assert.equal(review(s,'cash-lbp').rows.find(r=>r.transaction.id===t.id).checked,false);
 const r=review(s,'cash-lbp');assert.equal(r.balance,4895000);
 C.verifyAccountBalance(s,'cash-lbp',date,r.balance,[t.id]);
 assert.equal(C.accountVerificationStatus(s,'cash-lbp').currency,'LBP');
 assert.equal(review(s,'cash-lbp').rows.find(r=>r.transaction.id===t.id).checked,true);
 assert.equal(C.validateState(s),true);
});
test('historical check editing preserves valid checks after the cutoff date',()=>{
 const s=fixture(),r=review(s),later=r.rows.find(x=>x.transaction.date===date);
 C.saveAccountChecks(s,'bank',date,[later.transaction.id]);
 C.saveAccountChecks(s,'bank','2026-12-20',[]);
 assert.equal(review(s).rows.find(x=>x.transaction.id===later.transaction.id).checked,true);
});
test('corrupt verification snapshot cannot be imported, but edited and deleted historical rows remain valid stale records',()=>{
 const s=fixture(),r=review(s);C.verifyAccountBalance(s,'bank',date,r.balance,[]);
 account(s).verification.balance++;
 assert.throws(()=>C.validateState(s),/inconsistent verified balance/i);
});
