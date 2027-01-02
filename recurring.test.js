import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {createStore} from './settings.js';
import {renderView} from './views.js';
import {readRecurrence,recurrenceFields} from './recurrence.js';
const setup=date=>{const s=C.createState();s.demo=true;s.settings.demoDate=date;s.accounts.push({id:'cash',name:'Cash',currency:'USD',opening:500000});return s};
const rule=(s,extra={})=>C.upsertBill(s,{id:'rule',name:'Maintenance',payee:'Building manager',amount:5000,currency:'USD',fx:1,day:28,start:'2026-10-28',categoryId:'home',subcategory:'Maintenance',accountId:'cash',mode:'manual',frequency:'monthly',...extra});
test('legacy automatic schedules never post; explicit activation starts from opted-in date, not previous months',()=>{
 const s=setup('2026-12-28');rule(s,{mode:'auto'});
 assert.deepEqual(C.recordDueBills(s),{recorded:0,review:0});assert.equal(s.transactions.length,0);
 C.upsertBill(s,{...s.bills[0],autoRecordFrom:'2026-12-28'},'2026-12-28');
 assert.deepEqual(C.recordDueBills(s),{recorded:1,review:0});assert.equal(s.transactions[0].date,'2026-12-28');assert.equal(s.transactions[0].autoRecorded,true);
 assert.deepEqual(C.occurrences(s,'2026-10-28','2026-11-28').map(o=>o.status),['pending','pending']);assert.equal(C.validateState(s),true);
});
test('automatic catch-up uses real due date, edits one actual amount and suppresses deleted/unlinked payment',()=>{
 const s=setup('2027-03-29');rule(s,{autoRecordFrom:'2026-12-28',mode:'auto'});
 assert.equal(C.recordDueBills(s).recorded,4);
 assert.deepEqual(s.transactions.map(t=>t.date),['2026-12-28','2027-01-28','2027-02-28','2027-03-28']);
 const t=s.transactions.at(-1);C.updateTransaction(s,t.id,{amount:6000});assert.equal(C.accountBalances(s)[0].balance,479000);
 assert.equal(C.occurrences(s,'2027-04-01','2027-04-30')[0].amount,5000);
 C.deleteTransaction(s,t.id);assert.equal(C.recordDueBills(s).recorded,0);assert.equal(s.billStatuses[t.occurrenceId],'failed');
 const previous=s.transactions.at(-1),previousId=previous.occurrenceId;C.unlinkBillExpense(s,previous.id);assert.equal(C.recordDueBills(s).recorded,0);assert.equal(s.billStatuses[previousId],'failed');assert.ok(s.transactions.find(t=>t.id===previous.id));assert.equal(C.validateState(s),true);
});
test('manual and opt-in automatic never duplicate unlinked likely same-date expense',()=>{
 const s=setup('2026-12-29');rule(s,{mode:'auto',autoRecordFrom:'2026-12-28'});
 const t=C.addTransaction(s,{type:'expense',date:'2026-12-28',amount:5000,currency:'USD',categoryId:'home',subcategory:'Maintenance',accountId:'cash',payee:'Building manager'});
 assert.deepEqual(C.recordDueBills(s),{recorded:0,review:1});assert.equal(s.transactions.length,1);
 C.linkExistingExpense(s,'rule@2026-12-28',t.id);assert.equal(s.transactions.length,1);assert.equal(C.validateState(s),true);
});
test('installment first, regular, final amounts differ, months clamp, and finite schedule holds',()=>{
 const s=setup('2027-04-30'),p={total:100000,firstAmount:25000,regularAmount:14999,finalAmount:15004,remainingCount:5};
 const b=rule(s,{kind:'installment',start:'2026-12-31',day:31,amount:p.regularAmount,installmentPlan:p,mode:'auto',autoRecordFrom:'2026-12-31'});
 const rows=C.occurrences(s,'2026-12-01','2027-08-31');
 assert.deepEqual(rows.map(o=>o.dueDate),['2026-12-31','2027-01-31','2027-02-28','2027-03-31','2027-04-30','2027-05-31']);
 assert.deepEqual(rows.map(o=>o.amount),[25000,14999,14999,14999,14999,15004]);
 assert.equal(rows.reduce((n,o)=>n+o.amount,0),100000);assert.equal(C.recordDueBills(s).recorded,5);
 assert.deepEqual(C.installmentProgress(s,b),{paidCount:5,count:6,total:100000,paid:84996,outstanding:15004,remainingScheduled:1});
 s.settings.demoDate='2027-06-01';assert.equal(C.recordDueBills(s).recorded,1);assert.equal(C.installmentProgress(s,b).outstanding,0);
 assert.equal(C.validateState(s),true);
});
test('inline first expense settles selected due date, schedule balance remains once, no auto duplicate',()=>{
 const s=setup('2026-12-29');
 const t=C.addTransaction(s,{type:'expense',date:'2026-12-27',amount:25000,currency:'USD',accountId:'cash',categoryId:'home',payee:'Shop'});
 const b=C.createRecurringFromExpense(s,t.id,{kind:'installment',dueDate:'2026-12-28',frequency:'monthly',mode:'auto',installmentPlan:{total:100000,firstAmount:25000,remainingCount:5,regularAmount:15000,finalAmount:15000}});
 assert.equal(s.transactions.length,1);assert.equal(t.occurrenceId,b.id+'@2026-12-28');assert.equal(t.date,'2026-12-27');assert.equal(C.recordDueBills(s).recorded,0);
 assert.equal(C.occurrences(s,'2027-01-01','2027-12-31').length,5);assert.equal(C.validateState(s),true);
});
test('pause and resume preserve old payments without posting paused dates; end keeps history',()=>{
 const s=setup('2026-12-29');rule(s,{mode:'auto',autoRecordFrom:'2026-12-28'});C.recordDueBills(s);C.pauseBill(s,'rule','2027-01-01');
 s.settings.demoDate='2027-03-29';assert.equal(C.recordDueBills(s).recorded,0);C.resumeBill(s,'rule','2027-03-29');assert.equal(C.recordDueBills(s).recorded,0);
 s.settings.demoDate='2027-04-28';assert.equal(C.recordDueBills(s).recorded,1);C.archiveBill(s,'rule','2027-04-29');
 assert.equal(C.occurrences(s,'2027-05-01','2027-08-31').length,0);assert.equal(C.occurrences(s,'2026-12-28','2026-12-28')[0].status,'paid');assert.equal(C.validateState(s),true);
});
test('validates unequal installment totals and exposes separate manager groups with progress',()=>{
 const s=setup('2026-12-28');
 const data={kind:'installment',amount:10000,start:'2026-12-28',installmentPlan:{total:25000,firstAmount:5000,regularAmount:8000,finalAmount:12000,remainingCount:2}};
 assert.throws(()=>rule(s,{...data,installmentPlan:{...data.installmentPlan,total:24000}}),/add up/);
 rule(s,data);rule(s,{id:'sub',kind:'subscription',name:'Video membership'});
 const root={classList:{add(){}},querySelectorAll(){return []},querySelector(){return null}};
 renderView('bills',root,{state:s,date:s.settings.demoDate,privacy:false,navigate(){},onChange(){},openEntry(){}});
 assert.match(root.innerHTML,/Fixed recurring bills/);assert.match(root.innerHTML,/Subscriptions/);assert.match(root.innerHTML,/Installment plans/);assert.match(root.innerHTML,/Outstanding cost/);assert.match(root.innerHTML,/\$250/);
});
test('shared recurring editor renders different first payment and parses valid plans',()=>{
 const fields=recurrenceFields({kind:'installment',installmentPlan:{total:100000,firstAmount:25000,regularAmount:15000,remainingCount:5,finalAmount:15000}},{currency:'USD',amount:25000,lockedFirst:true});
 assert.match(fields,/name="installmentFirst"[^>]+value="250.00" readonly/);
 const form={elements:{namedItem:k=>({value:{kind:'installment',frequency:'monthly',mode:'manual',installmentTotal:'1000',installmentFirst:'250',installmentRegular:'150',installmentFinal:'150',installmentCount:'5'}[k]})}};
 assert.deepEqual(readRecurrence(form).installmentPlan,{total:100000,firstAmount:25000,regularAmount:15000,finalAmount:15000,remainingCount:5});
});
test('actual app startup catches up opted-in bills, saves ledger once without changing legacy or reopening duplicates',async()=>{
 const m=new Map(),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 const store=createStore({storage});store.enterDemo();const s=store.getState();
 C.upsertBill(s,{id:'auto-test',name:'Scheduled test',payee:'Scheduled test',amount:5000,currency:'USD',mode:'auto',autoRecordFrom:'2026-11-28',start:'2026-11-28',day:28,accountId:'cash',categoryId:'home',frequency:'monthly'});
 store.save(s);const before=s.transactions.length;
 const node=()=>({dataset:{},style:{},innerHTML:'',className:'',classList:{add(){}},hidden:false,querySelectorAll(){return []}});
 const root=node(),nav=node(),toast=node();
 Object.assign(globalThis,{localStorage:storage,document:{querySelector:k=>({'#app':root,'#nav':nav,'#toast':toast})[k],body:node()},window:{addEventListener(){},scrollY:0,scrollTo(){}},history:{replaceState(){},pushState(){}},location:{protocol:'file:',pathname:'/',search:''}});
 try{
  await import('./app.js?recurring-startup');
  const loaded=store.getState();assert.equal(loaded.transactions.length,before+2);
  assert.deepEqual(loaded.transactions.filter(t=>t.autoRecorded&&t.occurrence?.billId==='auto-test').map(t=>t.date),['2026-11-28','2026-12-28']);assert.match(root.innerHTML,/Scheduled test/);
  const beforeReload=JSON.stringify([...m]);await import('./app.js?recurring-reload');assert.equal(JSON.stringify([...m]),beforeReload);
 }finally{for(const k of ['localStorage','document','window','history','location'])delete globalThis[k]}
});
test('auto-record does not duplicate a likely unlinked manually paid expense with changed amount',()=>{
 const s=setup('2026-12-29');rule(s,{mode:'auto',autoRecordFrom:'2026-12-28'});
 const tx=C.addTransaction(s,{type:'expense',date:'2026-12-28',amount:6000,currency:'USD',categoryId:'home',subcategory:'Maintenance',accountId:'cash',payee:'Building manager'});
 assert.deepEqual(C.recordDueBills(s),{recorded:0,review:1});
 assert.equal(s.transactions.length,1);assert.equal(s.transactions[0].id,tx.id);
});
test('future occurrence already settled blocks risky schedule shift until after that occurrence',()=>{
 const s=setup('2026-12-27');rule(s,{start:'2026-12-28'});
 C.payOccurrence(s,'rule@2026-12-28',{date:'2026-12-27'});
 assert.throws(()=>C.upsertBill(s,{...s.bills[0],day:29},'2026-12-27'),/already paid/);
 assert.throws(()=>C.upsertBill(s,{...s.bills[0],day:29},'2026-12-29'),/already paid/);
 C.upsertBill(s,{...s.bills[0],day:29},'2027-01-01');
 assert.equal(C.occurrences(s,'2026-12-28','2026-12-28')[0].status,'paid');
});

