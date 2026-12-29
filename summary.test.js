import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {summaryReport,renderSummary} from './report-summary.js';

const fixture=()=>{
 const s=C.createState();s.demo=true;s.settings.demoDate='2027-01-03';
 s.accounts.push({id:'cash',name:'Cash USD',currency:'USD',opening:1000000},{id:'bank',name:'Bank USD',currency:'USD',opening:1000000},{id:'lbp',name:'Wallet LBP',currency:'LBP',opening:20000000});
 const tx=(type,date,amount,extra={})=>C.addTransaction(s,{type,date,amount,currency:'USD',accountId:'cash',...(type==='expense'||type==='refund'?{categoryId:'home',subcategory:'Maintenance'}:{}),...extra});
 // Earliest history, previous full pay cycle, month-to-date across year boundary.
 tx('income','2025-01-01',50000);tx('expense','2025-01-02',10000);
 tx('income','2026-01-01',40000);tx('expense','2026-01-03',12000);
 tx('income','2026-11-27',60000);tx('expense','2026-12-02',25000);
 tx('income','2026-12-27',80000);
 const original=tx('expense','2026-12-28',20000,{categoryId:'health',subcategory:'Doctor',payee:'Doctor',reimbursementExpectedUSD:9000});
 tx('expense','2026-12-30',7000,{categoryId:'groceries',allocations:[{categoryId:'groceries',subcategory:'Market',amount:4000},{categoryId:'home',subcategory:'Maintenance',amount:3000}]});
 tx('expense','2027-01-01',8950000,{currency:'LBP',fx:'89500',accountId:'lbp'});
 tx('expense','2027-01-02',10000,{payments:[{accountId:'cash',amount:6000},{accountId:'lbp',amount:3580000,fx:'89500'}]});
 tx('income','2027-01-02',25000,{accountId:'bank'});
 tx('refund','2027-01-03',3000,{refundOf:original.id,categoryId:'health',subcategory:'Doctor',accountId:'bank'});
 tx('refund','2027-01-03',6000,{refundOf:original.id,categoryId:'health',subcategory:'Doctor',reimbursement:true,accountId:'bank'});
 C.saveTransferWithFee(s,{type:'transfer',date:'2027-01-03',amount:100000,currency:'USD',accountId:'bank',toAccountId:'cash',toAmount:100000},{amount:1250,categoryId:'home',subcategory:'Maintenance'});
 tx('adjustment','2027-01-03',123400,{direction:'increase'});
 tx('expense','2027-01-03',5000);
 C.setDefaultExchangeRate(s,'100000');
 // Future ledger data and scheduled bills must not be included in current actuals.
 // Move the demo clock forward to post a real record after the report's as-of date;
 // the valid data remains intact but the historical report must omit that row.
 s.settings.demoDate='2027-01-04';tx('expense','2027-01-04',5000);
 C.upsertBill(s,{name:'Unpaid future bill',amount:50000,currency:'USD',fx:1,accountId:'cash',categoryId:'home',start:'2027-01-03',day:3,frequency:'monthly',mode:'manual'});
 C.validateState(s);
 return s;
};
const fields=r=>[r.income,r.grossExpenses,r.refunds,r.reimbursements,r.netSpend,r.surplus];
test('Quick Summary reconciles populated native USD/LBP history, linked returns and fees without counting transfers, adjustments or future entries',()=>{
 const s=fixture(),date='2027-01-03';
 const expected={
  today:[0,6250,3000,6000,-2750,2750],
  week:[0+25000,53250,3000,6000,44250, -19250],
  month:[25000,26250,3000,6000,17250,7750],
  cycle:[105000,53250,3000,6000,44250,60750],
  year:[25000,26250,3000,6000,17250,7750],
  all:[255000,100250,3000,6000,91250,163750]
 };
 // Week starts Monday 28 December, so the 27 December income is outside it.
 for(const [period,values] of Object.entries(expected)){
  const r=summaryReport(s,period,date);assert.deepEqual(fields(r),values,period);
  const detail=C.spendingReport(s,{start:r.start,end:r.end});
  assert.deepEqual(fields(r),[detail.income,detail.grossExpenses,detail.refunds,detail.reimbursements,detail.expenses,detail.net],period+' detail reconciliation');
 }
});
test('Monday–Sunday and payday ranges cross calendar years, and comparisons match actual elapsed days',()=>{
 const s=fixture(),r=summaryReport(s,'week','2027-01-03');assert.deepEqual([r.start,r.end,r.days],['2026-12-28','2027-01-03',7]);assert.deepEqual([r.previous.start,r.previous.end,r.previous.days],['2026-12-21','2026-12-27',7]);
 const monday=summaryReport(s,'week','2027-01-04');assert.deepEqual([monday.start,monday.end,monday.previous.start,monday.previous.end],['2027-01-04','2027-01-04','2026-12-28','2026-12-28']);
 const cycle=summaryReport(s,'cycle','2027-01-03');assert.deepEqual([cycle.start,cycle.periodEnd,cycle.end,cycle.previous.start,cycle.previous.end],['2026-12-27','2027-01-26','2027-01-03','2026-11-27','2026-12-04']);
 assert.deepEqual(fields(cycle.previous),[60000,25000,0,0,25000,35000]);
 assert.equal(cycle.previous.differences.surplus,25750);
 const day=summaryReport(s,'today','2027-01-03');assert.deepEqual([day.previous.start,day.previous.end],['2027-01-02','2027-01-02']);assert.equal(day.previous.differences.netSpend,-12750);
 const month=summaryReport(s,'month','2027-01-03');assert.deepEqual([month.previous.start,month.previous.end],['2026-12-01','2026-12-03']);
 const year=summaryReport(s,'year','2027-01-03');assert.deepEqual([year.previous.start,year.previous.end],['2026-01-01','2026-01-03']);assert.deepEqual(fields(year.previous),[40000,12000,0,0,12000,28000]);
});
test('month-end and leap-year comparisons omit unequal elapsed windows; leap-day pay cycle clamps and remains exact',()=>{
 const s=fixture();let r=summaryReport(s,'month','2027-03-31');assert.equal(r.previous,null);assert.equal(r.comparisonReason,'shorter');
 r=summaryReport(s,'month','2028-03-29');assert.deepEqual([r.previous.start,r.previous.end],['2028-02-01','2028-02-29']);
 r=summaryReport(s,'year','2028-12-31');assert.equal(r.previous,null);assert.equal(r.comparisonReason,'shorter');
 s.settings.payday=31;r=summaryReport(s,'cycle','2028-03-01');assert.deepEqual([r.start,r.end,r.periodEnd,r.previous.start,r.previous.end],['2028-02-29','2028-03-01','2028-03-30','2028-01-31','2028-02-01']);
});
test('empty, partial prior history and real zero prior comparison are distinguished without inventing history',()=>{
 const s=C.createState();s.demo=true;s.settings.demoDate='2027-01-15';
 assert.equal(summaryReport(s,'month').comparisonReason,'history');assert.equal(summaryReport(s,'all').start,'2027-01-15');assert.equal(summaryReport(s,'all').previous,null);
 s.accounts.push({id:'cash',name:'Cash',currency:'USD',opening:0});
 C.addTransaction(s,{type:'income',date:'2026-12-15',amount:10000,currency:'USD',accountId:'cash'});
 assert.equal(summaryReport(s,'month').comparisonReason,'history');
 C.addTransaction(s,{type:'income',date:'2026-11-01',amount:10000,currency:'USD',accountId:'cash'});
 const past=summaryReport(s,'week','2027-01-15');assert.equal(past.previous.income,0);assert.equal(past.previous.grossExpenses,0);
 assert.throws(()=>summaryReport(s,'unknown'),/valid summary period/);assert.throws(()=>summaryReport(s,'today','2027-02-30'),/Invalid date|valid report date/);
});
test('renderSummary uses six period controls, precise drill-down ranges, and masks all amounts and sign-dependent labels under privacy',()=>{
 const s=fixture(),nav=[],buttons={};
 const node=(key,dataset={})=>({dataset,addEventListener(_,cb){buttons[key]=cb;}});
 const root={classList:{add(){}},querySelectorAll(selector){return selector==='[data-summary-period]'?['today','week','month','cycle','year','all'].map(period=>node(period,{summaryPeriod:period})):[];},querySelector(selector){return node(selector);}};
 const ctx={state:s,date:'2027-01-03',privacy:false,navigate:(...args)=>{nav.push(args);if(args[0]==='summary')renderSummary(root,ctx,args[1]);}};
 renderSummary(root,ctx,{period:'week'});
 assert.match(root.innerHTML,/Quick Summary/);assert.match(root.innerHTML,/At a glance/);for(const period of ['today','week','month','cycle','year','all'])assert.match(root.innerHTML,new RegExp('data-summary-period="'+period+'"[^>]*[\\s\\S]*?</button>'));assert.equal((root.innerHTML.match(/>Net spend<\/small>/g)||[]).length,6);assert.equal((root.innerHTML.match(/>Net flow<\/small>/g)||[]).length,6);assert.match(root.innerHTML,/Week/);assert.match(root.innerHTML,/Deficit/);assert.match(root.innerHTML,/\$442\.50/);
 buttons['[data-summary-current]']();assert.deepEqual(nav.pop(),['lookback',{start:'2026-12-28',end:'2027-01-03',showIncome:true}]);
 buttons['[data-summary-prior]']();assert.deepEqual(nav.pop(),['lookback',{start:'2026-12-21',end:'2026-12-27',showIncome:true}]);
 buttons.cycle();assert.deepEqual(nav.pop(),['summary',{period:'cycle'},true]);buttons['[data-summary-current]']();assert.deepEqual(nav.pop(),['lookback',{start:'2026-12-27',end:'2027-01-03',showIncome:true}]);
 buttons.all();assert.doesNotMatch(root.innerHTML,/data-summary-prior/);
 renderSummary(root,{state:s,date:'2027-01-03',privacy:true,navigate(){}},{period:'week'});
 assert.doesNotMatch(root.innerHTML,/\$\d|Deficit|Surplus|v-negative|v-positive/);assert.match(root.innerHTML,/•••/);assert.match(root.innerHTML,/Net cash flow/);
});
