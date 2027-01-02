import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {readRecurrence,recurrenceFields} from './recurrence.js';
import {renderView} from './views.js';
import {createStore} from './settings.js';
const setup=(date='2029-12-31')=>{const s=C.createState();s.demo=true;s.settings.demoDate=date;s.accounts.push({id:'cash',name:'Cash',currency:'USD',opening:500000});return s};
const rule=(s,extra={})=>C.upsertBill(s,{id:'rule',name:'Maintenance',payee:'Building manager',amount:5000,currency:'USD',fx:1,day:31,start:'2027-01-31',categoryId:'home',subcategory:'Maintenance',accountId:'cash',mode:'manual',frequency:'custom',interval:{count:3,unit:'months'},...extra});
const dates=(s,start,end)=>C.occurrences(s,start,end).map(o=>o.dueDate);
const plan={total:60000,firstAmount:15000,regularAmount:8000,finalAmount:13000,remainingCount:5};
test('quarterly, semiannual, biweekly, daily and multi-year schedules use anchored civil dates',()=>{
 for(const [extra,start,end,expected] of [
  [{},'2027-01-01','2028-01-31',['2027-01-31','2027-04-30','2027-07-31','2027-10-31','2028-01-31']],
  [{interval:{count:6,unit:'months'},start:'2027-08-31'},'2027-01-01','2029-08-31',['2027-08-31','2028-02-29','2028-08-31','2029-02-28','2029-08-31']],
  [{interval:{count:2,unit:'weeks'},start:'2026-12-27'},'2026-12-01','2027-02-10',['2026-12-27','2027-01-10','2027-01-24','2027-02-07']],
  [{interval:{count:3,unit:'days'},start:'2028-02-26'},'2028-02-26','2028-03-05',['2028-02-26','2028-02-29','2028-03-03']],
  [{interval:{count:2,unit:'years'},start:'2028-02-29',day:29},'2028-01-01','2036-03-01',['2028-02-29','2030-02-28','2032-02-29','2034-02-28','2036-02-29']],
  [{interval:{count:1,unit:'months'},start:'2028-01-31'},'2028-02-01','2028-04-30',['2028-02-29','2028-03-31','2028-04-30']]
 ]){
  const s=setup();rule(s,extra);assert.deepEqual(dates(s,start,end),expected);assert.equal(C.validateState(s),true);
 }
});
test('all recurrence types, modes, units, and currency amounts remain valid and automatically record only once',()=>{
 const units=[['days',2,'2027-01-06'],['weeks',2,'2027-02-01'],['months',3,'2027-10-01'],['years',2,'2031-01-01']];
 for(const [unit,count,asof] of units)for(const kind of ['repeat','subscription','installment'])for(const mode of ['manual','auto']){
  const s=setup(asof);const b=rule(s,{start:'2027-01-01',day:1,interval:{unit,count},kind,mode,...(mode==='auto'?{autoRecordFrom:'2027-01-01'}:{}),...(kind==='installment'?{installmentPlan:plan,amount:plan.regularAmount}:{})});
  const due=C.occurrences(s,'2027-01-01',asof),expected=due.reduce((a,o)=>a+o.amount,0);
  if(mode==='auto'){assert.equal(C.recordDueBills(s).recorded,due.length);assert.equal(C.recordDueBills(s).recorded,0);}
  else{assert.equal(C.recordDueBills(s).recorded,0);for(const o of due)C.payOccurrence(s,o.id,{date:o.dueDate});}
  assert.equal(C.accountBalances(s)[0].balance,500000-expected);assert.equal(s.transactions.length,due.length);assert.equal(C.validateState(s),true);
  assert.equal(C.validateState(JSON.parse(JSON.stringify(s))),true);
  if(kind==='installment')assert.equal(C.installmentProgress(s,b).outstanding,plan.total-expected);
 }
});
test('custom finite plan pause/resume with a cadence longer than one year preserves exact terms',()=>{
 const s=setup('2030-04-01');const b=rule(s,{kind:'installment',start:'2028-02-29',day:29,interval:{count:2,unit:'years'},installmentPlan:plan,amount:plan.regularAmount,mode:'auto',autoRecordFrom:'2028-02-29'});
 C.recordDueBills(s);assert.equal(s.transactions.length,2);C.pauseBill(s,b.id,'2030-04-01');
 s.settings.demoDate='2036-03-01';C.resumeBill(s,b.id,'2036-03-01');
 const rows=C.occurrences(s,'2028-01-01','2045-12-31');assert.deepEqual(rows.map(o=>o.dueDate),['2028-02-29','2030-02-28','2038-02-28','2040-02-29','2042-02-28','2044-02-29']);
 assert.deepEqual(rows.map(o=>o.amount),[15000,8000,8000,8000,8000,13000]);
 s.settings.demoDate='2044-03-01';assert.equal(C.recordDueBills(s).recorded,4);assert.equal(C.recordDueBills(s).recorded,0);assert.equal(C.installmentProgress(s,b).outstanding,0);assert.equal(C.validateState(s),true);
});
test('effective custom cadence edit preserves historic paid terms and reschedules only future installment obligations',()=>{
 const s=setup('2027-05-01');let b=rule(s,{kind:'installment',installmentPlan:plan,amount:plan.regularAmount,mode:'auto',autoRecordFrom:'2027-01-31'});
 C.recordDueBills(s);assert.equal(s.transactions.length,2);
 b=C.upsertBill(s,{...b,interval:{count:2,unit:'months'}},'2027-05-01');
 assert.deepEqual(dates(s,'2027-01-01','2028-12-31'),['2027-01-31','2027-04-30','2027-05-31','2027-07-31','2027-09-30','2027-11-30']);
 s.settings.demoDate='2027-12-31';assert.equal(C.recordDueBills(s).recorded,4);assert.equal(C.installmentProgress(s,b).outstanding,0);assert.equal(C.validateState(s),true);
});
test('custom repeat schedule change retains historical due dates, forbids duplicate paid period, and restores shortcut',()=>{
 const s=setup('2027-04-30');let b=rule(s,{mode:'auto',autoRecordFrom:'2027-01-31'});assert.equal(C.recordDueBills(s).recorded,2);
 assert.throws(()=>C.upsertBill(s,{...b,day:15},'2027-05-01'),/already paid/);
 b=C.upsertBill(s,{...b,interval:{count:6,unit:'months'}},'2027-05-01');
 assert.deepEqual(dates(s,'2027-01-01','2028-01-31'),['2027-01-31','2027-04-30','2027-07-31','2028-01-31']);
 b=C.upsertBill(s,{...b,frequency:'monthly'},'2027-08-01');assert.equal(b.interval,undefined);
 assert.deepEqual(dates(s,'2027-01-01','2027-10-31'),['2027-01-31','2027-04-30','2027-07-31','2027-08-31','2027-09-30','2027-10-31']);assert.equal(C.validateState(s),true);
});
test('daily manual same-day payment does not block adjacent daily automatic occurrences',()=>{
 const s=setup('2027-01-03');rule(s,{start:'2027-01-01',day:1,interval:{count:1,unit:'days'},mode:'auto',autoRecordFrom:'2027-01-01'});
 C.addTransaction(s,{type:'expense',date:'2027-01-02',amount:5000,currency:'USD',accountId:'cash',categoryId:'home',subcategory:'Maintenance',payee:'Building manager'});
 assert.deepEqual(C.recordDueBills(s),{recorded:2,review:1});assert.equal(s.transactions.length,3);assert.equal(C.validateState(s),true);
});
test('custom interval controls roundtrip, label and validation; entry creation recognizes duplicate equivalent cadences',()=>{
 const s=setup('2027-01-31');const b=rule(s);
 assert.match(recurrenceFields(b),/name="intervalCount"[^>]+value="3"/);assert.match(recurrenceFields(b),/value="months" selected/);
 const form={elements:{namedItem:k=>({value:{frequency:'custom',kind:'subscription',mode:'manual',intervalCount:'2',intervalUnit:'weeks'}[k]})}};
 assert.deepEqual(readRecurrence(form),{kind:'subscription',frequency:'custom',mode:'manual',amountType:'fixed',interval:{count:2,unit:'weeks'}});
 assert.equal(C.recurrenceFrequencyLabel(b),'Every 3 months');
 const root={classList:{add(){}},querySelectorAll(){return []},querySelector(){return null}};renderView('bills',root,{state:s,date:s.settings.demoDate,privacy:false,navigate(){},onChange(){},openEntry(){}});assert.match(root.innerHTML,/Every 3 months/);
 for(const interval of [{count:0,unit:'days'},{count:1.5,unit:'weeks'},{count:121,unit:'months'},{count:11,unit:'years'},{count:2,unit:'fortnights'}])assert.throws(()=>rule(s,{id:'invalid',interval}),/valid interval/);
 const tx=C.addTransaction(s,{type:'expense',date:'2027-01-31',amount:5000,currency:'USD',accountId:'cash',categoryId:'home',subcategory:'Maintenance',payee:'Building manager'});
 assert.throws(()=>C.createRecurringFromExpense(s,tx.id,{name:b.name,kind:'repeat',frequency:'custom',interval:b.interval}),/similar recurring bill/);
 const newBill=C.createRecurringFromExpense(s,tx.id,{name:'Biweekly',kind:'repeat',frequency:'custom',interval:{count:2,unit:'weeks'}});
 assert.equal(newBill.interval.count,2);assert.equal(tx.occurrenceId,newBill.id+'@2027-01-31');assert.equal(C.validateState(s),true);
});