test('mixed-currency split bill can be linked without another automatic debit',()=>{
 const s=setup('2026-12-28');s.accounts.push({id:'lbp',name:'Cash LBP',currency:'LBP',opening:5000000});rule(s,{amount:10000,start:'2026-12-28',mode:'auto',autoRecordFrom:'2026-12-28'});
 const t=C.addTransaction(s,{type:'expense',date:'2026-12-28',currency:'USD',amount:10000,accountId:'cash',categoryId:'home',subcategory:'Maintenance',payee:'Building manager',payments:[{accountId:'cash',amount:6000},{accountId:'lbp',amount:3580000,fx:'89500'}]});
 const before=C.accountBalances(s);
 assert.equal(C.existingBillExpenses(s,'rule@2026-12-28').find(x=>x.id===t.id).likelyMatch,true);
 assert.deepEqual(C.recordDueBills(s),{recorded:0,review:1});assert.equal(s.transactions.length,1);
 C.linkExistingExpense(s,'rule@2026-12-28',t.id);assert.deepEqual(C.accountBalances(s),before);assert.equal(C.validateState(s),true);
 assert.deepEqual(C.recordDueBills(s),{recorded:0,review:0});assert.equal(C.occurrences(s,'2026-12-28','2026-12-28')[0].status,'paid');
});
test('manually recording recurring bill across two accounts updates one occurrence and both native balances',()=>{
 const s=setup('2026-12-28');s.accounts.push({id:'lbp',name:'Cash LBP',currency:'LBP',opening:5000000});rule(s,{amount:10000,start:'2026-12-28'});
 const t=C.payOccurrence(s,'rule@2026-12-28',{amount:11000,payments:[{accountId:'cash',amount:6000},{accountId:'lbp',amount:4475000,fx:'89500'}]});
 assert.equal(s.transactions.length,1);assert.equal(C.accountBalances(s)[0].balance,494000);assert.equal(C.accountBalances(s)[1].balance,525000);assert.equal(C.validateState(s),true);
 C.updateTransaction(s,t.id,{amount:10000,payments:[{accountId:'cash',amount:6000},{accountId:'lbp',amount:3580000,fx:'89500'}]});assert.equal(C.accountBalances(s)[1].balance,1420000);assert.equal(C.validateState(s),true);
});
test('automatic bill review catches matching manual payment even with another account or currency',()=>{
 const s=setup('2026-12-28');s.accounts.push({id:'lbp',name:'Cash LBP',currency:'LBP',opening:5000000});rule(s,{amount:10000,start:'2026-12-28',mode:'auto',autoRecordFrom:'2026-12-28'});
 C.addTransaction(s,{type:'expense',date:'2026-12-28',currency:'LBP',amount:8950000,fx:'89500',accountId:'lbp',categoryId:'home',subcategory:'Maintenance',payee:'Building manager'});
 assert.deepEqual(C.recordDueBills(s),{recorded:0,review:1});assert.equal(s.transactions.length,1);
});

