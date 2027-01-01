// Quick Summary uses one actual, historically valued amount per ledger record.
// It deliberately excludes transfers and balance adjustments, not their fees.
import {cycleFor,shiftDate,today,usdMinor,formatMoney} from './core.js';

export const summaryPeriods=Object.freeze([
 ['today','Today'],['week','Week'],['month','Month'],
 ['cycle','Pay cycle'],['year','Year'],['all','All time']
]);
const periodKeys=new Set(summaryPeriods.map(([key])=>key));
const civil=d=>{if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||shiftDate(d,0)!==d)throw Error('Choose a valid report date.');return d;};
const dayNumber=d=>new Date(d+'T00:00:00Z').valueOf()/86400000;
const elapsed=(start,end)=>dayNumber(end)-dayNumber(start)+1;
const dayName=d=>new Date(d+'T00:00:00Z').getUTCDay();
const previousDate=d=>shiftDate(d,-1);
const monthStart=d=>d.slice(0,7)+'-01';
const yearStart=d=>d.slice(0,4)+'-01-01';
const endOfMonth=d=>{
 const x=new Date(monthStart(d)+'T00:00:00Z');x.setUTCMonth(x.getUTCMonth()+1);x.setUTCDate(0);
 return x.toISOString().slice(0,10);
};
const add=(a,b)=>{const n=a+b;if(!Number.isSafeInteger(n))throw Error('The summary total is too large. Narrow the reporting period.');return n;};

function postedRange(state,start,end){
 let income=0,grossExpenses=0,refunds=0,reimbursements=0;
 for(const t of state.transactions){
  if(t.date<start||t.date>end||!['income','expense','refund'].includes(t.type))continue;
  const amount=usdMinor(t);
  if(t.type==='income')income=add(income,amount);
  else if(t.type==='expense')grossExpenses=add(grossExpenses,amount);
  else if(t.reimbursement)reimbursements=add(reimbursements,amount);
  else refunds=add(refunds,amount);
 }
 const netSpend=add(add(grossExpenses,-refunds),-reimbursements);
 return {income,grossExpenses,refunds,reimbursements,netSpend,surplus:add(income,-netSpend)};
}

export function summaryReport(state,period='today',asOf=state.settings?.demoDate??today()){
 civil(asOf);
 if(!periodKeys.has(period))throw Error('Choose a valid summary period.');
 const earliest=state.transactions.reduce((first,t)=>t.date<=asOf&&(!first||t.date<first)?t.date:first,null);
 let start,end=asOf,periodEnd=asOf,previousStart=null,previousPeriodEnd=null;
 if(period==='today'){start=asOf;previousStart=previousDate(asOf);previousPeriodEnd=previousStart;}
 else if(period==='week'){
  start=shiftDate(asOf,-((dayName(asOf)+6)%7));periodEnd=shiftDate(start,6);
  previousStart=shiftDate(start,-7);previousPeriodEnd=previousDate(start);
 }else if(period==='month'){
  start=monthStart(asOf);periodEnd=endOfMonth(asOf);previousPeriodEnd=previousDate(start);previousStart=monthStart(previousPeriodEnd);
 }else if(period==='cycle'){
  const current=cycleFor(asOf,state.settings?.payday??27),prior=cycleFor(previousDate(current.start),state.settings?.payday??27);
  start=current.start;periodEnd=current.end;previousStart=prior.start;previousPeriodEnd=prior.end;
 }else if(period==='year'){
  start=yearStart(asOf);periodEnd=start.slice(0,4)+'-12-31';previousPeriodEnd=previousDate(start);previousStart=yearStart(previousPeriodEnd);
 }else{
  start=earliest??asOf;
 }
 const days=elapsed(start,end),totals=postedRange(state,start,end);
 const metrics=Object.keys(totals);
 let previous=null,comparisonReason=null;
 // A complete prior observation of equal chronological length is required.
 // Do not compare a 31-day month to 28 days, or imply a period with no known
 // starting history was a real zero. Once prior coverage exists, zero is valid.
 if(period!=='all'){
  if(elapsed(previousStart,previousPeriodEnd)<days)comparisonReason='shorter';
  else if(!earliest||earliest>previousStart)comparisonReason='history';
  else{
   const previousEnd=shiftDate(previousStart,days-1);
   const values=postedRange(state,previousStart,previousEnd);
   previous={start:previousStart,end:previousEnd,days,...values,differences:Object.fromEntries(metrics.map(key=>[key,add(totals[key],-values[key])]))};
  }
 }
 return {period,asOf,start,end,periodEnd,days,earliest,...totals,previous,comparisonReason};
}

const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const displayDate=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const range=(start,end)=>start===end?displayDate(start):displayDate(start)+' – '+displayDate(end);
const amount=(value,privacy)=>privacy?'•••':formatMoney(value,'USD',{compact:false});
const signed=(value,privacy)=>privacy?'•••':(value>0?'+':'')+amount(value,false);
const labels=[['income','Income received'],['grossExpenses','Gross expenses'],['refunds','Refunds received'],['reimbursements','Reimbursements received'],['netSpend','Net spending'],['surplus','Net cash flow']];
const tonal=(key,value,privacy)=>privacy?'':key==='income'||key==='refunds'||key==='reimbursements'?'v-positive':key==='surplus'?(value<0?'v-negative':'v-positive'):'';
const row=(k,label,report,privacy)=>'<div class="v-list-item"><div class="v-row"><span>'+e(label)+'</span><strong class="v-wrap '+tonal(k,report[k],privacy)+'">'+e(amount(report[k],privacy))+'</strong></div></div>';
const card=(html,extra='')=>'<section class="v-card '+extra+'">'+html+'</section>';
const compareNames={today:'Yesterday',week:'Previous week',month:'Previous month',cycle:'Previous pay cycle',year:'Previous year'};

