import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {cashFlowForecast,renderForecast} from './forecast.js';
const date='2026-12-28';
function base(asof=date){
 const s=C.createState();s.demo=true;s.settings.demoDate=asof;s.settings.payday=27;s.settings.expectedIncome=50000;C.setDefaultExchangeRate(s,'89500');
 s.accounts=[
  {id:'bank',name:'Fictional bank USD',currency:'USD',kind:'checking',opening:100000},
  {id:'cash',name:'Fictional cash LBP',currency:'LBP',kind:'cash',opening:8950000},
  {id:'savings',name:'Fictional savings',currency:'USD',kind:'savings',opening:200000},
  {id:'closed',name:'Fictional closed',currency:'USD',kind:'checking',opening:0,archived:true}
 ];
 return s;
}
function bill(s,extra={}){
 return C.upsertBill(s,{id:'rent',name:'Office rent',start:'2026-12-27',day:27,frequency:'monthly',currency:'USD',amount:60000,fx:1,accountId:'bank',categoryId:'home',...extra});
}
function fixture(){
 const s=base();
 C.addTransaction(s,{type:'income',date:'2026-12-27',currency:'USD',amount:50000,accountId:'bank',payee:'Fictional employer'});
 C.addTransaction(s,{type:'expense',date,currency:'USD',amount:10000,accountId:'bank',categoryId:'groceries',payee:'Grocer'});
 bill(s);
 bill(s,{id:'internet',name:'Utility',start:date,day:28,currency:'LBP',amount:895000,fx:'89500',accountId:'cash',categoryId:'bills'});
 C.payOccurrence(s,'internet@2026-12-28',{date,accountId:'cash',currency:'LBP',amount:895000,fx:'89500'});
 bill(s,{id:'installments',name:'Fixture installments',start:'2026-12-30',frequency:'custom',interval:{count:2,unit:'weeks'},kind:'installment',amount:20000,installmentPlan:{total:38000,firstAmount:20000,regularAmount:10000,finalAmount:8000,remainingCount:2}});
 C.payOccurrence(s,'installments@2026-12-30',{date,accountId:'bank',currency:'USD',amount:20000});
 bill(s,{id:'legacy',name:'Unpaid old invoice',start:'2026-12-01',day:1,amount:5000,accountId:'closed',active:false,end:'2026-12-01'});
 bill(s,{id:'skip',name:'Cancelled historical payment',start:'2026-12-05',day:5,amount:9000,active:false,end:'2026-12-05'});
 C.setOccurrenceStatus(s,'skip@2026-12-05','skipped');
 return s;
}
test('forecast is a pure scenario using actual ledger, early-paid exclusions, overdue due now, future custom installments, closed obligations and strictly future income',()=>{
 const s=fixture(),original=JSON.stringify(s),f=cashFlowForecast(s,{months:1});
 assert.equal(f.end,'2027-01-28');
 assert.equal(f.starting.total.usd,329000);assert.equal(f.starting.spendable.usd,129000);
 assert.equal(f.totals.commitments.usd,144000);assert.equal(f.totals.commitments.count,6);
 assert.equal(f.totals.overdue.usd,65000);assert.equal(f.totals.overdue.count,2);
 assert.deepEqual(f.income.map(e=>[e.date,e.amount,e.accountId]),[['2027-01-27',50000,null]]);
 assert.deepEqual(f.commitments.filter(x=>x.kind==='installment').map(e=>[e.dueDate,e.amount]),[['2027-01-13',10000],['2027-01-27',8000]]);
 assert.ok(!f.commitments.some(e=>['internet@2026-12-28','installments@2026-12-30','skip@2026-12-05'].includes(e.id)));
 assert.equal(f.commitments.find(x=>x.id==='rent@2026-12-27').date,date);
 assert.equal(f.commitments.find(x=>x.id==='legacy@2026-12-01').needsAccount,true);
 assert.equal(f.accounts.find(a=>a.id==='bank').projected,-18000);assert.equal(f.accounts.find(a=>a.id==='bank').firstNegative,'2027-01-27');
 assert.equal(f.accounts.find(a=>a.id==='cash').projected,7160000);
 assert.equal(f.ending.unassignedUSD,45000);assert.equal(f.ending.total.usd,235000);assert.equal(f.ending.spendable.usd,35000);
 assert.equal(f.monthly.length,1);assert.equal(f.monthly[0].totals.commitments.usd,144000);assert.equal(f.monthly[0].totals.income.usd,50000);assert.equal(f.monthly[0].totals.net,-94000);assert.equal(JSON.stringify(s),original);
});
test('income remains unassigned unless explicitly directed, never scales another account implicitly, same-day closing net does not invent intraday shortage',()=>{
 const s=fixture(),without=cashFlowForecast(s,{months:1,includeIncome:false}),assigned=cashFlowForecast(s,{months:1,incomeAccountId:'bank'});
 assert.equal(without.totals.income.usd,0);assert.equal(without.ending.total.usd,185000);assert.equal(without.ending.spendable.usd,-15000);assert.equal(without.firstSpendableShortfall,'2027-01-27');
 assert.equal(assigned.accounts.find(a=>a.id==='bank').projected,32000);assert.equal(assigned.accounts.find(a=>a.id==='bank').firstNegative,null);
 assert.equal(assigned.ending.unassignedUSD,-5000);assert.equal(assigned.ending.total.usd,235000);
 const savings=cashFlowForecast(s,{months:1,incomeAccountId:'savings'});
 assert.equal(savings.accounts.find(a=>a.id==='savings').projected,250000);assert.equal(savings.ending.spendable.usd,-15000);assert.equal(savings.ending.total.usd,235000);
 const cash=cashFlowForecast(s,{months:1,incomeAccountId:'cash'});
 assert.equal(cash.accounts.find(a=>a.id==='cash').projected,7160000+44750000);assert.equal(cash.ending.total.usd,235000);
 assert.throws(()=>cashFlowForecast(s,{months:1,incomeAccountId:'closed'}),/active receiving account/i);
});
test('future payday estimates consult per-period income override and never add today or old salary; month-end payday clamps correctly',()=>{
 const s=base('2027-01-31');s.settings.payday=31;s.settings.expectedIncome=10000;
 C.addTransaction(s,{type:'income',date:'2027-01-31',currency:'USD',amount:10000,accountId:'bank',payee:'Fictional employer'});
 s.budgetPeriods['2027-02-28']={expectedIncome:12000};s.budgetPeriods['2027-03-31']={expectedIncome:0};
 const r=cashFlowForecast(s,{months:3});
 assert.equal(r.end,'2027-04-30');
 assert.deepEqual(r.income.map(x=>[x.date,x.amount]),[['2027-02-28',12000],['2027-04-30',10000]]);
 assert.deepEqual(r.monthly.map(x=>x.date),['2027-02-28','2027-03-31','2027-04-30']);
 assert.equal(r.totals.income.usd,22000);
 const before=JSON.stringify(s);for(const n of [1,3,6,12])assert.equal(cashFlowForecast(s,{months:n}).monthly.length,n);assert.equal(JSON.stringify(s),before);
 assert.throws(()=>cashFlowForecast(s,{months:2}),/1, 3, 6 or 12/);
});
test('scenario rate recalculates native cross-currency projected payments, does not rewrite history or stored valuation overrides',()=>{
 const s=base();s.accounts.find(a=>a.id==='cash').fx='85000';
 bill(s,{id:'cross',name:'USD bill via LBP',start:'2027-01-01',day:1,amount:2500,fx:'80000',accountId:'cash'});
 bill(s,{id:'cross2',name:'LBP bill via USD',start:'2027-01-05',day:5,amount:900000,currency:'LBP',fx:'80000',accountId:'bank'});
 const before=JSON.stringify(s),r=cashFlowForecast(s,{months:1,includeIncome:false,fx:'90,000'});
 assert.equal(r.fx,'90000');assert.equal(r.accounts.find(a=>a.id==='cash').projected,8950000-2250000);
 assert.equal(r.accounts.find(a=>a.id==='bank').projected,100000-1000);
 assert.equal(r.totals.commitments.usd,3500);assert.equal(s.bills[0].fx,'80000');assert.equal(JSON.stringify(s),before);
 assert.throws(()=>cashFlowForecast(s,{months:1,fx:'0'}),/exchange rate/i);
});
test('missing scenario FX marks aggregates and cross-currency account projections unknown instead of treating pounds as zero',()=>{
 const s=base();delete s.settings.fx;
 bill(s,{id:'known',name:'Native LBP bill',start:'2027-01-01',day:1,amount:895000,currency:'LBP',fx:'89500',accountId:'cash'});
 const a=cashFlowForecast(s,{months:1,includeIncome:false});
 assert.equal(a.accounts.find(x=>x.id==='cash').projected,8055000);assert.equal(a.starting.total.usd,null);assert.equal(a.ending.total.usd,null);assert.equal(a.totals.commitments.usd,null);assert.equal(a.totals.commitments.unknownCount,1);
 bill(s,{id:'cross',name:'Foreign USD bill',start:'2027-01-10',day:10,amount:1000,currency:'USD',fx:'89500',accountId:'cash'});
 const b=cashFlowForecast(s,{months:1,includeIncome:false});
 assert.equal(b.accounts.find(x=>x.id==='cash').projected,null);assert.equal(b.accounts.find(x=>x.id==='cash').unknownFrom,'2027-01-10');assert.equal(b.ending.spendable.usd,null);
 assert.equal(b.accounts.find(x=>x.id==='bank').projected,100000);assert.equal(b.totals.commitments.knownUSD,1000);
});
test('flexible budget scenario independently prorates current remaining budget and future cycle-specific budget, excluded by default',()=>{
 const s=base('2026-12-15');s.settings.payday=1;C.addTransaction(s,{type:'expense',date:'2026-12-10',currency:'USD',amount:1000,accountId:'bank',categoryId:'groceries',payee:'Fictional grocer'});
 s.budgets={groceries:3100};s.budgetPeriods['2027-01-01']={budgets:{groceries:3100},expectedIncome:0};
 const scenario=cashFlowForecast(s,{months:1,includeIncome:false,includeFlexible:true});
 assert.equal(scenario.flexible.length,31);assert.equal(scenario.totals.flexible.usd,3600);assert.equal(scenario.flexible.filter(x=>x.date.startsWith('2026-12')).reduce((n,x)=>n+x.amount,0),2100);
 assert.equal(scenario.flexible.filter(x=>x.date.startsWith('2027-01')).reduce((n,x)=>n+x.amount,0),1500);
 assert.equal(scenario.flexible[0].date,'2026-12-16');assert.equal(scenario.flexible.at(-1).date,'2027-01-15');
 assert.equal(scenario.ending.unassignedUSD,-3600);assert.equal(scenario.accounts.find(x=>x.id==='bank').projected,99000);
 assert.equal(cashFlowForecast(s,{months:1,includeIncome:false}).totals.flexible.usd,0);
});
test('rendered forecast hides amounts and shortfall signs in private mode, uses same account selectors and forecast options without mutating state',()=>{
 const s=fixture(),before=JSON.stringify(s),root={innerHTML:'',classList:{add(){}},querySelector(){return null}};
 renderForecast(root,{state:s,date,privacy:false,navigate(){throw Error('Unexpected navigation');}},{forecastMonths:1});
 assert.match(root.innerHTML,/Cash-flow forecast/);assert.match(root.innerHTML,/Unassigned · combined only/);assert.match(root.innerHTML,/Negative projected balance/);
 assert.match(root.innerHTML,/\$350\.00/);assert.match(root.innerHTML,/\$2,350\.00/);
 for(const month of [1,3,6,12])assert.match(root.innerHTML,new RegExp('value="'+month+'"'));
 assert.doesNotMatch(root.innerHTML,/value="closed"/);assert.match(root.innerHTML,/Reassign from Fictional closed/);assert.match(root.innerHTML,/View interval details/);assert.match(root.innerHTML,/Projected monthly spendable balance trend/);
 renderForecast(root,{state:s,date,privacy:true,navigate(){}},{forecastMonths:1});
 assert.match(root.innerHTML,/••••/);assert.doesNotMatch(root.innerHTML,/\$350\.00|\$2,350\.00|LBP\s+7,160,000|Negative projected balance|Projected spendable shortfall|<svg/);
 assert.equal(JSON.stringify(s),before);
});
test('forecast controls recalculate locally and reject invalid scenario without writes',()=>{
 const s=fixture(),before=JSON.stringify(s),nodes={};
 class Node {constructor(){this.value='';this.checked=false;this.hidden=true;}addEventListener(type,listener){this['on'+type]=listener;}}
 const root={_html:'',classList:{add(){}},set innerHTML(v){this._html=v;for(const k of Object.keys(nodes))delete nodes[k];for(const m of v.matchAll(/data-forecast-([\w-]+)/g))nodes[m[1]]??=new Node();},get innerHTML(){return this._html},querySelector(selector){return nodes[selector.match(/data-forecast-([\w-]+)/)?.[1]]||null;}};
 renderForecast(root,{state:s,date,privacy:false,navigate(){}},{forecastMonths:1});
 nodes.months.value='12';nodes.fx.value='90000';nodes.income.checked=false;nodes.flexible.checked=true;nodes['income-account'].value='bank';nodes.apply.onclick();
 assert.match(root.innerHTML,/Projection at 28 Dec 2027/);assert.match(root.innerHTML,/Estimated flexible spending/);assert.equal(JSON.stringify(s),before);
 nodes.months.value='3';nodes.fx.value='0';nodes.income.checked=true;nodes.flexible.checked=false;nodes['income-account'].value='bank';nodes.apply.onclick();assert.equal(nodes.error.hidden,false);assert.match(nodes.error.textContent,/exchange rate/i);assert.equal(JSON.stringify(s),before);
});