test('new automatic foreign currency postings use configured current rate without rewriting historical actual entries',()=>{
 const s=setup('2026-12-28');s.accounts.push({id:'lbp',name:'Cash LBP',currency:'LBP',opening:20000000});C.setDefaultExchangeRate(s,'89500');
 rule(s,{start:'2026-12-28',amount:8950000,currency:'LBP',fx:'89500',accountId:'lbp',mode:'auto',autoRecordFrom:'2026-12-28'});
 assert.equal(C.recordDueBills(s).recorded,1);const old=s.transactions[0];assert.equal(old.usdMinor,10000);
 C.setDefaultExchangeRate(s,'100000');s.settings.demoDate='2027-01-28';
 assert.equal(C.recordDueBills(s).recorded,1);assert.equal(s.transactions[1].usdMinor,8950);assert.equal(s.transactions[1].fx,'100000');assert.equal(old.usdMinor,10000);assert.equal(old.fx,'89500');assert.equal(C.validateState(s),true);
});

test('pausing a finite plan reschedules every unpaid term without dropping the different first/final payments',()=>{
 const s=setup('2026-12-31');
 const plan={total:60000,firstAmount:15000,regularAmount:8000,finalAmount:13000,remainingCount:5};
 const b=rule(s,{id:'pause-inst',kind:'installment',start:'2026-09-01',day:1,amount:plan.regularAmount,installmentPlan:plan});
 const paid=C.payOccurrence(s,b.id+'@2026-09-01',{date:'2026-09-01'}),history=JSON.stringify(paid),balance=C.accountBalances(s)[0].balance;
 C.pauseBill(s,b.id,'2026-10-01');C.resumeBill(s,b.id,'2026-12-01');
 const rows=C.occurrences(s,'2026-09-01','2027-06-30');
 assert.deepEqual(rows.map(o=>o.dueDate),['2026-09-01','2026-12-01','2027-01-01','2027-02-01','2027-03-01','2027-04-01']);
 assert.deepEqual(rows.map(o=>o.amount),[15000,8000,8000,8000,8000,13000]);
 assert.equal(C.installmentProgress(s,b).remainingScheduled,5);assert.equal(C.installmentProgress(s,b).outstanding,45000);
 assert.equal(JSON.stringify(s.transactions[0]),history);assert.equal(C.accountBalances(s)[0].balance,balance);assert.equal(C.validateState(s),true);
 // Settle remaining on their new dates; pause/resume again without changing the contract.
 C.payOccurrence(s,b.id+'@2026-12-01',{date:'2026-12-01'});C.pauseBill(s,b.id,'2027-01-01');
 s.settings.demoDate='2027-03-31';C.resumeBill(s,b.id,'2027-03-01');
 assert.deepEqual(C.occurrences(s,'2026-09-01','2027-12-31').map(o=>o.dueDate),['2026-09-01','2026-12-01','2027-03-01','2027-04-01','2027-05-01','2027-06-01']);
 assert.equal(C.installmentProgress(s,b).remainingScheduled,4);assert.equal(C.installmentProgress(s,b).outstanding,37000);assert.equal(C.validateState(s),true);
});
test('rescheduled automatic finite installment preserves prepaid later dates, skipped unpaid terms and total native amounts',()=>{
 const s=setup('2027-01-31');const p={total:59000,firstAmount:15000,regularAmount:11000,finalAmount:11000,remainingCount:4};
 const b=rule(s,{id:'prepaid-inst',kind:'installment',start:'2026-11-30',day:30,amount:p.regularAmount,installmentPlan:p,mode:'auto',autoRecordFrom:'2026-11-30'});
 C.recordDueBills(s); // November, December, January.
 C.payOccurrence(s,b.id+'@2027-03-30',{date:'2027-01-31'}); // prepaid final.
 C.setOccurrenceStatus(s,b.id+'@2027-02-28','skipped');
 C.pauseBill(s,b.id,'2027-02-01');s.settings.demoDate='2027-04-30';C.resumeBill(s,b.id,'2027-04-01');
 const next=C.occurrences(s,'2026-11-30','2027-05-31');assert.deepEqual(next.map(o=>o.dueDate),['2026-11-30','2026-12-30','2027-01-30','2027-03-30','2027-04-30']);
 assert.equal(C.recordDueBills(s).recorded,1);assert.equal(C.recordDueBills(s).recorded,0);
 assert.equal(C.installmentProgress(s,b).outstanding,0);assert.equal(C.installmentProgress(s,b).remainingScheduled,0);assert.equal(C.validateState(s),true);
});
