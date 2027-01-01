import * as C from './core.js';
import {listTags,tagKey,transactionTags} from './tags-data.js';
const copy=v=>JSON.parse(JSON.stringify(v));
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ensure=(ok,msg)=>{if(!ok)throw Error(msg)};
const add=(a,b)=>{const n=a+b;ensure(Number.isSafeInteger(n),'Report total is too large.');return n};
const signed=r=>r.type==='refund'?-r.usdMinor:r.usdMinor;
const sum=(rows,fn)=>rows.reduce((n,r)=>add(n,fn(r)),0);
const groupChoices=[['category','Category'],['subcategory','Category & subcategory'],['payee','Payee'],['account','Account'],['tags','Tag combinations'],['spendingType','Spending type']];
export const SPENDING_TYPES=Object.freeze([['fixed','Fixed'],['variable','Variable'],['discretionary','Discretionary'],['unclassified','Unclassified']]);
const typeNames=new Map(SPENDING_TYPES);
const typeOf=cat=>typeNames.has(cat?.spendingType)?cat.spendingType:'unclassified';
const asOf=s=>s.settings?.demoDate||C.today();
export function setCategorySpendingType(s,categoryId,value){
 const category=s.categories.find(c=>c.id===categoryId);
 ensure(category,'Choose an existing spending category.');
 ensure(value===''||typeNames.has(value),'Choose fixed, variable, discretionary or unclassified.');
 if(!value||value==='unclassified')delete category.spendingType;else category.spendingType=value;
 return category;
}
function validRange(s,start,end,date=asOf(s)){
 ensure(typeof start==='string'&&typeof end==='string','Choose a start and end date.');
 C.shiftDate(start,0);C.shiftDate(end,0);
 ensure(start<=end,'The start date must be on or before the end date.');
 ensure(end<=date,'Lookback includes posted history only. Choose an end date no later than today.');
}
function totals(rows){
 const gross=sum(rows.filter(r=>r.type==='expense'),r=>r.usdMinor);
 const refunds=sum(rows.filter(r=>r.type==='refund'&&!r.reimbursement),r=>r.usdMinor);
 const reimbursements=sum(rows.filter(r=>r.type==='refund'&&r.reimbursement),r=>r.usdMinor);
 return {gross,refunds,reimbursements,net:add(add(gross,-refunds),-reimbursements)};
}
const noBudget=(reason,missingCycles=[])=>({status:'unavailable',reason,missingCycles,rows:[]});
/**
 * Historical plans are explicit snapshots only. The current ongoing defaults
 * must never be projected backwards; partial cycles cannot be prorated.
 */
export function lookbackBudgetComparison(s,{start,end,categoryId,subcategory,payee,accountId,tag,untagged=false,spendingType},rows){
 if(subcategory||payee||accountId||tag||untagged)return noBudget('Recorded budgets are whole-category plans, not subcategory, payee, account or tag budgets.');
 const payday=s.settings.payday;
 const first=C.cycleFor(start,payday);
 if(first.start!==start)return noBudget('Choose complete payday cycles to compare actual spending with the saved budgets.');
 const cycles=[];let cursor=start;
 while(cursor<=end){
  const cycle=C.cycleFor(cursor,payday);
  if(cycle.start!==cursor||cycle.end>end)return noBudget('Choose complete payday cycles to compare actual spending with the saved budgets.');
  cycles.push(cycle);cursor=cycle.next;
  if(cycles.length>1200)return noBudget('Choose a shorter period for budget comparison.');
 }
 const missing=cycles.filter(c=>!Object.hasOwn(s.budgetPeriods?.[c.start]||{},'budgets')).map(c=>c.start);
 if(missing.length)return noBudget('No explicitly saved budget matches every payday cycle in this date range. Current defaults are not historical plans.',missing);
 const categories=s.categories.filter(c=>(!categoryId||c.id===categoryId)&&(!spendingType||typeOf(c)===spendingType));
 const relevant=categories.filter(c=>rows.some(r=>r.categoryId===c.id&&!r.fixed)||cycles.some(cy=>Object.hasOwn(s.budgetPeriods[cy.start].budgets,c.id)));
 const comparable=categories.filter(c=>cycles.every(cy=>Object.hasOwn(s.budgetPeriods[cy.start].budgets,c.id)));
 if(!comparable.length)return noBudget('No category in this selection has an explicitly recorded budget for every included cycle.');
 const comparableIds=new Set(comparable.map(c=>c.id));
 const comparisonRows=comparable.map(c=>{
  const planned=sum(cycles,cy=>s.budgetPeriods[cy.start].budgets[c.id]);
  const actual=sum(rows.filter(r=>r.categoryId===c.id&&!r.fixed),signed);
  return {categoryId:c.id,name:c.name,planned,actual,remaining:add(planned,-actual)};
 });
 const planned=sum(comparisonRows,r=>r.planned),actual=sum(comparisonRows,r=>r.actual);
 const unbudgetedActual=sum(rows.filter(r=>!r.fixed&&!comparableIds.has(r.categoryId)),signed);
 return {status:'available',cycles:cycles.map(c=>c.start),rows:comparisonRows,planned,actual,remaining:add(planned,-actual),partialCategories:relevant.filter(c=>!comparableIds.has(c.id)).map(c=>c.name),unbudgetedActual};
}
/**
 * Every row is an actual transaction allocation in saved USD cents, using
 * recorded FX. Split categories/payment rows already reconcile in core.
 * Tag combinations are mutually exclusive; an expense never counts twice.
 */