test('monthly interval sums reconcile exactly to whole horizon, include overdue today once, and drillable details retain classifications',()=>{
 const s=fixture(),f=cashFlowForecast(s,{months:6,includeFlexible:true});
 for(const key of ['income','commitments','flexible'])assert.equal(f.monthly.reduce((n,m)=>n+m.totals[key].usd,0),f.totals[key].usd);
 assert.equal(f.monthly.reduce((n,m)=>n+m.totals.net,0),f.totals.income.usd-f.totals.commitments.usd-f.totals.flexible.usd);
 const all=f.monthly.flatMap(m=>m.events.map(ev=>ev.id));assert.equal(new Set(all).size,all.length);assert.equal(all.length,f.commitments.length+f.income.length);
 assert.ok(f.monthly[0].events.some(e=>e.id==='rent@2026-12-27'));assert.ok(f.monthly.slice(1).every(m=>!m.events.some(e=>e.overdue)));
 for(let i=1;i<f.monthly.length;i++)assert.equal(f.monthly[i].periodStart,C.shiftDate(f.monthly[i-1].date,1));
 const root={innerHTML:'',classList:{add(){}},querySelector(){return null}};renderForecast(root,{state:s,date,privacy:false,navigate(){}});
 assert.match(root.innerHTML,/Projection at 28 Jun 2027/);assert.equal((root.innerHTML.match(/View interval details/g)||[]).length,6);
});
test('fully populated 14-account, 12-month forecast reconciles native balances and monthly subtotals at every horizon without altering hundreds of posted movements',()=>{
 const s=C.createState();s.demo=true;s.settings.demoDate=date;s.settings.expectedIncome=123456;C.setDefaultExchangeRate(s,'89500');
 const types=['checking','cash','digital','savings','card','reserve','other'],starting={},expectedCosts={};
 for(const currency of ['USD','LBP'])for(const [i,kind] of types.entries()){
  const id=kind+currency,opening=currency==='USD'?(kind==='card'?-1000:123456+i*1000):(kind==='card'?-10000000:123456789+i*100000);
  s.accounts.push({id,name:kind+' '+currency,currency,kind,opening,includeInSpendable:!['savings','reserve'].includes(kind)});
  for(let m=1;m<=12;m++){
   const posted='2026-'+String(m).padStart(2,'0')+'-10',amount=currency==='USD'?1000+i:895000+i*895;
   C.addTransaction(s,{id:id+'-income'+m,type:'income',date:posted,currency,fx:'89500',amount,accountId:id,payee:'Employer fixture'});
   C.addTransaction(s,{id:id+'-expense'+m,type:'expense',date:posted,currency,fx:'89500',amount:Math.floor(amount/2),accountId:id,payee:'Vendor fixture',categoryId:'home'});
  }
  const cost=currency==='USD'?2500+i*200:2237500+i*179000;
  bill(s,{id:'monthly-'+id,name:'Monthly '+id,start:'2026-12-15',day:15,amount:cost,currency,fx:'89500',accountId:id});
  const actual=C.accountBalances(s,date).find(a=>a.id===id).balance;starting[id]=actual;expectedCosts[id]=cost;
 }
 const before=JSON.stringify(s),rate=90000,usd=(n,c)=>c==='USD'?n:Math.sign(n)*Math.round(Math.abs(n)*100/rate);
 assert.equal(s.transactions.length,336);assert.equal(C.validateState(s),true);
 for(const months of [1,3,6,12]){
  const r=cashFlowForecast(s,{months,fx:String(rate)});let combined=months*123456,spendable=combined,totalCommitted=0;
  for(const a of r.accounts){const want=starting[a.id]-(months+1)*expectedCosts[a.id];assert.equal(a.projected,want);const converted=usd(want,a.currency);combined+=converted;if(a.spendable)spendable+=converted;totalCommitted+=(months+1)*usd(expectedCosts[a.id],a.currency);}
  assert.equal(r.totals.commitments.count,14*(months+1));assert.equal(r.totals.overdue.count,14);
  assert.equal(r.totals.commitments.usd,totalCommitted);assert.equal(r.ending.total.usd,combined);assert.equal(r.ending.spendable.usd,spendable);
  assert.equal(r.monthly.reduce((n,m)=>n+m.totals.commitments.usd,0),totalCommitted);assert.equal(r.monthly.length,months);
 }
 assert.equal(JSON.stringify(s),before);
});

test('forecast uses actual recurring bills and category estimates rather than obsolete caps',()=>{
 const s=base();bill(s);s.settings.flexibleSpendingLimit=25000;s.settings.plannedBillsTotal=80000;s.budgets={groceries:10000};
 const r=cashFlowForecast(s,{date,months:1,includeIncome:false,includeFlexible:true});
 assert.equal(r.commitments.filter(e=>e.kind==='planned').length,0);
 assert.ok(r.flexible.reduce((n,e)=>n+e.amount,0)>0);
 assert.ok(r.flexible.reduce((n,e)=>n+e.amount,0)<25000);
 assert.equal(s.transactions.length,0);
});
test('future income scenario override never changes actual balances or saved estimate',()=>{
 const s=base(),before=JSON.stringify(s);
 const r=cashFlowForecast(s,{date,months:1,expectedIncome:123400});
 assert.equal(r.income[0].amount,123400);assert.equal(JSON.stringify(s),before);
 assert.equal(cashFlowForecast(s,{date,months:1,expectedIncome:0}).income.length,0);
});