/** Render the selected period. Uses existing pf-view/v-* CSS, no new stylesheet.
 *  ctx: {state,date,privacy,navigate}. route: optional {period}.
 *  Drill-down navigation: ctx.navigate('lookback',{start,end}).
 */
export function renderSummary(container,ctx,route={}){
 const asOf=ctx.date??ctx.state.settings?.demoDate??today();
 const selected=periodKeys.has(route.period)?route.period:'today';
 container.classList.add('pf-view');
 const draw=()=>{
  const r=summaryReport(ctx.state,selected,asOf), label=summaryPeriods.find(x=>x[0]===selected)[1];
  let html='<header><button type="button" class="v-quiet" data-summary-back>‹ Insights</button><h1>Quick Summary</h1><p>Actual recorded income and spending in USD equivalent, as of '+e(displayDate(asOf))+'.</p></header>';
  // All period totals are always visible. Select a row to expand its
  // breakdown and prior-period comparison below without hiding the overview.
  html+=card('<h2>At a glance</h2><p>Tap a period for the breakdown and comparison.</p><div role="group" aria-label="Summary period" style="display:grid;gap:6px">'+summaryPeriods.map(([key,title])=>{
   const totals=key===selected?r:summaryReport(ctx.state,key,asOf);
   const metrics=[['income','Income'],['netSpend','Net spend'],['surplus','Net flow']];
   return '<button type="button" data-summary-period="'+key+'" aria-pressed="'+(selected===key)+'" class="'+(selected===key?'v-selected':'')+'" style="width:100%;text-align:left;padding:8px;display:grid;gap:5px"><span class="v-row"><strong>'+e(title)+'</strong><span aria-hidden="true">›</span></span><span style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px">'+metrics.map(([metric,name])=>'<span style="min-width:0;display:grid;gap:2px"><small class="v-muted">'+e(name)+'</small><strong class="v-wrap '+tonal(metric,totals[metric],ctx.privacy)+'">'+e(amount(totals[metric],ctx.privacy))+'</strong></span>').join('')+'</span></button>';
  }).join('')+'</div>');
  html+=card('<h2>'+e(label)+'</h2><p>'+e(range(r.start,r.end))+(selected!=='all'&&r.end<r.periodEnd?' · To date':'')+'</p><div class="v-grid2"><div><p>Net spending</p><strong class="v-value">'+e(amount(r.netSpend,ctx.privacy))+'</strong></div><div><p>'+(ctx.privacy?'Net cash flow':r.surplus<0?'Deficit':'Surplus')+'</p><strong class="v-value '+tonal('surplus',r.surplus,ctx.privacy)+'">'+e(amount(r.surplus,ctx.privacy))+'</strong></div></div><div class="v-list">'+labels.slice(0,4).map(([key,title])=>row(key,title,r,ctx.privacy)).join('')+'</div><p>Average net spending per calendar day: '+e(amount(Math.round(r.netSpend/r.days),ctx.privacy))+'</p><button type="button" class="v-primary" data-summary-current>View transactions</button>','v-glass');
  if(selected!=='all'){
   let comparison='<h2>'+e(compareNames[selected])+'</h2>';
   if(r.previous){
    comparison+='<p>'+e(range(r.previous.start,r.previous.end))+' · '+r.previous.days+' equal elapsed day'+(r.previous.days===1?'':'s')+'</p><div class="v-list">'+labels.map(([key,title])=>'<div class="v-list-item"><div class="v-row"><span>'+e(title)+'</span><strong class="v-wrap">'+e(amount(r.previous[key],ctx.privacy))+'</strong></div><div class="v-row"><small class="v-muted">Change from previous</small><strong class="v-wrap">'+e(signed(r.previous.differences[key],ctx.privacy))+'</strong></div></div>').join('')+'</div><button type="button" class="v-quiet" data-summary-prior>View previous transactions</button>';
   }else comparison+='<p>'+(r.comparisonReason==='shorter'?'The previous period has fewer calendar days, so there is no equal-elapsed comparison.':'Not enough recorded history for a reliable previous-period comparison.')+'</p>';
   html+=card(comparison);
  }
  html+=card('<p>Income and refunds are shown on the date received. Net spending is gross expenses less refunds and reimbursements. Net cash flow is income less net spending. Transfers, balance adjustments, expected reimbursements and unpaid bills are not counted. Bank transfer fees are included in expenses. Historic amounts use the rates recorded when each transaction was posted.</p>');
  container.innerHTML=html;
  container.querySelector('[data-summary-back]')?.addEventListener('click',()=>ctx.navigate('more'));
  container.querySelectorAll('[data-summary-period]').forEach(button=>button.addEventListener('click',()=>{if(button.dataset.summaryPeriod!==selected)ctx.navigate('summary',{period:button.dataset.summaryPeriod},true);}));
  container.querySelector('[data-summary-current]')?.addEventListener('click',()=>ctx.navigate('lookback',{start:r.start,end:r.end,showIncome:true}));
  container.querySelector('[data-summary-prior]')?.addEventListener('click',()=>ctx.navigate('lookback',{start:r.previous.start,end:r.previous.end,showIncome:true}));
 };
 draw();
}