export function lookbackReport(s,filters={}){
 const date=asOf(s),start=filters.start||C.cycleFor(date,s.settings.payday).start,end=filters.end||date;
 validRange(s,start,end,date);
 const {categoryId='',subcategory='',payee='',accountId='',tag='',untagged=false,spendingType='',group='category'}=filters;
 const cats=new Map(s.categories.map(c=>[c.id,c])),accounts=new Map(s.accounts.map(a=>[a.id,a.name]));
 ensure(groupChoices.some(([k])=>k===group),'Choose a valid breakdown.');
 ensure(!spendingType||typeNames.has(spendingType),'Choose a valid spending type.');
 if(categoryId)ensure(cats.has(categoryId),'Category not found.');
 if(accountId)ensure(accounts.has(accountId),'Account not found.');
 if(subcategory&&categoryId)ensure(cats.get(categoryId).subcategories.includes(subcategory),'Choose a subcategory of the selected category.');
 ensure(!tag||!untagged,'Choose either a tag or untagged transactions.');
 const base=C.spendingReport(s,{start,end,categoryId:categoryId||undefined,subcategory:subcategory||undefined,payee:payee||undefined,accountId:accountId||undefined});
 const txById=new Map(base.transactions.map(t=>[t.id,t])),tagNames=new Map(listTags(s).map(t=>[tagKey(t),t])),tagCache=new Map();
 const tagsFor=id=>{if(!tagCache.has(id)){const names=transactionTags(s,txById.get(id));tagCache.set(id,[...new Map(names.map(t=>[tagKey(t),tagNames.get(tagKey(t))||t])).values()].sort((a,b)=>tagKey(a).localeCompare(tagKey(b))))}return tagCache.get(id)};
 const rows=base.allocationRows.filter(r=>{
  if(spendingType&&typeOf(cats.get(r.categoryId))!==spendingType)return false;
  if(tag&&!tagsFor(r.transactionId).some(t=>tagKey(t)===tagKey(tag)))return false;
  if(untagged&&tagsFor(r.transactionId).length)return false;
  return true;
 });
 const payeeLabels=new Map(C.uniquePayees([...s.payees,...s.transactions.map(t=>t.payee)]).map(p=>[C.payeeKey(p),p]));
 const assign=r=>{
  const cat=cats.get(r.categoryId);
  switch(group){
   case 'subcategory':return {key:JSON.stringify([r.categoryId,r.subcategory||'']),label:(cat?.name||'Unknown category')+' · '+(r.subcategory||'No subcategory')};
   case 'payee':return {key:C.payeeKey(r.payee),label:payeeLabels.get(C.payeeKey(r.payee))||r.payee||'No payee'};
   case 'account':return {key:r.accountId,label:accounts.get(r.accountId)||'Unknown account'};
   case 'tags':{const names=tagsFor(r.transactionId);return {key:JSON.stringify(names.map(tagKey)),label:names.length?names.join(' · '):'Untagged'};}
   case 'spendingType':{const key=typeOf(cat);return {key,label:typeNames.get(key)};}
   default:return {key:r.categoryId,label:cat?.name||'Unknown category'};
  }
 };
 const grouped=new Map(),entries=new Map();
 for(const r of rows){
  const g=assign(r);
  if(!grouped.has(g.key))grouped.set(g.key,{...g,rows:[],ids:new Set()});
  const bucket=grouped.get(g.key);bucket.rows.push(r);bucket.ids.add(r.transactionId);
  if(!entries.has(r.transactionId))entries.set(r.transactionId,{transaction:txById.get(r.transactionId),rows:[],tags:tagsFor(r.transactionId)});
  entries.get(r.transactionId).rows.push(r);
 }
 const groups=[...grouped.values()].map(g=>({key:g.key,label:g.label,...totals(g.rows),count:g.ids.size,rows:g.rows,transactionIds:[...g.ids]})).sort((a,b)=>Math.abs(b.net)-Math.abs(a.net)||a.label.localeCompare(b.label));
 const spending=totals(rows);
 ensure(sum(groups,g=>g.net)===spending.net,'Report breakdown does not reconcile.');
 const whole=C.spendingReport(s,{start,end});
 const budget=lookbackBudgetComparison(s,{start,end,categoryId,subcategory,payee,accountId,tag,untagged,spendingType},rows);
 return {start,end,...spending,groups,rows,entries:[...entries.values()].map(entry=>({...entry,...totals(entry.rows)})).sort((a,b)=>b.transaction.date.localeCompare(a.transaction.date)||(b.transaction.createdAt||'').localeCompare(a.transaction.createdAt||'')),transactionCount:entries.size,wholeIncome:whole.income,wholeNetSpending:whole.expenses,wholeNetCashFlow:whole.net,incomeEntries:whole.transactions.filter(t=>t.type==='income'),budget};
}
const money=(n,ctx,c='USD')=>ctx.privacy?'••••':C.formatMoney(n,c);
const dateLabel=v=>new Date(v+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const option=(value,label,selected)=>'<option value="'+esc(value)+'"'+(value===selected?' selected':'')+'>'+esc(label)+'</option>';
const btn=(name,attrs,style='v-quiet')=>'<button type="button" class="'+style+'" '+attrs+'>'+esc(name)+'</button>';
const select=(label,attr,values,selected)=>'<label>'+esc(label)+'<select '+attr+'>'+values.map(([v,l])=>option(v,l,selected)).join('')+'</select></label>';
const card=html=>'<section class="v-card">'+html+'</section>';
const metric=(label,value,ctx)=>'<div><p>'+esc(label)+'</p><strong class="v-number">'+esc(money(value,ctx))+'</strong></div>';
const presets=[['cycle','This pay cycle'],['prevcycle','Last pay cycle'],['month','This month'],['prevmonth','Last month'],['year','This year'],['prevyear','Last year'],['all','All posted history'],['custom','Custom dates']];
export function lookbackRange(s,mode,date=asOf(s)){
 const c=C.cycleFor(date,s.settings.payday),first=date.slice(0,7)+'-01',year=date.slice(0,4);
 switch(mode){
  case 'prevcycle':{const end=C.shiftDate(c.start,-1);return {start:C.cycleFor(end,s.settings.payday).start,end};}
  case 'month':return {start:first,end:date};
  case 'prevmonth':{const end=C.shiftDate(first,-1);return {start:end.slice(0,7)+'-01',end};}
  case 'year':return {start:year+'-01-01',end:date};
  case 'prevyear':{const y=String(Number(year)-1).padStart(4,'0');return {start:y+'-01-01',end:y+'-12-31'};}
  case 'all':return {start:s.transactions.reduce((a,t)=>t.date<a?t.date:a,date),end:date};
  default:return {start:c.start,end:date};
 }
}
// Use compact bars with the exact displayed totals; omit monetary
// proportions completely in Private mode.
function reportBar(value,max,ctx,color='#698eb9'){
 if(ctx.privacy)return '';
 return '<div class="v-track" aria-hidden="true"><span style="width:'+(Math.abs(value)/Math.max(1,max)*100).toFixed(2)+'%;background:'+(value<0?'#b56a80':color)+'"></span></div>';
}
function budgetMarkup(b,ctx){
 if(b.status==='unavailable')return card('<h2>Budget comparison</h2><p class="v-alert">'+esc(b.reason)+'</p>'+(b.missingCycles.length?'<p>Missing plans for '+b.missingCycles.length+' cycle'+(b.missingCycles.length===1?'':'s')+': '+esc(b.missingCycles.map(dateLabel).join(' · '))+'</p>':'')+'<p>No budget amount has been inferred.</p>');
 return card('<h2>Budget comparison · '+b.cycles.length+' complete cycle'+(b.cycles.length===1?'':'s')+'</h2><p>Only categories with an explicit saved limit for every included cycle. Compares posted flexible spending, not separately reserved recurring bills.</p><div class="v-grid2">'+metric('Saved budget',b.planned,ctx)+metric('Actual flexible spending',b.actual,ctx)+metric(ctx.privacy?'Budget variance':b.remaining<0?'Over budget':'Remaining budget',Math.abs(b.remaining),ctx)+metric('Other flexible spending (no complete budget)',b.unbudgetedActual,ctx)+'</div>'+
 (!ctx.privacy?'<div><p>Saved budget</p>'+reportBar(b.planned,Math.max(Math.abs(b.planned),Math.abs(b.actual)),ctx,'#ad8c3f')+'<p>Actual flexible spending</p>'+reportBar(b.actual,Math.max(Math.abs(b.planned),Math.abs(b.actual)),ctx)+'</div>':'')+
 (b.partialCategories.length?'<p>Excluded from comparison: '+esc(b.partialCategories.join(' · '))+' (missing one or more category limits).</p>':'')+
 '<div class="v-list">'+(ctx.privacy?[...b.rows].sort((a,b)=>a.name.localeCompare(b.name)):b.rows).map(r=>'<div class="v-list-item"><strong>'+esc(r.name)+'</strong><div class="v-grid2">'+metric('Budget',r.planned,ctx)+metric('Actual',r.actual,ctx)+metric(ctx.privacy?'Budget variance':r.remaining<0?'Over budget':'Remaining',Math.abs(r.remaining),ctx)+'</div></div>').join('')+'</div>');
}
const models=new WeakMap();
function initialModel(s,route,date){
 const supplied=typeof route?.start==='string'&&typeof route?.end==='string';
 return {...(supplied?{start:route.start,end:route.end}:lookbackRange(s,'month',date)),mode:supplied?'custom':'month',categoryId:route?.categoryId||'',subcategory:route?.subcategory||'',payee:route?.payee||'',accountId:route?.accountId||'',tag:route?.tag?'tag:'+tagKey(route.tag):'',spendingType:route?.spendingType||'',group:groupChoices.some(([k])=>k===route?.group)?route.group:'category',drill:null,limit:50,incomeOpen:!!route?.showIncome,incomeLimit:50,error:'',...(route?.lookbackState||{})};
}
function transactionMarkup(s,record,rows,ctx){
 const t=record.transaction,matched=totals(rows),value=t.type==='refund'?(t.reimbursement?matched.reimbursements:matched.refunds):matched.gross;
 const kind=t.type==='refund'?(t.reimbursement?'Reimbursement':'Refund'):(t.transferFeeOf?'Transfer fee':'Expense');
 const cat=t.allocations?.length?'Split categories':s.categories.find(c=>c.id===t.categoryId)?.name;
 const account=t.payments?.length?'Split payment · '+t.payments.length+' accounts':s.accounts.find(a=>a.id===t.accountId)?.name;
 const original=C.reportingPayee(s,t),actual=t.payee||'';
 return '<button type="button" class="v-payee-transaction" data-lookback-entry="'+esc(t.id)+'"><span><strong>'+esc(actual||kind)+'</strong><small>'+esc([dateLabel(t.date),kind,cat,t.subcategory,account].filter(Boolean).join(' · '))+'</small>'+(original&&actual!==original?'<small>Reported under '+esc(original)+'</small>':'')+(record.tags.length?'<small>Tags: '+esc(record.tags.join(' · '))+'</small>':'')+'</span><span class="v-payee-entry-value"><strong>'+esc((ctx.privacy?'':t.type==='refund'?'+':'−')+money(value,ctx))+'</strong><small>'+esc(value!==C.usdMinor(t)?'Matched portion · total '+money(t.amount,ctx,t.currency):t.currency!=='USD'?money(t.amount,ctx,t.currency)+' actual':'USD equivalent')+'</small></span><span class="v-payee-chevron" aria-hidden="true">›</span></button>';
}
function incomeMarkup(s,t,ctx){
 const cat=C.incomeCategoryName(s,t.incomeCategoryId),account=s.accounts.find(a=>a.id===t.accountId)?.name;
 return '<button type="button" class="v-payee-transaction" data-lookback-entry="'+esc(t.id)+'"><span><strong>'+esc(t.payee||'Income')+'</strong><small>'+esc([dateLabel(t.date),cat,t.incomeSubcategory,account].filter(Boolean).join(' · '))+'</small></span><span class="v-payee-entry-value"><strong>'+esc((ctx.privacy?'':'+')+money(C.usdMinor(t),ctx))+'</strong>'+(t.currency!=='USD'?'<small>'+esc(money(t.amount,ctx,t.currency)+' actual')+'</small>':'')+'</span><span class="v-payee-chevron" aria-hidden="true">›</span></button>';
}
function rememberRoute(route,model){
 // app.openEntry copies its return route. Persist only view preferences (no
 // financial amounts) so returning from an entry restores this exact report.
 const {error,...view}=model;
 try{route.lookbackState={...view};}catch{}
}
/** Standalone report route: renderLookback(root, ctx, route). */
export function renderLookback(root,ctx,route={}){
 const s=ctx.state,date=ctx.date||asOf(s);
 let model=models.get(route);
 if(!model){model=initialModel(s,route,date);models.set(route,model);}
 if(model.mode!=='custom')Object.assign(model,lookbackRange(s,model.mode,date));
 root.classList?.add('pf-view','v-lookback');
 const reset=()=>{model.drill=null;model.limit=50;model.incomeLimit=50;model.error=''};
 const guarded=()=>ctx.confirmDiscard?.()!==false;
 function draw(){
  const cats=s.categories,accounts=s.accounts,payees=C.uniquePayees([...s.payees,...s.transactions.map(t=>t.payee)]).sort((a,b)=>a.localeCompare(b)),tags=listTags(s);
  const selectedCat=cats.find(c=>c.id===model.categoryId),subcats=[...new Set((selectedCat?[selectedCat]:cats).flatMap(c=>c.subcategories||[]))].sort((a,b)=>a.localeCompare(b));
  if(!subcats.includes(model.subcategory))model.subcategory='';
  let report=null;
  try{report=lookbackReport(s,{...model,tag:model.tag.startsWith('tag:')?model.tag.slice(4):'',untagged:model.tag==='none'});}
  catch(e){model.error=e.message;}
  const tagList=[['','All tags'],['none','Untagged'],...tags.map(t=>['tag:'+tagKey(t),t])];
  const filterHtml='<div class="v-grid2">'+select('Category','data-lb-filter="categoryId"',[['','All categories'],...cats.map(c=>[c.id,c.name+(c.archived?' (archived)':'')])],model.categoryId)+
   select('Subcategory','data-lb-filter="subcategory"',[['','All subcategories'],...subcats.map(x=>[x,x])],model.subcategory)+
   select('Payee','data-lb-filter="payee"',[['','All payees'],...payees.map(p=>[C.payeeKey(p),p])],C.payeeKey(model.payee))+
   select('Payment account','data-lb-filter="accountId"',[['','All accounts'],...accounts.map(a=>[a.id,a.name])],model.accountId)+
   select('Tag','data-lb-filter="tag"',tagList,model.tag)+
   select('Spending type','data-lb-filter="spendingType"',[['','All types'],...SPENDING_TYPES],model.spendingType)+
   select('Breakdown by','data-lb-filter="group"',groupChoices,model.group)+'</div>';
  const controls=card('<h2>Date range</h2>'+select('Period','data-lb-period',presets,model.mode)+'<div class="v-grid2"><label>From<input type="date" data-lb-start value="'+esc(model.start)+'" max="'+esc(date)+'"></label><label>To<input type="date" data-lb-end value="'+esc(model.end)+'" max="'+esc(date)+'"></label></div>'+btn('Apply dates','data-lb-apply','v-primary')+'<h2>Spending filters</h2>'+filterHtml+btn('Clear filters','data-lb-clear'));
  const classify=card('<details data-lb-class-details><summary>Classify categories</summary><p>Choose fixed, variable or discretionary yourself. Unclassified is the starting point. Current classification is applied to historical category totals; it does not change budget reservations or billed transactions.</p><form data-lb-classification class="v-form">'+cats.map(c=>'<label>'+esc(c.name+(c.archived?' (archived)':''))+'<select data-lb-class-select="'+esc(c.id)+'">'+SPENDING_TYPES.map(([v,l])=>option(v,l,typeOf(c))).join('')+'</select></label>').join('')+'<button type="submit" class="v-primary">Save classifications</button></form></details>');
  let body='';
  if(report){
   body+=card('<p>'+esc(dateLabel(report.start)+' – '+dateLabel(report.end))+'</p><p>Net spending matching filters</p><strong class="v-value">'+esc(money(report.net,ctx))+'</strong><div class="v-grid2">'+metric('Gross expenses',report.gross,ctx)+metric('Refunds',report.refunds,ctx)+metric('Reimbursements',report.reimbursements,ctx)+'<div><p>Matching transactions</p><strong>'+report.transactionCount+'</strong></div></div><p>Posted expenses minus refunds and reimbursements, converted using saved transaction exchange rates. Income, transfers and balance adjustments are not spending.</p>');
   body+=card('<h2>Whole date range (before spending filters)</h2><div class="v-grid2">'+metric('Posted income',report.wholeIncome,ctx)+metric('Net spending',report.wholeNetSpending,ctx)+metric('Income less net spending',report.wholeNetCashFlow,ctx)+'</div>');
   body+=card('<details data-lb-income-details'+(model.incomeOpen?' open':'')+'><summary>Posted income transactions · '+report.incomeEntries.length+'</summary><p>Income for the whole selected date range, before spending filters. Reimbursements remain in the spending report as recovered cash, not earned income.</p>'+
    (report.incomeEntries.slice(0,model.incomeLimit).map(t=>incomeMarkup(s,t,ctx)).join('')||'<p>No posted income in this period.</p>')+
    (report.incomeEntries.length>model.incomeLimit?btn('Show more income transactions','data-lb-income-more','v-primary'):'')+'</details>');
   const chosen=report.groups.find(g=>g.key===model.drill),displayGroups=ctx.privacy?[...report.groups].sort((a,b)=>a.label.localeCompare(b.label)):report.groups;
   const maxGroup=displayGroups.reduce((max,g)=>Math.max(max,Math.abs(g.net)),1);
   body+=card('<h2>Breakdown: '+esc(groupChoices.find(([k])=>k===model.group)[1])+'</h2>'+(model.group==='tags'?'<p>Grouped by exact combinations of tags so every transaction is counted once. Filter by an individual tag to see all its transactions.</p>':'')+(model.group==='spendingType'?'<p>Uses current user-assigned category types, including unclassified. Split categories use their respective allocated amounts.</p>':'')+(report.groups.length?'<div class="v-list">'+displayGroups.map(g=>'<button type="button" class="v-category-row" data-lb-group="'+esc(g.key)+'" aria-pressed="'+(model.drill===g.key)+'"><span><strong>'+esc(g.label)+'</strong><small>'+g.count+' '+(g.count===1?'transaction':'transactions')+'</small>'+reportBar(g.net,maxGroup,ctx)+'</span><strong>'+esc(money(g.net,ctx))+'</strong><span>›</span></button>').join('')+'</div>':'<div class="v-empty">No matching spending.</div>'));
   const entries=chosen?report.entries.filter(x=>chosen.transactionIds.includes(x.transaction.id)):report.entries;
   body+=budgetMarkup(report.budget,ctx)+card('<h2>'+esc(chosen?'Transactions · '+chosen.label:'Matching transactions')+' · '+entries.length+'</h2>'+(chosen?btn('Show all matching transactions','data-lb-undrill'):'')+'<p>Tap a posted transaction to see its original record. Displayed amounts reflect the matched portion of splits.</p>'+
    (entries.slice(0,model.limit).map(entry=>transactionMarkup(s,entry,chosen?chosen.rows.filter(r=>r.transactionId===entry.transaction.id):entry.rows,ctx)).join('')||'<div class="v-empty">No matching transactions.</div>')+
    (entries.length>model.limit?btn('Show more','data-lb-more','v-primary'):''));
  }
  const wasOpen=root.querySelector('[data-lb-class-details]')?.open;
  root.innerHTML='<header><button type="button" class="v-quiet" data-lb-back>‹ Insights</button><h1>Lookback</h1><p>Review actual financial history across dates, categories, accounts, people and events.</p></header>'+controls+classify+(model.error?'<p class="v-error" role="alert">'+esc(model.error)+'</p>':'')+body;
  if(wasOpen&&root.querySelector('[data-lb-class-details]'))root.querySelector('[data-lb-class-details]').open=true;
  rememberRoute(route,model);
  const q=sel=>root.querySelector(sel),on=(sel,type,fn)=>q(sel)?.addEventListener(type,fn),one=(sel,fn)=>on(sel,'click',fn);
  one('[data-lb-back]',()=>ctx.navigate('more'));
  on('[data-lb-period]','change',ev=>{if(!guarded()){ev.target.value=model.mode;return}model.mode=ev.target.value;if(model.mode!=='custom')Object.assign(model,lookbackRange(s,model.mode,date));reset();draw()});
  one('[data-lb-apply]',()=>{if(!guarded())return;const start=q('[data-lb-start]').value,end=q('[data-lb-end]').value;try{validRange(s,start,end,date);model.mode='custom';Object.assign(model,{start,end});reset()}catch(e){model.error=e.message;}draw()});
  root.querySelectorAll('[data-lb-filter]').forEach(el=>el.addEventListener('change',()=>{const key=el.dataset.lbFilter;if(!guarded()){el.value=model[key];return}model[key]=el.value;if(key==='categoryId')model.subcategory='';reset();draw()}));
  one('[data-lb-clear]',()=>{if(!guarded())return;for(const k of ['categoryId','subcategory','payee','accountId','tag','spendingType'])model[k]='';reset();draw()});
  root.querySelectorAll('[data-lb-group]').forEach(el=>el.addEventListener('click',()=>{if(!guarded())return;model.drill=el.dataset.lbGroup;model.limit=50;draw();q('[data-lookback-entry]')?.scrollIntoView?.({block:'nearest'})}));
  one('[data-lb-undrill]',()=>{if(!guarded())return;model.drill=null;model.limit=50;draw()});
  one('[data-lb-more]',()=>{if(!guarded())return;model.limit+=50;draw()});
  on('[data-lb-income-details]','toggle',ev=>{model.incomeOpen=ev.target.open;rememberRoute(route,model)});
  one('[data-lb-income-more]',()=>{if(!guarded())return;model.incomeLimit+=50;model.incomeOpen=true;draw()});
  root.querySelectorAll('[data-lookback-entry]').forEach(el=>el.addEventListener('click',()=>{rememberRoute(route,model);ctx.openEntry({transactionId:el.dataset.lookbackEntry})}));
  on('[data-lb-classification]','submit',ev=>{ev.preventDefault();try{const next=copy(s);ev.target.querySelectorAll('[data-lb-class-select]').forEach(el=>setCategorySpendingType(next,el.dataset.lbClassSelect,el.value));C.validateState(next);ctx.onChange(next);ctx.announce?.('Spending classifications saved.');}catch(e){model.error=e.message;draw()}});
 }
 draw();
}
