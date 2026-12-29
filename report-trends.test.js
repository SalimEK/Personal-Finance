import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {trendReportWindows,comparableTrendWindows,financialTrendData,renderFinancialTrends} from './report-trends.js';
const asof='2026-12-29';
function fixture(){
 const s=C.createState();s.demo=true;s.settings.demoDate=asof;s.settings.payday=27;
 s.accounts=[{id:'bank',name:'Bank USD',currency:'USD',opening:0},{id:'lbp',name:'Cash LBP',currency:'LBP',opening:0,fx:'89500'}];
 for(let i=0;i<24;i++){
  const date=new Date(Date.UTC(2025,0+i,1)).toISOString().slice(0,7);
  const fx=i%2===0?'80000':'100000',lbp=Number(fx)*30;
  C.addTransaction(s,{type:'income',date:date+'-27',amount:200000+i*100,currency:'USD',accountId:'bank',payee:'Salary'});
  C.addTransaction(s,{type:'expense',date:date+'-28',amount:10000+i*100,currency:'USD',accountId:'bank',categoryId:'home',payee:'Rent',fixed:true});
  C.addTransaction(s,{type:'expense',date:date+'-'+String(Math.min(29,new Date(Date.UTC(2025,1+i,0)).getUTCDate())).padStart(2,'0'),amount:lbp,currency:'LBP',fx,accountId:'lbp',categoryId:'groceries',payee:i%2?'Demo Mart':'demo mart'});
  const expense=C.addTransaction(s,{type:'expense',date:date+'-10',amount:5000,currency:'USD',accountId:'bank',categoryId:'health',payee:'Doctor'});
  C.addTransaction(s,{type:'refund',date:date+'-20',amount:1000,currency:'USD',accountId:'bank',categoryId:'health',refundOf:expense.id,reimbursement:true,payee:'Insurance'});
  s.budgetPeriods[date+'-27']={budgets:{groceries:10000+i*100}};
 }
 // User's ongoing/default budget is not evidence of historical plans.
 s.budgets={groceries:123456};delete s.budgetPeriods['2026-11-27'];s.budgetPeriods['2026-10-27']={budgets:{groceries:0}};
 C.setDefaultExchangeRate(s,'250000');C.validateState(s);
 return s;
}

test('3/6/12 calendar and payday windows close prior periods; current uses as-of date',()=>{
 for(const period of ['month','cycle'])for(const count of [3,6,12]){
  const rows=trendReportWindows(asof,{period,count,payday:27});
  assert.equal(rows.length,count);assert.equal(rows[0].end,asof);assert.equal(rows[0].open,true);assert.ok(rows[0].fullEnd>asof);
  for(const row of rows.slice(1)){assert.equal(row.open,false);assert.equal(row.end,row.fullEnd)}
  for(let i=1;i<rows.length;i++)assert.equal(C.shiftDate(rows[i].end,1),rows[i-1].start);
  const closed=trendReportWindows(asof,{period,count,payday:27,basis:'closed'});assert.equal(closed.length,count);assert.ok(closed.every(r=>!r.open&&r.end===r.fullEnd&&r.end<asof));
 }
});

test('same-day comparison truncates both sides for shorter preceding month, including leap year',()=>{
 for(const [date,n] of [['2026-03-31',28],['2028-03-31',29]]){
  const [a,b]=trendReportWindows(date,{period:'month',count:3});
  const c=comparableTrendWindows(a,b);assert.equal(c.days,n);assert.equal(c.newest.end,'202'+date[3]+'-03-'+n);assert.equal(c.prior.end,'202'+date[3]+'-02-'+n);
  assert.equal(a.days,31);assert.equal(c.newest.days,c.prior.days);
 }
 const a=trendReportWindows('2028-03-31',{period:'cycle',payday:31,count:3});const c=comparableTrendWindows(a[0],a[1]);assert.equal(c.days,1);assert.equal(c.newest.end,'2028-03-31');assert.equal(c.prior.end,'2028-02-29');
});

