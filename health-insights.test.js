import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {netWorthHistory,savingsActivity,savingsHistory,commitmentsAnalysis,renderFinancialHealth,commitmentsMarkup} from './health-insights.js';
import {financialTrendData,renderFinancialTrends} from './report-trends.js';
import {readFileSync} from 'node:fs';
const date='2026-12-28';
const mk=()=>{const s=C.demoState();s.transactions=[];s.bills=[];s.occurrenceSnapshots={};s.billStatuses={};s.budgetPeriods={};s.settings.savingsTarget=10000;return s};
function fixture(){
 const s=mk();
 C.addTransaction(s,{type:'income',date:'2026-11-27',amount:100000,currency:'USD',accountId:'bank'});
 C.addTransaction(s,{type:'expense',date:'2026-11-28',amount:20000,currency:'USD',accountId:'bank',categoryId:'groceries'});
 C.addTransaction(s,{type:'transfer',date:'2026-11-28',amount:15000,currency:'USD',accountId:'bank',toAccountId:'savings',savingsContribution:true});
 C.addTransaction(s,{type:'transfer',date:'2026-11-29',amount:5000,currency:'USD',accountId:'savings',toAccountId:'bank'});
 C.addTransaction(s,{type:'income',date:'2026-12-27',amount:120000,currency:'USD',accountId:'bank'});
 C.addTransaction(s,{type:'expense',date:'2026-12-28',amount:30000,currency:'USD',accountId:'cash',categoryId:'groceries'});
 C.addTransaction(s,{type:'transfer',date:'2026-12-28',amount:20000,currency:'USD',accountId:'bank',toAccountId:'savings',savingsContribution:true});
 C.addTransaction(s,{type:'expense',date:'2025-12-28',amount:2000,currency:'USD',accountId:'cash',categoryId:'groceries'});
 return s;
}
test('net worth reconstruction matches native ledger, preserves unknown valuation and never mutates data',()=>{
 const s=fixture(),before=JSON.stringify(s),history=netWorthHistory(s,date,3,'bank');
 assert.equal(history.length,3);assert.equal(history.at(-1).end,date);assert.equal(history.at(-1).netWorth,C.accountNetWorth(s,date).netWorth);
 for(const p of history){assert.equal(p.account.balance,C.accountBalances(s,p.end).find(a=>a.id==='bank').balance);assert.equal(p.netWorth,p.assets-p.liabilities)}
 assert.equal(JSON.stringify(s),before);
 const blank=mk();assert.equal(netWorthHistory(blank,date,12).length,1);
 blank.accounts.push({id:'unknown-eur',name:'Unknown euro',currency:'EUR',opening:10000,kind:'cash'});
 const unknown=netWorthHistory(blank,date,6).at(-1);assert.equal(unknown.netWorth,null);assert.ok(unknown.unvalued.includes('unknown-eur'));
});
test('savings surplus does not double-count transfers, withdrawals offset tracked contributions, historical targets are known only when saved',()=>{
 const s=fixture(),history=savingsHistory(s,date,3),current=history.points.at(-1),prior=history.points.at(-2);
 assert.equal(current.income,120000);assert.equal(current.netSpend,30000);assert.equal(current.surplus,90000);assert.equal(current.rate,75);assert.equal(current.netContributions,20000);assert.equal(current.target,10000);
 assert.equal(prior.netContributions,10000);assert.equal(prior.target,null);
 const y=savingsActivity(s,'2026-01-01',date);assert.equal(y.income,220000);assert.equal(y.netSpend,50000);assert.equal(y.surplus,170000);assert.equal(y.netContributions,30000);
});
test('recurring commitments reconcile precisely by type, exclude paid/unpaid overdue from future totals and handle remaining installments',()=>{
 const s=C.demoState(),before=JSON.stringify(s),d=commitmentsAnalysis(s,date);
 assert.equal(d.byKind.reduce((n,x)=>n+x.month,0),d.month);assert.equal(d.byKind.reduce((n,x)=>n+x.year,0),d.year);
 const due=C.occurrences(s,[date,...s.bills.map(b=>b.start)].sort()[0],d.nextYear,date).filter(o=>!['paid','skipped'].includes(o.status));
 for(const [key,rows] of [['overdue',due.filter(o=>o.dueDate<date)],['month',due.filter(o=>o.dueDate>=date&&o.dueDate<=d.nextMonth)],['year',due.filter(o=>o.dueDate>=date)]]){
  assert.equal(d[key],rows.reduce((n,o)=>n+o.usdMinor,0));
 }
 for(const i of d.installments)assert.equal(i.outstanding,C.installmentProgress(s,s.bills.find(b=>b.id===i.id),date).outstanding);
 assert.equal(JSON.stringify(s),before);
});
function root(){return {classList:{add(){}},innerHTML:'',querySelector(){return null},querySelectorAll(){return []}}}
test('financial health and commitments render separate expandable cards; private mode hides charts, amounts, percentages',()=>{
 const s=fixture(),r=root(),ctx={state:s,date,privacy:false,navigate(){}};
 renderFinancialHealth(r,ctx);assert.match(r.innerHTML,/Net worth &amp; account balances/);assert.match(r.innerHTML,/Savings performance/);assert.match(r.innerHTML,/v-health-plot/);assert.match(r.innerHTML,/\$900/);assert.match(r.innerHTML,/75\.0%/);
 ctx.privacy=true;renderFinancialHealth(r,ctx);assert.doesNotMatch(r.innerHTML,/v-health-plot|\$900|75\.0%/);assert.match(r.innerHTML,/Chart hidden in Private mode/);
 const c=commitmentsMarkup(C.demoState(),date,ctx);assert.match(c,/Recurring commitments/);assert.doesNotMatch(c,/\$[\d,]/);
});
test('spending changes rank by actual delta and allow matched year-over-year periods',()=>{
 const s=fixture(),r=root(),ctx={state:s,date,privacy:false,navigate(){}};
 const data=financialTrendData(s,date,{period:'cycle',compare:'year'});
 assert.equal(data.comparison.prior.start,'2025-12-27');assert.equal(data.comparison.prior.end,'2025-12-28');
 assert.equal(data.comparison.newest.net,30000);assert.equal(data.comparison.prior.net,2000);
 renderFinancialTrends(r,ctx,date,{period:'cycle',compare:'year',group:'category'});assert.match(r.innerHTML,/Year-over-year comparison/);assert.match(r.innerHTML,/What changed\?/);assert.match(r.innerHTML,/\+\$280/);assert.match(r.innerHTML,/1400\.0%/);
 ctx.privacy=true;renderFinancialTrends(r,ctx,date,{period:'cycle',compare:'year',group:'category'});assert.doesNotMatch(r.innerHTML,/1400\.0%|\+\$280/);
 const app=readFileSync(new URL('./app.js',import.meta.url),'utf8');for(const title of ['Financial overview','Spending analysis','Planning','Money management'])assert.ok(app.includes(title));
});
