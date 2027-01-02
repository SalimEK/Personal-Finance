import * as C from './core.js';
import {favouriteStar,toggleFavouriteFromView} from './favourites.js';
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const amount=(ctx,v,c='USD')=>ctx.privacy?'••••':C.formatMoney(v,c);
const rowDate=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const periodOptions=[['cycle','Current pay cycle'],['month','This month'],['year','This year'],['all','All time']];
function range(ctx,period){
 const date=ctx.date||C.today(),cycle=C.cycleFor(date,ctx.state.settings.payday);
 const earliest=ctx.state.transactions.filter(t=>t.type==='income'||t.reimbursement).map(t=>t.date).sort()[0]||date;
 return {start:period==='all'?earliest:period==='year'?date.slice(0,4)+'-01-01':period==='month'?date.slice(0,7)+'-01':cycle.start,end:date};
}
export function renderIncome(root,ctx,params={}){
 const {state}=ctx,period=periodOptions.some(x=>x[0]===params.incomePeriod)?params.incomePeriod:'cycle';
 const incomeBack=params.incomeBack==='home'?'home':'activity';
 const selected=params.incomeCategoryId,all=selected===undefined,cat=selected===''?{id:'',name:'Uncategorised',subcategories:[]}:C.incomeCategories(state).find(c=>c.id===selected);
 const account=params.incomeAccount||'',payer=params.incomePayer||'',subcat=params.incomeSubcategory||'';
 const options=(items,value)=>items.map(([id,name])=>'<option value="'+e(id)+'"'+(String(value)===String(id)?' selected':'')+'>'+e(name)+'</option>').join('');
 const report=C.incomeReport(state,{...range(ctx,period),categoryId:selected,accountId:account,payer,subcategory:subcat});
 const navigate=patch=>ctx.navigate('income',{...params,...patch});
 const categoryRows=report.categories.filter(c=>!c.archived||c.count>0).filter(c=>c.id||c.count).map(c=>'<div class="v-list-item pf-income-category"><button type="button" class="pf-fav-open" data-income-category="'+e(c.id)+'"><span><strong>'+e(c.name)+(c.archived?' · Archived':'')+'</strong><small>'+c.count+' '+(c.count===1?'entry':'entries')+'</small></span><span class="v-number v-positive">'+e(amount(ctx,c.received))+' ›</span></button>'+(!c.archived&&c.id?'<button type="button" class="v-quiet pf-income-add-category" data-income-add-category="'+e(c.id)+'" aria-label="Add income: '+e(c.name)+'">＋</button>':'')+'</div>').join('');
 const txRows=rows=>rows.map(t=>{
  const category=t.reimbursement?'Linked reimbursement':C.incomeCategoryName(state,t.incomeCategoryId);
  return '<div class="v-list-item"><div class="v-row"><strong class="v-wrap">'+e(t.payee||'Income')+'</strong><strong class="v-number v-positive">'+e(amount(ctx,t.amount,t.currency))+'</strong></div><div class="v-row"><span class="v-muted v-wrap">'+e([rowDate(t.date),category,t.incomeSubcategory,state.accounts.find(a=>a.id===t.accountId)?.name].filter(Boolean).join(' · '))+'</span><span class="v-transaction-actions">'+favouriteStar(state,t)+'<button type="button" class="v-quiet" data-income-tx="'+e(t.id)+'">View / edit</button></span></div></div>';
 }).join('');
 root.classList?.add('pf-view','pf-income-page');
 root.innerHTML='<header><button type="button" class="v-quiet" data-income-back>‹ '+(all?incomeBack==='home'?'Home':'Activity':'Income')+'</button><h1>'+e(all?'Income':cat?.name||'Income category')+'</h1><p>Posted incoming money. Reimbursements stay linked to expenses.</p></header>'+
 '<section class="v-card"><div class="v-row"><div><span class="v-muted">Income received</span><h2 class="v-positive">'+e(amount(ctx,report.income))+'</h2></div><button type="button" class="v-primary" data-income-add>＋ Add income</button></div>'+
 (all&&report.reimbursements?'<div class="v-row"><span>Linked reimbursements</span><strong>'+e(amount(ctx,report.reimbursements))+'</strong></div><div class="v-row"><span>Cash inflow (income + reimbursements)</span><strong>'+e(amount(ctx,report.cashInflows))+'</strong></div>':'')+
 '<p class="v-muted">'+e(rowDate(report.start)+' – '+rowDate(report.end))+'</p><div class="v-grid2"><label>Period<select data-income-period>'+options(periodOptions,period)+'</select></label><label>Account<select data-income-account>'+options([['','All accounts'],...state.accounts.map(a=>[a.id,a.name])],account)+'</select></label></div>'+
 '<label>Payer<select data-income-payer>'+options([['','All payers'],...C.uniquePayees(state.transactions.filter(t=>t.type==='income'||t.reimbursement).map(t=>t.payee)).sort((a,b)=>a.localeCompare(b)).map(p=>[p,p])],payer)+'</select></label>'+
 (!all&&cat?.subcategories.length?'<label>Subcategory<select data-income-subcategory>'+options([['','All subcategories'],...cat.subcategories.map(x=>[x,x])],subcat)+'</select></label>':'')+'</section>'+
 (all?'<section class="v-card"><div class="v-row"><h2>Income categories</h2><button type="button" class="v-quiet" data-income-manage>Manage categories</button></div>'+(categoryRows||'<div class="v-empty">No income categories yet. Create your own in Manage categories.</div>')+'</section>':'')+
 '<section class="v-card"><h2>Income history</h2>'+(report.transactions.length?'<div class="v-list">'+txRows(report.transactions)+'</div>':'<div class="v-empty">No income recorded for this selection.</div>')+'</section>'+
 (report.recovered.length?'<section class="v-card"><h2>Linked reimbursements</h2><p>These credits have already reduced their original expenses. They are not counted as earned income.</p><div class="v-list">'+txRows(report.recovered)+'</div></section>':'');
 root.querySelector('[data-income-back]')?.addEventListener('click',()=>all?ctx.navigate(incomeBack):navigate({incomeCategoryId:undefined,incomeSubcategory:''}));
 root.querySelector('[data-income-manage]')?.addEventListener('click',()=>ctx.navigate('lists'));
 root.querySelector('[data-income-add]')?.addEventListener('click',()=>ctx.openEntry({type:'income',...(cat&&!cat.archived&&cat.id?{incomeCategoryId:cat.id,...(subcat?{incomeSubcategory:subcat}:{})}:{})}));
 root.querySelectorAll('[data-income-category]').forEach(b=>b.addEventListener('click',()=>navigate({incomeCategoryId:b.dataset.incomeCategory,incomeSubcategory:''})));
 root.querySelectorAll('[data-income-add-category]').forEach(b=>b.addEventListener('click',()=>ctx.openEntry({type:'income',incomeCategoryId:b.dataset.incomeAddCategory})));
 root.querySelectorAll('[data-income-tx]').forEach(b=>b.addEventListener('click',()=>ctx.openEntry({transactionId:b.dataset.incomeTx})));
 root.querySelectorAll('[data-favourite-transaction]').forEach(b=>b.addEventListener('click',()=>{try{toggleFavouriteFromView(ctx,b.dataset.favouriteTransaction)}catch(err){ctx.announce?.(err.message)}}));
 for(const [selector,key] of [['period','incomePeriod'],['account','incomeAccount'],['payer','incomePayer'],['subcategory','incomeSubcategory']])root.querySelector('[data-income-'+selector+']')?.addEventListener('change',ev=>navigate({[key]:ev.target.value}));
}
