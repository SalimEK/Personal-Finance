// Read-only cash-flow scenarios. No projected movement is ever posted to the ledger.
import * as C from './core.js';
import {commitmentsMarkup} from './health-insights.js';
const MONTHS=[1,3,6,12];
const isClosed=a=>!!a&&(a.archived||a.active===false);
const isSpendable=a=>!isClosed(a)&&a.includeInSpendable!==false&&!['savings','reserve'].includes(a.kind);
const sum=(xs,fn=x=>x)=>xs.reduce((n,x)=>safe(n+fn(x)),0);
const safe=n=>{if(!Number.isSafeInteger(n))throw Error('Forecast amount is too large.');return n;};
const difference=(a,b)=>Math.round((new Date(b+'T00:00:00Z')-new Date(a+'T00:00:00Z'))/86400000);
function monthFrom(d,n){
 const t=new Date(d+'T00:00:00Z'),day=t.getUTCDate();
 t.setUTCDate(1);t.setUTCMonth(t.getUTCMonth()+n);
 const end=new Date(t.getTime());end.setUTCMonth(end.getUTCMonth()+1,0);
 t.setUTCDate(Math.min(day,end.getUTCDate()));
 const result=t.toISOString().slice(0,10);
 if(!/^\d{4}-\d\d-\d\d$/.test(result))throw Error('Forecast date is outside the supported calendar.');
 return result;
}
const fxAmount=(n,from,to,rates)=>from===to||n===0?n:C.foreignCurrencies(from,to).every(code=>Object.hasOwn(rates,code))?C.convertMoney(n,from,to,rates):null;
const scenarioRates=(s,options)=>Object.fromEntries(C.availableCurrencies(s).filter(code=>code!=='USD').flatMap(code=>{
 const input=options.rates&&Object.hasOwn(options.rates,code)?options.rates[code]:code==='LBP'&&options.fx!==undefined?options.fx:C.currencyRate(s,code);
 const rate=C.normalizeRate(input,code);
 return rate?[[code,rate]]:[];
}));
function eventTotals(events,fx){
 let knownUSD=0,unknownCount=0;
 for(const ev of events){const amount=fxAmount(ev.amount,ev.currency,'USD',fx);if(amount===null)unknownCount++;else knownUSD=safe(knownUSD+amount);}
 return {usd:unknownCount?null:knownUSD,knownUSD,unknownCount,count:events.length};
}
// Future budget usage is an explicit aggregate-only scenario: the remaining
// current-cycle budget is spread over future days; complete future cycles
// spread their configured budget across the pay cycle, prorated at the horizon.
function flexibleEvents(s,date,end){
 const events=[];
 let cycle=C.cycleFor(date,s.settings.payday);
 while(cycle.start<=end){
  const budget=C.cycleSpendingPlan(s,cycle.start).limit;
  const current=cycle.start<=date;
  const spent=current?Math.max(0,C.spendingReport(s,{start:cycle.start,end:date,flexibleOnly:true}).flexibleSpent):0;
  const amount=Math.max(0,budget-spent);
  const first=current?C.shiftDate(date,1):cycle.start;
  const count=difference(first,cycle.end)+1;
  if(amount&&count>0){
   const daily=Math.floor(amount/count),extra=amount%count,last=cycle.end<end?cycle.end:end;
   for(let i=0,day=first;day<=last;i++,day=C.shiftDate(day,1)){
    const value=daily+(i<extra?1:0);
    if(value)events.push({id:'budget@'+day,type:'flexible',date:day,name:'Estimated flexible spending',amount:value,currency:'USD',accountId:null,estimated:true});
   }
  }
  cycle=C.cycleFor(cycle.next,s.settings.payday);
 }
 return events;
}
function incomeEvents(s,date,end,accountId,expectedIncome){
 const events=[];
 for(let day=C.cycleFor(date,s.settings.payday).next;day<=end;day=C.cycleFor(day,s.settings.payday).next){
  // The pay cycle underway (including today's payday) is never added again.
  const amount=expectedIncome??s.budgetPeriods?.[day]?.expectedIncome??s.settings.expectedIncome??0;
  if(amount>0)events.push({id:'income@'+day,type:'income',date:day,name:'Estimated payday income',amount,currency:'USD',accountId,estimated:true});
 }
 return events;
}
function commitmentEvents(s,date,end){
 // Include old unpaid occurrences and historical snapshots exactly once.
 const earliest=[date,...s.bills.map(b=>b.start),...Object.values(s.occurrenceSnapshots||{}).map(o=>o.dueDate),...s.transactions.filter(t=>t.occurrence).map(t=>t.occurrence.dueDate)].sort()[0];
 return C.occurrences(s,earliest,end,date).filter(o=>!['paid','skipped'].includes(o.status)).map(o=>{
  const account=s.accounts.find(a=>a.id===o.accountId);
  const assigned=account&&!isClosed(account);
  return {id:o.id,type:'commitment',name:o.name,date:o.dueDate<date?date:o.dueDate,dueDate:o.dueDate,amount:o.amount,currency:o.currency,accountId:assigned?o.accountId:null,sourceAccountId:o.accountId,sourceAccountName:account?.name||'Missing account',needsAccount:!assigned,overdue:o.dueDate<date,status:o.status,kind:o.kind||'repeat',estimated:o.amountType==='variable'};
 });
}
function valuation(accounts,unassignedUSD,unassignedUnknown,fx,onlySpendable=false){
 let knownUSD=unassignedUSD,complete=!unassignedUnknown;
 const unknownAccounts=[];
 for(const a of accounts.values()){
  if(isClosed(a)||(onlySpendable&&!isSpendable(a)))continue;
  const value=a.projected===null?null:fxAmount(a.projected,a.currency,'USD',fx);
  if(value===null){complete=false;unknownAccounts.push(a.id);}
  else knownUSD=safe(knownUSD+value);
 }
 return {usd:complete?knownUSD:null,knownUSD,complete,unknownAccounts,unassignedUnknown:!!unassignedUnknown};
}
function snapshot(accounts,unassignedUSD,unassignedUnknown,fx,date){
 return {date,total:valuation(accounts,unassignedUSD,unassignedUnknown,fx),spendable:valuation(accounts,unassignedUSD,unassignedUnknown,fx,true),unassignedUSD:unassignedUnknown?null:unassignedUSD};
}
/**
 * Build an immutable hypothetical forecast from today's posted account balances.
 * Optional scenario rates apply to projected foreign-currency amounts, independent of past
 * transaction rates. No fallback silently guesses a rate or salary destination.
 */
