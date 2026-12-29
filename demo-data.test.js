import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {createStore} from './settings.js';
import {categoryManagerTotals} from './settings.js';

test('expanded fictional demo covers a full year, real transaction variety and mixed recurring obligations without startup mutations',()=>{
 const s=C.demoState(),asOf=s.settings.demoDate,before=JSON.stringify(s);
 assert.equal(s.demo,true);assert.ok(s.transactions.length>=900);assert.equal(new Set(s.transactions.map(t=>t.id)).size,s.transactions.length);
 assert.equal(s.bills.length,18);assert.ok(new Set(s.transactions.map(t=>t.payee).filter(Boolean)).size>=40);
 for(let month=1;month<=12;month++){
  const prefix='2026-'+String(month).padStart(2,'0');
  assert.ok(s.transactions.filter(t=>t.date.startsWith(prefix)).length>=30,prefix);
 }
 for(const type of ['repeat','subscription','installment'])assert.ok(s.bills.some(b=>b.kind===type));
 for(const cadence of [{count:2,unit:'weeks'},{count:3,unit:'months'},{count:6,unit:'months'}])assert.ok(s.bills.some(b=>JSON.stringify(b.interval)===JSON.stringify(cadence)));
 assert.ok(s.bills.some(b=>b.frequency==='yearly'));assert.ok(s.bills.some(b=>b.mode==='auto'));assert.ok(s.bills.some(b=>b.mode==='manual'));
 const allDue=C.occurrences(s,'2026-01-01',asOf,asOf);assert.ok(allDue.length>=100);assert.ok(allDue.every(o=>o.status==='paid'));
 assert.deepEqual(C.recordDueBills(s),{recorded:0,review:0});assert.equal(JSON.stringify(s),before);
 for(const feature of [t=>t.type==='refund'&&!t.reimbursement,t=>t.reimbursement,t=>t.reimbursementExpectedUSD,t=>t.allocations?.length>1,t=>t.payments?.length>1,t=>t.cashChange,t=>t.tipAmount,t=>t.transferFeeOf,t=>t.tags?.length,t=>t.currency==='LBP'])assert.ok(s.transactions.some(feature));
 assert.ok(new Set(s.transactions.filter(t=>t.currency==='LBP').map(t=>String(t.fx))).size>=3);
 assert.equal(s.accounts.length,8);assert.ok(s.accounts.some(a=>a.currency==='LBP'));
 for(const a of s.accounts){assert.ok(a.opening>=0);assert.ok(C.accountLedger(s,a.id,asOf).every(row=>row.balance>=0));}
 const d=C.derive(s,asOf),report=C.spendingReport(s,{start:d.cycle.start,end:asOf}),income=C.incomeReport(s,{start:d.cycle.start,end:asOf});
 assert.equal(report.income,320000);assert.ok(report.categories.filter(c=>c.spent>0).length>=10);
 assert.ok(income.categories.filter(c=>c.received>0).length>=2);
 assert.ok(report.transactions.length>=20);assert.ok(d.bills.filter(b=>b.status==='upcoming').length>=10);
 assert.equal(C.validateState(s),true);
});

test('new richer demo reset is explicit, repeatable and isolated from personal data and existing editable demos',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const store=createStore({storage});
 const real=store.getState();assert.equal(real.transactions.length,0);assert.equal(real.incomeCategories.length,0);assert.equal(real.categories.length,8);
 store.update(s=>{s.accounts.push({id:'personal-test',name:'Private fictional test',currency:'USD',opening:100000});return s;});
 const personal=store.getState();
 store.enterDemo();const initial=store.getState();assert.deepEqual(initial,C.demoState());
 store.update(s=>{C.addTransaction(s,{id:'demo-user-test',type:'expense',date:s.settings.demoDate,amount:100,currency:'USD',accountId:'cash',categoryId:'groceries'});return s;});
 store.exitDemo();assert.deepEqual(store.getState(),personal);
 store.enterDemo();assert.ok(store.getState().transactions.some(t=>t.id==='demo-user-test'));
 store.resetDemo();assert.deepEqual(store.getState(),initial);
 store.exitDemo();assert.deepEqual(store.getState(),personal);assert.ok(!store.getState().categories.some(c=>c.id==='demo-pets'));
});