test('24-month populated source produces exact actual gross/net/income/surplus and historical FX; historical limits never fabricated',()=>{
 const s=fixture(),snapshot=JSON.stringify(s),results=financialTrendData(s,asof,{period:'cycle',count:12});
 assert.equal(results.rows.length,12);assert.ok(results.rows.every(r=>r.hasRecords));
 const [current,prior,older]=results.rows;
 assert.equal(current.income,202300);assert.equal(current.gross,15300);assert.equal(current.net,15300);assert.equal(current.surplus,187000);assert.equal(current.flexible,3000);assert.equal(current.budgetedFlexible,3000);
 assert.equal(current.budget.amount,12300);assert.equal(prior.budget.amount,null);assert.equal(older.budget.amount,0);
 assert.equal(prior.budgetedFlexible,null);assert.equal(older.budgetedFlexible,3000);assert.equal(prior.gross,20200);assert.equal(prior.net,19200);assert.equal(prior.reimbursement,1000);
 assert.equal(results.comparison.days,3);assert.equal(results.comparison.prior.net,15200);assert.equal(results.comparison.newest.net,15300);
 for(const row of results.rows){assert.equal(row.net,row.gross-row.refund-row.reimbursement);assert.equal(row.surplus,row.income-row.net)}
 assert.equal(financialTrendData(s,asof,{period:'month',count:12}).rows.every(r=>r.budget.amount===null),true);
 assert.equal(JSON.stringify(s),snapshot);
});

test('existing default flexible budget applies to current cycle only; historical empty and explicit zero are distinct',()=>{
 const s=fixture();delete s.budgetPeriods['2026-12-27'];delete s.budgetPeriods['2026-11-27'];
 const rows=financialTrendData(s,asof,{count:3}).rows;assert.equal(rows[0].budget.amount,123456);assert.equal(rows[1].budget.amount,null);assert.equal(rows[2].budget.amount,0);
 const empty=C.createState();const r=financialTrendData(empty,asof,{count:3});assert.ok(r.rows.every(x=>!x.hasRecords&&x.net===null&&x.income===null&&x.budget.amount===null));
});

test('expense filters never represent whole income or mismatched budget; split native amounts are allocated exactly',()=>{
 const s=fixture(),base=financialTrendData(s,asof,{category:'home'}).rows[0];
 C.addTransaction(s,{type:'expense',date:'2026-12-29',amount:10000,currency:'USD',accountId:'bank',categoryId:'groceries',payee:'QA' ,allocations:[{categoryId:'groceries',amount:7000},{categoryId:'home',amount:3000}],payments:[{accountId:'bank',amount:6000},{accountId:'lbp',amount:4000000,fx:'100000'}]});
 const result=financialTrendData(s,asof,{category:'home',count:6}).rows[0];
 assert.equal(result.net,base.net+3000);assert.equal(result.income,null);assert.equal(result.surplus,null);assert.equal(result.budget.amount,null);
 const lbp=financialTrendData(s,asof,{category:'home',account:'lbp'}).rows[0];assert.equal(lbp.net,1200);assert.equal(lbp.budget.amount,null);assert.equal(lbp.transactions.length,1);
});

test('full UI supports filter, chart, period controls and exact allocated drilldown; Private mode masks values and scales',()=>{
 const s=fixture(),f={period:'cycle',count:3,basis:'elapsed'},handlers={},ctx={state:s,privacy:false,openEntry:o=>ctx.opened=o};
 let fake=null;
 const root={innerHTML:'',querySelector(){return null},querySelectorAll(sel){return fake?.selector===sel?[{dataset:fake.dataset,value:fake.value,addEventListener(_,fn){handlers.click=fn}}]:[]}};
 const render=()=>renderFinancialTrends(root,ctx,asof,f);
 render();assert.match(root.innerHTML,/Financial trends/);assert.match(root.innerHTML,/Income &amp; spending/);assert.match(root.innerHTML,/Through 29 Dec 2026/);assert.match(root.innerHTML,/\$2,023/);assert.match(root.innerHTML,/Same elapsed days · 3 days per period/);
 fake={selector:'[data-trend-count]',dataset:{trendCount:'12'}};render();handlers.click();assert.equal(f.count,12);assert.equal((root.innerHTML.match(/data-trend-drill=/g)||[]).length,12);
 fake={selector:'[data-trend-chart]',dataset:{trendChart:'budget'}};render();handlers.click();assert.match(root.innerHTML,/Recorded limit/);assert.match(root.innerHTML,/No recorded budget/);
 fake={selector:'[data-trend-drill]',dataset:{trendDrill:'2026-12-27'}};render();handlers.click();assert.match(root.innerHTML,/Period detail/);assert.match(root.innerHTML,/Matching transactions/);
 const id=s.transactions.find(t=>t.date==='2026-12-29').id;
 fake={selector:'[data-trend-entry]',dataset:{trendEntry:id}};render();handlers.click();assert.deepEqual(ctx.opened,{transactionId:id});
 ctx.privacy=true;render();assert.match(root.innerHTML,/Amounts and chart proportions hidden/);assert.doesNotMatch(root.innerHTML,/\$[\d,]|style="[^"]*width:|background:#bd6574/);
});