export function cashFlowForecast(s,options={}){
 const date=options.date??s.settings.demoDate??C.today();
 const startCycle=C.cycleFor(date,s.settings.payday); // also validates civil date
 const months=Number(options.months??3);
 if(!MONTHS.includes(months))throw Error('Choose a 1, 3, 6 or 12 month horizon.');
 const end=monthFrom(date,months);
 const rates=scenarioRates(s,options),fx=rates.LBP||'';
 const includeIncome=options.includeIncome!==false,includeFlexible=!!options.includeFlexible;
 let incomeAccountId=options.incomeAccountId||null;
 if(!includeIncome)incomeAccountId=null;
 if(incomeAccountId&&!s.accounts.some(a=>a.id===incomeAccountId&&!isClosed(a)))throw Error('Choose an active receiving account or leave expected income unassigned.');
 const sourceBalances=C.accountBalances(s,date);
 const accounts=new Map(sourceBalances.map(a=>[a.id,{id:a.id,name:a.name,currency:a.currency,kind:a.kind,archived:!!isClosed(a),includeInSpendable:a.includeInSpendable,opening:a.balance,projected:a.balance,firstNegative:a.balance<0&&!isClosed(a)?date:null,lowest:a.balance,unknownFrom:null,commitments:0,estimatedIncome:0}]));
 const commitments=commitmentEvents(s,date,end);
 // Include only the excess of the known-bill envelope over recorded schedules.
 // It has no real due date/account, so forecast as an unassigned cycle-end estimate.
 for(let cy=C.cycleFor(date,s.settings.payday);cy.end<=end;cy=C.cycleFor(cy.next,s.settings.payday)){
  const plan=C.cycleSpendingPlan(s,cy.start);
  if(plan.plannedBills==null)continue;
  const current=cy.start<=date;
  const extra=current?C.derive(s,date).additionalBillReserve:Math.max(0,plan.plannedBills-sum(C.occurrences(s,cy.start,cy.end,date).filter(o=>o.status!=='skipped'),o=>o.usdMinor));
  if(extra)commitments.push({id:'planned-bills@'+cy.start,type:'commitment',name:'Additional planned bills',date:cy.end,amount:extra,currency:'USD',accountId:null,estimated:true,kind:'planned'});
 }
 if(options.expectedIncome!==undefined&&options.expectedIncome!==null&&(!Number.isSafeInteger(options.expectedIncome)||options.expectedIncome<0))throw Error('Enter a valid expected income.');
 const income=includeIncome?incomeEvents(s,date,end,incomeAccountId,options.expectedIncome):[],flexible=includeFlexible?flexibleEvents(s,date,end):[];
 const events=[...commitments,...income,...flexible].sort((a,b)=>a.date.localeCompare(b.date)||a.type.localeCompare(b.type)||a.id.localeCompare(b.id));
 const byDate=new Map();
 for(const ev of events){if(!byDate.has(ev.date))byDate.set(ev.date,[]);byDate.get(ev.date).push(ev);}
 const starting=snapshot(accounts,0,false,rates,date);
 const checkpoints=new Map(Array.from({length:months},(_,i)=>[monthFrom(date,i+1),i+1]));
 const days=[...new Set([date,end,...byDate.keys(),...checkpoints.keys()])].sort();
 const points=[],monthly=[];
 let unassignedUSD=0,unassignedUnknown=false,firstSpendableShortfall=starting.spendable.usd!==null&&starting.spendable.usd<0?date:null,
  lowestSpendable=starting.spendable.usd,start=starting.total.usd,lowestCombined=start,firstCombinedShortfall=start!==null&&start<0?date:null;
 for(const day of days){
  for(const ev of byDate.get(day)||[]){
   const sign=ev.type==='income'?1:-1;
   const account=ev.accountId&&accounts.get(ev.accountId);
   const usd=fxAmount(ev.amount,ev.currency,'USD',rates);
   ev.usdMinor=usd;
   if(account){
    const native=fxAmount(ev.amount,ev.currency,account.currency,rates);
    ev.nativeAmount=native;ev.nativeCurrency=account.currency;
    if(ev.type==='commitment')account.commitments++;
    if(ev.type==='income')account.estimatedIncome++;
    if(native===null){account.projected=null;account.unknownFrom??=day;}
    else if(account.projected!==null)account.projected=safe(account.projected+sign*native);
   }else{
    ev.nativeAmount=null;ev.nativeCurrency=null;
    if(usd===null)unassignedUnknown=true;
    else unassignedUSD=safe(unassignedUSD+sign*usd);
   }
  }
  // Daily closing balances: same-day income may cover same-day bills, but
  // exact bank-clearing order is not estimated. Negative indicators are daily.
  for(const a of accounts.values())if(!isClosed(a)&&a.projected!==null){
   a.lowest=Math.min(a.lowest,a.projected);
   if(a.projected<0&&!a.firstNegative)a.firstNegative=day;
  }
  const point=snapshot(accounts,unassignedUSD,unassignedUnknown,rates,day);points.push(point);
  const spendable=point.spendable.usd,total=point.total.usd;
  if(spendable!==null){
   lowestSpendable=lowestSpendable===null?spendable:Math.min(lowestSpendable,spendable);
   if(spendable<0&&!firstSpendableShortfall)firstSpendableShortfall=day;
  }
  if(total!==null){
   lowestCombined=lowestCombined===null?total:Math.min(lowestCombined,total);
   if(total<0&&!firstCombinedShortfall)firstCombinedShortfall=day;
  }
  if(checkpoints.has(day))monthly.push({...point,month:checkpoints.get(day)});
 }
 // Each monthly checkpoint covers a disjoint interval. The first includes
 // today's overdue commitments; later intervals start after the last checkpoint.
 for(let i=0;i<monthly.length;i++){
  const m=monthly[i];
  m.periodStart=i===0?date:C.shiftDate(monthly[i-1].date,1);
  const interval=events.filter(ev=>ev.date>=m.periodStart&&ev.date<=m.date);
  const commitments=eventTotals(interval.filter(ev=>ev.type==='commitment'),rates);
  const income=eventTotals(interval.filter(ev=>ev.type==='income'),rates);
  const flexible=eventTotals(interval.filter(ev=>ev.type==='flexible'),rates);
  const expenses=commitments.usd===null||flexible.usd===null?null:safe(commitments.usd+flexible.usd);
  const net=expenses===null||income.usd===null?null:safe(income.usd-expenses);
  m.totals={commitments,income,flexible,expenses,net};
  m.events=interval.filter(ev=>ev.type!=='flexible');
 }
 const ending=points.at(-1);
 return {date,end,months,fx,rates,includeIncome,includeFlexible,incomeAccountId,startCycle,
  starting,ending,points,monthly,accounts:[...accounts.values()].map(a=>({...a,spendable:isSpendable(a)})),events,commitments,income,flexible,
  totals:{commitments:eventTotals(commitments,rates),overdue:eventTotals(commitments.filter(ev=>ev.overdue),rates),income:eventTotals(income,rates),flexible:eventTotals(flexible,rates)},
  firstSpendableShortfall,lowestSpendable,firstCombinedShortfall,lowestCombined};
}