test('future-effective custom edit keeps prior auto due dates until change, then uses new terms exactly once',()=>{
 const s=setup('2027-01-31');let b=rule(s,{mode:'auto',autoRecordFrom:'2027-01-31',interval:{count:2,unit:'months'}});
 C.recordDueBills(s);C.upsertBill(s,{...b,interval:{count:3,unit:'months'},amount:7000},'2027-04-01');
 s.settings.demoDate='2027-03-31';assert.equal(C.recordDueBills(s).recorded,1);assert.equal(s.transactions.at(-1).amount,5000);
 s.settings.demoDate='2027-04-30';assert.equal(C.recordDueBills(s).recorded,1);assert.equal(s.transactions.at(-1).amount,7000);
 assert.equal(C.recordDueBills(s).recorded,0);assert.equal(C.validateState(s),true);
});
test('custom LBP recurring auto FX is applied at each posting and restored backup keeps native and historical values',()=>{
 const s=setup('2027-01-31');s.accounts.push({id:'lbp',name:'Wallet LBP',currency:'LBP',opening:30000000});
 C.setDefaultExchangeRate(s,'89500');rule(s,{mode:'auto',autoRecordFrom:'2027-01-31',amount:8950000,currency:'LBP',fx:'89500',accountId:'lbp',kind:'subscription',interval:{count:3,unit:'months'}});
 assert.equal(C.recordDueBills(s).recorded,1);assert.equal(s.transactions[0].usdMinor,10000);
 C.setDefaultExchangeRate(s,'100000');s.settings.demoDate='2027-04-30';assert.equal(C.recordDueBills(s).recorded,1);assert.equal(s.transactions[1].usdMinor,8950);assert.equal(C.accountBalances(s).find(x=>x.id==='lbp').balance,12100000);
 const map=new Map(),memory={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const store=createStore({storage:memory,makeDemo:()=>s});store.enterDemo();const backup=store.backup();store.restoreBackup(backup);const restored=store.getState();
 assert.deepEqual(restored,s);assert.equal(C.recordDueBills(restored).recorded,0);assert.deepEqual(dates(restored,'2027-07-01','2027-10-31'),['2027-07-31','2027-10-31']);assert.equal(C.validateState(restored),true);
});

test('custom-frequency split-payment manual settlement posts once and configures next native due amount',()=>{
 const s=setup('2027-04-30');s.accounts.push({id:'lbp',name:'Wallet LBP',currency:'LBP',opening:10000000});C.setDefaultExchangeRate(s,'89500');
 const b=rule(s,{mode:'manual',amount:10000,interval:{count:3,unit:'months'}});
 const t=C.payOccurrence(s,b.id+'@2027-04-30',{date:'2027-04-30',amount:11000,payments:[{accountId:'cash',amount:6000},{accountId:'lbp',amount:4475000,fx:'89500'}]});
 assert.equal(s.transactions.length,1);assert.equal(t.occurrence.dueDate,'2027-04-30');assert.equal(C.accountBalances(s).find(a=>a.id==='cash').balance,494000);assert.equal(C.accountBalances(s).find(a=>a.id==='lbp').balance,5525000);
 assert.equal(C.occurrences(s,'2027-04-30','2027-04-30')[0].status,'paid');assert.equal(C.occurrences(s,'2027-07-31','2027-07-31')[0].amount,10000);
 assert.equal(C.payOccurrence(s,b.id+'@2027-04-30',{date:'2027-04-30'}).id,t.id);assert.equal(s.transactions.length,1);
 assert.equal(C.validateState(s),true);
});
test('paused custom future-effective rule clears obsolete unpaid future snapshots, retains paid history',()=>{
 const s=setup('2027-01-31');const b=rule(s,{mode:'auto',autoRecordFrom:'2027-01-31',interval:{count:1,unit:'months'}});
 C.recordDueBills(s);C.upsertBill(s,{...b,interval:{count:3,unit:'months'}},'2027-08-01');
 C.pauseBill(s,b.id,'2027-02-01');s.settings.demoDate='2027-06-01';
 assert.equal(C.recordDueBills(s).recorded,0);assert.deepEqual(dates(s,'2027-02-01','2027-05-31'),[]);
 C.resumeBill(s,b.id,'2027-06-01');assert.equal(C.recordDueBills(s).recorded,0);
 s.settings.demoDate='2027-07-31';assert.equal(C.recordDueBills(s).recorded,1);assert.equal(C.recordDueBills(s).recorded,0);assert.equal(C.validateState(s),true);
});
