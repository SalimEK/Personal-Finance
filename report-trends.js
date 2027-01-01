import * as C from './core.js';

// This report reads the posted ledger without mutating financial records.
// Actuals always use the transaction's saved USD equivalent via spendingReport.
const day=d=>new Date(d+'T12:00:00Z');
const iso=d=>d.toISOString().slice(0,10);
const plus=(d,n)=>C.shiftDate(d,n);
const countDays=(a,b)=>Math.round((day(b)-day(a))/86400000)+1;
const firstMonth=d=>d.slice(0,7)+'-01';
const lastMonth=d=>{const t=day(firstMonth(d));t.setUTCMonth(t.getUTCMonth()+1);return plus(iso(t),-1)};
const periodFor=(d,period,payday)=>period==='month'?{start:firstMonth(d),end:lastMonth(d)}:C.cycleFor(d,payday);
const e=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const pretty=d=>day(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const compactMonth=d=>day(d).toLocaleDateString('en-GB',{month:'short',year:'numeric',timeZone:'UTC'});
const range=(a,b)=>pretty(a)+' – '+pretty(b);
const money=(n,ctx)=>n===null||n===undefined?'—':ctx.privacy?'•••':C.formatMoney(n,'USD');
const economic=t=>['income','expense','refund'].includes(t.type);
const validCount=n=>[3,6,12].includes(Number(n))?Number(n):12;
const card=(html,extra='')=>'<section class="v-card '+extra+'">'+html+'</section>';
const opts=(rows,value)=>rows.map(([key,label])=>'<option value="'+e(key)+'"'+(String(key)===String(value)?' selected':'')+'>'+e(label)+'</option>').join('');
const choice=(label,key,value,active)=>'<button type="button" class="'+(active?'v-selected':'')+'" data-trend-'+key+'="'+e(value)+'" aria-pressed="'+String(active)+'">'+e(label)+'</button>';
const field=(label,options,value,name)=>'<label>'+e(label)+'<select data-filter="'+e(name)+'">'+opts(options,value)+'</select></label>';
const safeSum=values=>values.reduce((n,v)=>{const total=n+v;if(!Number.isSafeInteger(total))throw Error('Trend total is too large.');return total},0);

// Exactly N periods, newest first. The current window stops at the as-of date,
// and closed periods always use their complete, natural date boundaries.
export function trendReportWindows(date,{period='cycle',count=12,basis='elapsed',payday=27}={}){
 const current=periodFor(date,period,payday);
 let cursor=basis==='closed'?plus(current.start,-1):date;
 const result=[];
 for(let i=0;i<validCount(count);i++){
  const w=periodFor(cursor,period,payday),open=w.start===current.start;
  const end=open?date:w.end;
  result.push({start:w.start,end,fullEnd:w.end,open,days:countDays(w.start,end),fullDays:countDays(w.start,w.end)});
  cursor=plus(w.start,-1);
 }
 return result;
}

function reportFilters(f){return {categoryId:f.category||undefined,subcategory:f.subcategory||undefined,accountId:f.account||undefined,payee:f.payee||undefined};}
function budgetFor(state,w,f){
 // Category limits are flexible-spending pay-cycle allocations, not total-expense
 // budgets. Do not apply a monthly limit to an unrelated calendar window.
 if(f.account||f.payee||f.subcategory)return {amount:null,reason:'No budget for this filter'};
 if(f.period==='month'&&state.settings.payday!==1)return {amount:null,reason:'Budget follows payday cycles'};
 const cycle=C.cycleFor(w.start,state.settings.payday);
 if(cycle.start!==w.start||cycle.end!==w.fullEnd)return {amount:null,reason:'Budget follows payday cycles'};
 const historical=state.budgetPeriods?.[w.start];
 // Only an explicitly saved historical cycle plan is evidence of its budget.
 // The recurring default is safe for the current cycle, not for old cycles.
 const limits=historical?.budgets??(w.open?state.budgets:undefined);
 const explicit=Object.hasOwn(historical??{},'flexibleSpendingLimit')?historical.flexibleSpendingLimit:w.open?state.settings.flexibleSpendingLimit:null;
 if(!f.category&&explicit!=null)return {amount:explicit,categoryIds:state.categories.map(c=>c.id),reason:w.open?'Current spending ceiling':'Recorded spending ceiling'};
 if(!limits)return {amount:null,reason:'No recorded budget'};
 if(f.category){
  if(!Object.hasOwn(limits,f.category))return {amount:null,reason:'No recorded category limit'};
  return {amount:limits[f.category],categoryIds:[f.category],reason:w.open?'Current cycle limit':'Recorded cycle limit'};
 }
 if(!Object.keys(limits).length)return {amount:null,reason:'No recorded budget'};
 return {amount:safeSum(Object.values(limits)),categoryIds:Object.keys(limits),reason:w.open?'Current cycle limits':'Recorded cycle limits'};
}
function summarize(state,w,f){
 const r=C.spendingReport(state,{start:w.start,end:w.end,...reportFilters(f)});
 const onlyExpenses=!!(f.category||f.payee||f.subcategory),records=r.transactions.filter(t=>economic(t)&&(!onlyExpenses||t.type!=='income')),hasRecords=records.length>0;
 const hasIncomeScope=!onlyExpenses;
 const budget=budgetFor(state,w,f);
 const budgetedFlexible=hasRecords&&budget.amount!==null?safeSum(r.allocationRows.filter(a=>!a.fixed&&budget.categoryIds.includes(a.categoryId)).map(a=>(a.type==='refund'?-1:1)*a.usdMinor)):null;
 return {...w,report:r,transactions:records,hasRecords,
  income:hasRecords&&hasIncomeScope?r.income:null,
  gross:hasRecords?r.grossExpenses:null,net:hasRecords?r.expenses:null,
  flexible:hasRecords?r.flexibleSpent:null,budgetedFlexible,
  refund:hasRecords?r.refunds:null,reimbursement:hasRecords?r.reimbursements:null,
  surplus:hasRecords&&hasIncomeScope?r.net:null,budget};
}

// Strict matched spans for an open-period comparison. When a shorter previous
// period has fewer available days, truncate BOTH ranges to the common span.
export function comparableTrendWindows(newest,prior){
 if(!newest||!prior)return null;
 if(!newest.open)return {newest,prior,basis:'Completed periods',days:null};
 const days=Math.min(newest.days,prior.fullDays);
 return {basis:'Same elapsed days',days,
  newest:{...newest,end:plus(newest.start,days-1),days},
  prior:{...prior,end:plus(prior.start,days-1),days}};
}

export function financialTrendData(state,date,filters={}){
 const f={period:'cycle',count:12,basis:'elapsed',category:'',account:'',payee:'',subcategory:'',...filters};
 const windows=trendReportWindows(date,{...f,payday:state.settings.payday});
 const rows=windows.map(w=>summarize(state,w,f));
 // The comparison can also target the corresponding period one year ago.
 const lastYear=f.compare==='year'?(()=>{const t=day(windows[0].start),month=t.getUTCMonth(),dateNum=t.getUTCDate(),year=t.getUTCFullYear()-1;const last=new Date(Date.UTC(year,month+1,0)).getUTCDate();const candidate=iso(new Date(Date.UTC(year,month,Math.min(dateNum,last),12)));const prior=periodFor(candidate,f.period,state.settings.payday);return {...prior,start:prior.start,end:prior.end,fullEnd:prior.end,open:false,days:countDays(prior.start,prior.end),fullDays:countDays(prior.start,prior.end)}})():null;
 const compare=comparableTrendWindows(windows[0],lastYear||windows[1]);
 const comparison=compare?{...compare,newest:summarize(state,compare.newest,f),prior:summarize(state,compare.prior,f)}:null;
 return {rows,comparison,filters:f};
}

function breakdown(r,group,state){
 const map=new Map();
 const labels=new Map(C.uniquePayees([...state.payees,...state.transactions.map(t=>t.payee)]).map(p=>[C.payeeKey(p),p]));
 for(const a of r.report.allocationRows){
  const key=group==='payee'?C.payeeKey(a.payee):group==='account'?a.accountId||'':group==='subcategory'?a.subcategory||'':a.categoryId||'';
  const label=group==='payee'?(labels.get(key)||'No payee'):group==='account'?(state.accounts.find(x=>x.id===key)?.name||'Unknown account'):group==='subcategory'?(key||'Unclassified'):(state.categories.find(x=>x.id===key)?.name||'Unclassified');
  const old=map.get(key)||{label,amount:0};old.amount=safeSum([old.amount,(a.type==='refund'?-1:1)*a.usdMinor]);map.set(key,old);
 }
 return map;
}
function comparisonHTML(c,ctx,group,compareMode='previous'){
 if(!c)return '';
 const a=c.newest,b=c.prior;
 const delta=a.net!==null&&b.net!==null?a.net-b.net:null;
 const percent=delta!==null&&b.net!==0?(delta>=0?'+':'')+(100*delta/Math.abs(b.net)).toFixed(1)+'%':null;
 const modeText=c.days!==null?c.basis+' · '+c.days+' days per period':c.basis;
 let html=card('<h2>'+e(compareMode==='year'?'Year-over-year comparison':'Previous-period comparison')+'</h2><p>'+e(modeText)+'</p><p>'+e(range(a.start,a.end))+'<br>Prior: '+e(range(b.start,b.end))+'</p><div class="v-row"><strong class="v-value">'+e(money(a.net,ctx))+'</strong><span class="v-badge">'+e(ctx.privacy?'•••':percent??'N/A')+'</span></div><p>'+e(b.hasRecords?'Prior: '+money(b.net,ctx)+' · Change: '+money(delta,ctx):'No matching prior records')+'</p><div class="v-grid2"><div><p>Income received</p><strong>'+e(money(a.income,ctx))+'</strong><p>Prior '+e(money(b.income,ctx))+'</p></div><div><p>Surplus / deficit</p><strong>'+e(money(a.surplus,ctx))+'</strong><p>Prior '+e(money(b.surplus,ctx))+'</p></div></div>','v-glass');
 const ga=breakdown(a,group,ctx.state),gb=breakdown(b,group,ctx.state),keys=[...new Set([...ga.keys(),...gb.keys()])];
 if(a.hasRecords&&b.hasRecords){
  const drivers=keys.map(k=>({label:ga.get(k)?.label||gb.get(k)?.label,current:ga.get(k)?.amount??0,prior:gb.get(k)?.amount??0})).map(x=>({...x,delta:x.current-x.prior})).filter(x=>x.delta!==0);
  if(ctx.privacy)html+=card('<h2>What changed?</h2><p>Spending changes hidden in Private mode.</p>');
  else{
   const signed=n=>(n>0?'+':'')+money(n,ctx);
   const render=x=>'<div class="v-list-item"><div class="v-row"><strong>'+e(x.label)+'</strong><strong>'+e(signed(x.delta))+'</strong></div><p>'+e('Prior '+money(x.prior,ctx)+' · Now '+money(x.current,ctx)+(x.prior>0?' · '+(x.delta>0?'+':'')+(x.delta/x.prior*100).toFixed(1)+'%':''))+'</p></div>';
   const up=drivers.filter(x=>x.delta>0).sort((a,b)=>b.delta-a.delta).slice(0,3),down=drivers.filter(x=>x.delta<0).sort((a,b)=>a.delta-b.delta).slice(0,3);
   html+=card('<h2>What changed?</h2><p>Largest contributors to the spending change in the selected breakdown and matching periods.</p>'+(up.length?'<h3>Spent more</h3>'+up.map(render).join(''):'')+(down.length?'<h3>Spent less</h3>'+down.map(render).join(''):'')+(!drivers.length?'<p>No change in these spending groups.</p>':''));
  }
 }
 // Private mode must not leak monetary ranking.
 keys.sort((x,y)=>ctx.privacy?(ga.get(x)?.label||gb.get(x)?.label).localeCompare(ga.get(y)?.label||gb.get(y)?.label):Math.abs(ga.get(y)?.amount||0)-Math.abs(ga.get(x)?.amount||0));
 html+=card('<h2>Breakdown: '+e({category:'category',subcategory:'subcategory',payee:'payee',account:'account'}[group]||'category')+'</h2><p>Matching dates in the latest two periods. Linked returns reduce original spending.</p><div class="v-list">'+(keys.map(k=>{const x=ga.get(k),y=gb.get(k),av=a.hasRecords?(x?.amount??0):null,bv=b.hasRecords?(y?.amount??0):null;return '<div class="v-list-item"><div class="v-row"><strong>'+e(x?.label||y?.label)+'</strong><strong>'+e(money(av,ctx))+'</strong></div><p>'+e(b.hasRecords?'Prior '+money(bv,ctx)+' · Change '+money(av===null?null:av-bv,ctx):'No matching prior records')+'</p></div>'}).join('')||'<div class="v-empty">No matching expenses.</div>')+'</div>');
 return html;
}
const metrics={
 cash:[['income','Income','#35835b'],['gross','Gross spending','#b5687d'],['net','Net spending','#698eb9']],
 budget:[['budgetedFlexible','Budgeted flexible spend','#698eb9'],['budget','Recorded limit','#ad8c3f']],
 surplus:[['surplus','Surplus / deficit','#698eb9']]
};
const value=(row,key)=>key==='budget'?row.budget.amount:row[key];
// Metallic treatment is visual only: each series keeps its original hue
// and every bar keeps the exact same position, height and scale.
const metallicSeries={
 '#35835b':['#35835b','#8ed9ba'],'#b5687d':['#ba597a','#f5b1b8'],
 '#698eb9':['#4a7fba','#91bde6'],'#ad8c3f':['#ae8131','#efcc75'],
 '#bd6574':['#b44e61','#f3a18c']
};
const seriesId=color=>'finance-bar-'+color.slice(1);
const seriesFill=color=>metallicSeries[color]?'url(#'+seriesId(color)+')':color;
const seriesDefs=()=>'<defs>'+Object.entries(metallicSeries).map(([color,[edge,shine]])=>'<linearGradient id="'+seriesId(color)+'" x1="0%" x2="100%" y1="0%" y2="0%"><stop offset="0%" stop-color="'+edge+'"/><stop offset="54%" stop-color="'+shine+'"/><stop offset="100%" stop-color="'+edge+'"/></linearGradient>').join('')+'</defs>';
function overviewSVG(rows,metric,ctx){
 if(ctx.privacy)return '';
 // Oldest left, newest right; use one shared signed scale. No graphical value
 // is rendered for missing data, and zero remains distinct from missing.
 const ordered=[...rows].reverse();
 const points=ordered.flatMap(r=>metric.map(([k])=>value(r,k))).filter(n=>n!==null&&n!==undefined);
 const low=Math.min(0,...points),high=Math.max(0,...points),span=high-low||1;
 const x0=12,x1=348,y0=18,y1=145,slot=(x1-x0)/ordered.length;
 const y=n=>y0+(high-n)/span*(y1-y0),baseline=y(0);
 const labels=ordered.map((r,i)=>{const x=x0+i*slot+slot/2,short=day(r.start).toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'});return '<text x="'+x.toFixed(2)+'" y="163" text-anchor="middle" font-size="'+(ordered.length>6?8:10)+'" fill="#516780">'+e(short+(r.open?'*':''))+'</text>'}).join('');
 const bars=ordered.map((r,i)=>{
  const center=x0+i*slot+slot/2,gap=1,w=Math.min(15,(slot-6)/metric.length-gap),whole=(w+gap)*metric.length-gap;
  let shapes=r.open?'<rect x="'+(x0+i*slot+1).toFixed(2)+'" y="9" width="'+(slot-2).toFixed(2)+'" height="146" rx="3" fill="#e7eff9" fill-opacity=".55" stroke="#b9cadd" stroke-dasharray="2 2"/>':'';
  metric.forEach(([key,label,color],j)=>{
   const n=value(r,key),x=center-whole/2+j*(w+gap);
   if(n===null||n===undefined){shapes+='<line x1="'+x.toFixed(2)+'" x2="'+(x+w).toFixed(2)+'" y1="148" y2="148" stroke="#a7b1be" stroke-dasharray="2 1"/>';return}
   const end=y(n),top=Math.min(end,baseline),h=Math.abs(end-baseline);
   shapes+='<rect x="'+x.toFixed(2)+'" y="'+top.toFixed(2)+'" width="'+w.toFixed(2)+'" height="'+Math.max(1,h).toFixed(2)+'" rx="3" fill="'+seriesFill(n<0?'#bd6574':color)+'"/>';
  });
  return shapes;
 }).join('');
 return '<svg viewBox="0 0 360 177" width="100%" role="img" aria-label="Period comparison chart. Exact values and dates are listed in the table below.">'+seriesDefs()+'<line x1="'+x0+'" y1="'+baseline.toFixed(2)+'" x2="'+x1+'" y2="'+baseline.toFixed(2)+'" stroke="#9cadc0"/>'+bars+labels+'</svg><div class="v-legend">'+metric.map(([,l,color])=>'<span><i aria-hidden="true" style="display:inline-block;width:8px;height:8px;background:'+color+';border-radius:2px;margin-right:4px"></i>'+e(l)+'</span>').join('')+'<span>* Current; dashed mark = no value</span></div>';
}
function chartHTML(rows,ctx,f){
 const metric=metrics[f.chart]||metrics.cash;
 const chartButtons=[['cash','Income & spending'],['budget','Budget'],['surplus','Surplus']].map(([k,l])=>choice(l,'chart',k,(f.chart||'cash')===k)).join('');
 let html='<h2>Period trends</h2><div class="v-filter">'+chartButtons+'</div><p>'+e(f.basis==='closed'?'Completed periods only.':'Current period is partial through today; earlier periods are complete. The comparison below uses matching elapsed days.')+'</p>';
 if(f.chart==='budget')html+='<p>Spending only in categories with a recorded flexible limit, versus their full-cycle budget. Other flexible expenses are shown in period detail. Unrecorded historical limits are not estimated.</p>';
 if(f.category||f.payee||f.subcategory)html+='<p>Expense-only filters hide income and surplus; they are not a partial picture of the household’s income.</p>';
 if(ctx.privacy)html+='<p>Amounts and chart proportions hidden in Private mode.</p>';
 else html+=overviewSVG(rows,metric,ctx);
 if(rows.some(r=>!r.hasRecords))html+='<aside class="v-alert">Periods without matching posted records are marked “—”; they are not assumed to have zero spending.</aside>';
 if(f.chart==='budget'&&rows.some(r=>r.budget.amount===null))html+='<aside class="v-alert">Some periods do not have a comparable recorded budget. Those limits remain unknown.</aside>';
 html+='<div style="overflow-x:auto"><table width="100%" style="border-collapse:collapse;text-align:right;font-size:12px"><caption class="v-muted">Exact amounts · USD equivalent</caption><thead><tr><th scope="col" style="text-align:left">Period</th>'+metric.map(([,label])=>'<th scope="col" style="padding:4px">'+e(label)+'</th>').join('')+'</tr></thead><tbody>'+
 rows.map(r=>{
  const label=f.period==='month'?compactMonth(r.start):range(r.start,r.end);
  const series=metric.map(([k])=>{const n=value(r,k);return '<td style="vertical-align:middle;padding:4px">'+e(money(n,ctx))+(k==='budget'&&n===null?'<br><small>'+e(r.budget.reason)+'</small>':'')+'</td>'}).join('');
  return '<tr><th scope="row" style="text-align:left;border-top:1px solid #e2e9f1;padding:4px"><button type="button" class="v-quiet" data-trend-drill="'+e(r.start)+'" aria-pressed="'+String(f.selected===r.start)+'">'+e(label)+(r.open?'*':'')+' ›</button>'+(r.open?'<small>Through '+e(pretty(r.end))+'</small>':'')+(!r.hasRecords?'<br><small>No matching records</small>':'')+'</th>'+series+'</tr>';
 }).join('')+'</tbody></table></div>';
 return card(html);
}
function detailHTML(row,ctx){
 if(!row)return '';
 const values=[['Income received',row.income],['Gross spending',row.gross],['Refunds',row.refund],['Reimbursements',row.reimbursement],['Net spending',row.net],['Daily net spend',row.net===null?null:Math.round(row.net/row.days)],['Surplus / deficit',row.surplus],['All flexible spending',row.flexible],['Budgeted flexible spending',row.budgetedFlexible],['Recorded full-cycle limit',row.budget.amount]];
 const shares=new Map();
 for(const a of row.report.allocationRows)shares.set(a.transactionId,safeSum([shares.get(a.transactionId)||0,(a.type==='refund'?-1:1)*a.usdMinor]));
 return card('<h2>Period detail</h2><p>'+e(range(row.start,row.end))+(row.open?' · Current, partial':'')+'</p><div class="v-grid2">'+values.map(([l,n])=>'<div><p>'+e(l)+'</p><strong>'+e(money(n,ctx))+'</strong></div>').join('')+'</div><p>'+e(row.budget.reason)+'</p><h3>Matching transactions</h3><p>USD equivalent at recorded exchange rates; split expenses show only the matching share. Transfers and adjustments are excluded.</p><div class="v-list">'+(row.transactions.map(t=>{
  const amount=t.type==='income'?C.usdMinor(t):shares.get(t.id)??0;
  const desc=t.type==='income'?'Income':t.reimbursement?'Reimbursement':t.type==='refund'?'Refund':'Expense';
  return '<div class="v-list-item"><div class="v-row"><strong class="v-wrap">'+e(t.payee||desc)+'</strong><strong>'+e(money(amount,ctx))+'</strong></div><div class="v-row"><small>'+e(pretty(t.date)+' · '+desc)+'</small><button class="v-quiet" type="button" data-trend-entry="'+e(t.id)+'">View / edit</button></div></div>';
 }).join('')||'<div class="v-empty">No matching transactions.</div>')+'</div>','trend-detail');
}

export function renderFinancialTrends(container,ctx,date,f={}){
 // Accept the existing Trends model so category-specific navigation, history,
 // and real/demo resets continue to work. No financial state is modified.
 Object.assign(f,{period:f.period||'cycle',count:validCount(f.count),basis:f.basis||'elapsed',group:f.group||'category',chart:f.chart||'cash',compare:f.compare==='year'?'year':'previous'});
 const state=ctx.state,{rows,comparison}=financialTrendData(state,date,f);
 const selected=rows.find(r=>r.start===f.selected);
 const payees=C.uniquePayees([...state.payees,...state.transactions.map(t=>t.payee)]).sort((a,b)=>a.localeCompare(b));
 const subs=[...new Set(state.categories.filter(c=>!f.category||c.id===f.category).flatMap(c=>c.subcategories))].sort();
 const controls='<h2>Compare periods</h2><div class="v-filter">'+[['cycle','Payday cycles'],['month','Calendar months']].map(([v,l])=>choice(l,'period',v,f.period===v)).join('')+'</div><div class="v-filter">'+[3,6,12].map(n=>choice(n+' periods','count',n,f.count===n)).join('')+'</div><div class="v-filter">'+[['elapsed','Include current'],['closed','Completed only']].map(([v,l])=>choice(l,'basis',v,f.basis===v)).join('')+'</div><div class="v-grid2">'+field('Category',[['','All categories'],...state.categories.map(c=>[c.id,c.name])],f.category||'','category')+field('Account',[['','All accounts'],...state.accounts.map(a=>[a.id,a.name])],f.account||'','account')+field('Payee',[['','All payees'],...payees.map(p=>[C.payeeKey(p),p])],f.payee||'','payee')+field('Subcategory',[['','All subcategories'],...subs.map(s=>[s,s])],f.subcategory||'','subcategory')+field('Breakdown by',[['category','Category'],['subcategory','Subcategory'],['payee','Payee'],['account','Account']],f.group,'group')+field('Compare against',[['previous','Previous period'],['year','Same period last year']],f.compare,'compare')+'</div>';
 container.innerHTML='<header><button type="button" class="v-quiet" data-trends-back>‹ Insights</button><h1>Financial trends</h1><p>Track income, gross and net spending, budget limits and surplus using posted transactions in USD equivalent.</p></header>'+card(controls)+chartHTML(rows,ctx,f)+detailHTML(selected,ctx)+comparisonHTML(comparison,ctx,f.group,f.compare);
 const bind=(selector,event,callback)=>container.querySelectorAll(selector).forEach(el=>el.addEventListener(event,()=>callback(el)));
 bind('[data-trends-back]','click',()=>ctx.navigate('more'));
 const refresh=()=>renderFinancialTrends(container,ctx,date,f);
 for(const key of ['period','count','basis','chart'])bind('[data-trend-'+key+']','click',el=>{const next=el.dataset['trend'+key[0].toUpperCase()+key.slice(1)];f[key]=key==='count'?Number(next):next;if(key!=='chart')delete f.selected;refresh()});
 bind('[data-filter]','change',el=>{f[el.dataset.filter]=el.value;if(el.dataset.filter==='category')f.subcategory='';delete f.selected;refresh()});
 bind('[data-trend-drill]','click',el=>{f.selected=f.selected===el.dataset.trendDrill?null:el.dataset.trendDrill;refresh();if(f.selected)container.querySelector?.('.trend-detail')?.scrollIntoView?.({block:'start'})});
 bind('[data-trend-entry]','click',el=>ctx.openEntry({transactionId:el.dataset.trendEntry}));
 return {rows,comparison};
}