const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const titleDate=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const currencyText=(ctx,n,c='USD')=>ctx.privacy?'••••':n===null?'Unknown':C.formatMoney(n,c,{compact:false});
const number=(ctx,n,c='USD')=>'<strong class="v-wrap'+(!ctx.privacy&&n!==null&&n<0?' v-negative':'')+'">'+esc(currencyText(ctx,n,c))+'</strong>';
const row=(label,value)=>'<div class="v-row"><span class="v-muted">'+esc(label)+'</span>'+value+'</div>';
const card=(body,extra='')=>'<section class="v-card'+(extra?' '+extra:'')+'">'+body+'</section>';
const options=(rows,value)=>rows.map(([v,n])=>'<option value="'+esc(v)+'"'+(String(v)===String(value)?' selected':'')+'>'+esc(n)+'</option>').join('');
function summaryMarkup(ctx,r){
 const a=r.starting,b=r.ending,t=r.totals;
 return card('<p class="v-muted">Projection at '+esc(titleDate(r.end))+'</p><h2 class="v-value">'+number(ctx,b.spendable.usd)+'</h2><p>Spendable balance scenario</p>'+
 row('Spendable now',number(ctx,a.spendable.usd))+row('Combined active accounts now',number(ctx,a.total.usd))+
 row('Projected combined balance',number(ctx,b.total.usd))+
 row((r.commitments.some(x=>x.estimated)?'Bill commitments and estimates (':'Scheduled commitments (')+t.commitments.count+')',number(ctx,t.commitments.usd))+
 (t.overdue.count?row('Of which overdue ('+t.overdue.count+')',number(ctx,t.overdue.usd)):'')+
 row('Estimated income ('+t.income.count+' paydays)',number(ctx,t.income.usd))+
 (r.includeFlexible?row('Estimated flexible spending',number(ctx,t.flexible.usd)):'')+
 row('Unassigned scenario net',number(ctx,b.unassignedUSD))+
 '<p>Spendable excludes savings, reserve, closed and any account excluded from Available to spend. Combined includes all active account balances plus unassigned scenario amounts.</p>'+
 ((!r.starting.total.complete||!r.ending.total.complete||r.totals.commitments.unknownCount)?'<p class="v-alert">Some foreign-currency amounts need a scenario exchange rate. Native balances remain visible where known; USD totals are not shown as if complete.</p>':'')+
 (!ctx.privacy&&r.firstSpendableShortfall?'<p class="v-alert">Projected spendable shortfall on '+esc(titleDate(r.firstSpendableShortfall))+'. Check assigned accounts and commitments.</p>':'')+
 (!ctx.privacy&&r.lowestSpendable!==null?row('Lowest known daily spendable',number(ctx,r.lowestSpendable)):'')+
 (!ctx.privacy&&r.firstCombinedShortfall?'<p class="v-alert">Combined projected balance first falls below zero on '+esc(titleDate(r.firstCombinedShortfall))+'.</p>':''),'v-glass');
}
function accountMarkup(ctx,r){
 return card('<h2>Account projections</h2><p>Native balances, using only assigned scheduled payments and income. Unassigned estimates are not credited to or deducted from an account.</p>'+
 (r.accounts.length?'<div class="v-list">'+r.accounts.map(a=>'<div class="v-list-item"><div class="v-row"><strong class="v-wrap">'+esc(a.name)+(isClosed(a)?' · Closed':'')+'</strong>'+number(ctx,a.projected,a.currency)+'</div>'+row('Recorded now',number(ctx,a.opening,a.currency))+
 '<p>'+esc(a.currency)+(a.spendable?' · Spendable':' · Excluded from spendable')+(a.archived?' · Excluded from combined projection':'')+' · '+a.commitments+' scheduled payment'+(a.commitments===1?'':'s')+'</p>'+
 (!ctx.privacy&&a.firstNegative?'<p class="v-alert">'+(a.kind==='card'?'Credit card liability / negative balance':'Negative projected balance')+' first shown '+esc(titleDate(a.firstNegative))+'.</p>':'')+
 (a.unknownFrom?'<p class="v-alert">Native projection unknown from '+esc(titleDate(a.unknownFrom))+' because a currency conversion has no scenario rate.</p>':'')+'</div>').join('')+'</div>':'<div class="v-empty">No accounts yet. Add an account and enter its opening balance to start a projection.</div>'));
}
function trendMarkup(ctx,r){
 if(ctx.privacy)return '<p class="v-muted">Visual trend hidden in private mode.</p>';
 const values=[r.starting.spendable.usd,...r.monthly.map(m=>m.spendable.usd)];
 if(values.some(v=>v===null))return '<p class="v-muted">Trend unavailable because some checkpoint balances are unknown.</p>';
 const low=Math.min(0,...values),high=Math.max(0,...values),span=high-low||1;
 const x=i=>16+288*i/(values.length-1),y=v=>12+76*(high-v)/span;
 const points=values.map((v,i)=>x(i).toFixed(2)+','+y(v).toFixed(2)).join(' ');
 return '<div style="display:grid;gap:5px"><svg viewBox="0 0 320 102" style="width:100%;max-height:165px;display:block;border-radius:14px;background:#eef5fd" role="img" aria-label="Projected monthly spendable balance trend"><path d="M16 '+y(0).toFixed(2)+'H304" stroke="#b5c8de" stroke-dasharray="5 4" fill="none"/><polyline points="'+points+'" stroke="#426590" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" fill="none"/>'+values.map((v,i)=>'<circle cx="'+x(i).toFixed(2)+'" cy="'+y(v).toFixed(2)+'" r="3.6" fill="'+(v<0?'#a43d57':'#426590')+'"/>').join('')+'</svg><div class="v-row"><small class="v-muted">Now</small><small class="v-muted">'+esc(titleDate(r.end))+'</small></div></div>';
}
function eventRow(ctx,r,ev){
 const assigned=ev.accountId?r.accounts.find(a=>a.id===ev.accountId)?.name:'Unassigned';
 return '<div class="v-list-item"><div class="v-row"><strong class="v-wrap">'+esc(ev.name)+'</strong>'+number(ctx,ev.amount,ev.currency)+'</div><p>'+esc(titleDate(ev.date)+' · '+(ev.type==='income'?'Estimated income':ev.kind==='installment'?'Scheduled installment':ev.kind==='planned'?'Estimated bills · cycle end':ev.estimated?'Estimated variable bill':'Scheduled commitment')+' · '+assigned)+(ev.overdue?' · Originally due '+esc(titleDate(ev.dueDate)):'')+'</p>'+
 (ev.nativeCurrency&&ev.nativeCurrency!==ev.currency?row('Projected account movement',number(ctx,ev.nativeAmount,ev.nativeCurrency)):'')+
 (ev.needsAccount?'<p>Reassign from '+esc(ev.sourceAccountName)+'.</p>':'')+'</div>';
}
function monthlyMarkup(ctx,r){
 return card('<h2>Monthly checkpoints</h2><p>Projected income and expenses over each date interval. Overdue bills are included in the first interval. Same-day clearing order is not assumed.</p>'+trendMarkup(ctx,r)+
 '<div class="v-list">'+r.monthly.map(m=>'<div class="v-list-item"><div class="v-row"><div><strong>'+esc(titleDate(m.date))+'</strong><p>'+esc(titleDate(m.periodStart)+' – '+titleDate(m.date))+'</p></div>'+number(ctx,m.spendable.usd)+'</div>'+
 '<div class="v-grid2" style="font-size:13px"><div><p>Estimated income</p>'+number(ctx,m.totals.income.usd)+'</div><div><p>Projected expenses</p>'+number(ctx,m.totals.expenses)+'</div><div><p>Net movement</p>'+number(ctx,m.totals.net)+'</div><div><p>Combined balance</p>'+number(ctx,m.total.usd)+'</div></div>'+
 '<details><summary>View interval details · '+m.events.length+' scheduled item'+(m.events.length===1?'':'s')+'</summary><div class="v-list">'+row('Scheduled commitments',number(ctx,m.totals.commitments.usd))+
 (r.includeFlexible?row('Estimated flexible spending (unassigned)',number(ctx,m.totals.flexible.usd)):'')+
 (m.events.length?m.events.map(ev=>eventRow(ctx,r,ev)).join(''):'<p>No scheduled commitments or estimated payday income in this interval.</p>')+'</div></details></div>').join('')+'</div>');
}
function scheduleMarkup(ctx,r){
 return card('<h2>What this forecast includes</h2><p>Only unpaid, unskipped occurrences are reserved. Past-due items are projected today; actual linked payments are already included in your recorded balances. Verify any manual payment you have not linked in Recurring bills.</p>'+
 (r.commitments.some(x=>x.needsAccount)?'<p class="v-alert">One or more commitments use a closed account. Reserved against the unassigned projection until you reassign them.</p>':'')+
 (r.includeFlexible?'<p>Flexible spending is an unassigned estimate spread across remaining days of each pay cycle; it is not a scheduled transaction.</p>':'')+
 '<button type="button" class="v-quiet" data-forecast-bills>Review recurring bills</button>');
}
/** Integrate via renderForecast(app,ctx,route); use existing pf-view styling. */
export function renderForecast(root,ctx,params={}){
 const date=ctx.date||ctx.state.settings.demoDate||C.today(),state=ctx.state;
 let selection={date,months:MONTHS.includes(Number(params.forecastMonths))?Number(params.forecastMonths):6,fx:params.forecastFx??state.settings.fx??'',includeIncome:params.forecastIncome!==false,includeFlexible:!!params.forecastFlexible,incomeAccountId:params.forecastIncomeAccount||null,expectedIncome:params.forecastExpectedIncome??null};
 const validAccounts=state.accounts.filter(a=>!isClosed(a));
 const extraCodes=C.availableCurrencies(state).filter(c=>c!=='USD'&&c!=='LBP');
 selection.rates=Object.fromEntries(extraCodes.map(c=>[c,params.forecastRates?.[c]??C.currencyRate(state,c)]));
 if(selection.incomeAccountId&&!validAccounts.some(a=>a.id===selection.incomeAccountId))selection.incomeAccountId=null;
 root.classList?.add('pf-view','v-forecast');
 function draw(){
  const r=cashFlowForecast(state,selection);
  root.innerHTML='<header><button type="button" class="v-quiet" data-forecast-back>‹ Insights</button><h1>Cash-flow forecast</h1><p>See how bills and your expected income might affect balances. This is a scenario, never a posted payment.</p></header>'+
  card('<h2>Scenario assumptions</h2><div class="v-grid2"><label>Horizon<select data-forecast-months>'+options(MONTHS.map(n=>[n,n+' month'+(n===1?'':'s')]),selection.months)+'</select></label><label>LBP per USD<input data-forecast-fx inputmode="decimal" autocomplete="off" placeholder="Optional rate" value="'+esc(selection.fx)+'"></label></div>'+extraCodes.map(c=>'<label>'+esc(c)+' per USD<input data-forecast-rate-'+c+' inputmode="decimal" autocomplete="off" placeholder="Optional rate" value="'+esc(selection.rates[c]||'')+'"></label>').join('')+
  '<label class="v-check"><input type="checkbox" data-forecast-income '+(selection.includeIncome?'checked':'')+'> Include expected income on future paydays</label>'+
  '<label>Expected income per future payday (USD)<input data-forecast-income-estimate inputmode="decimal" autocomplete="off" value="'+esc(ctx.privacy&&selection.expectedIncome===null?'':C.currencyInput(selection.expectedIncome??state.settings.expectedIncome??0,'USD'))+'"></label><button type="button" class="v-quiet" data-forecast-save-income>Save as forecast default</button>'+
  '<label>Estimated income receiving account<select data-forecast-income-account '+(!selection.includeIncome?'disabled':'')+'>'+options([['','Unassigned · combined only'],...validAccounts.map(a=>[a.id,a.name+' · '+a.currency])],selection.incomeAccountId||'')+'</select></label><p>Income starts only at the next future payday. Already-recorded income is in your opening balances. Expected income is a forecast only, not current available money. Leave unassigned unless you know where it lands.</p>'+
  '<label class="v-check"><input type="checkbox" data-forecast-flexible '+(selection.includeFlexible?'checked':'')+'> Include estimated flexible budget spending</label><p>Flexible estimates use the remaining current-cycle budget and configured future budgets. Transfers, savings targets and other unscheduled purchases are not assumed. Recalculating does not save or post anything.</p>'+
  '<p class="v-error" data-forecast-error hidden role="alert"></p><button type="button" class="v-primary" data-forecast-apply>Recalculate forecast</button>')+
  summaryMarkup(ctx,r)+commitmentsMarkup(state,date,ctx)+monthlyMarkup(ctx,r)+accountMarkup(ctx,r)+scheduleMarkup(ctx,r);
  const q=selector=>root.querySelector(selector);
  q('[data-forecast-back]')?.addEventListener('click',()=>ctx.navigate('more'));
  q('[data-forecast-bills]')?.addEventListener('click',()=>ctx.navigate('bills'));
  q('[data-forecast-income]')?.addEventListener('change',event=>{const account=q('[data-forecast-income-account]');if(account)account.disabled=!event.target.checked;});
  const incomeEstimate=()=>{const raw=String(q('[data-forecast-income-estimate]')?.value??'').trim();if(!raw)return null;const n=C.parseMoney(raw,'USD');if(n<0)throw Error('Enter a nonnegative estimate.');return n;};
  q('[data-forecast-save-income]')?.addEventListener('click',()=>{try{const draft=structuredClone(state);const amount=incomeEstimate();if(amount===null)throw Error('Enter your expected income first.');draft.settings.expectedIncome=amount;ctx.onChange(draft);ctx.announce?.('Forecast income default saved.');}catch(error){const el=q('[data-forecast-error]');el.hidden=false;el.textContent=error.message;}});
  q('[data-forecast-apply]')?.addEventListener('click',()=>{
   const draft={date,months:Number(q('[data-forecast-months]').value),fx:q('[data-forecast-fx]').value,rates:Object.fromEntries(extraCodes.map(c=>[c,q('[data-forecast-rate-'+c+']')?.value??''])),includeIncome:q('[data-forecast-income]').checked,includeFlexible:q('[data-forecast-flexible]').checked,incomeAccountId:q('[data-forecast-income-account]').value||null};
   try{draft.expectedIncome=incomeEstimate();cashFlowForecast(state,draft);selection=draft;draw();}
   catch(error){const el=q('[data-forecast-error]');if(el){el.hidden=false;el.textContent=error.message;}else ctx.announce?.(error.message);}
  });
 }
 draw();
}
