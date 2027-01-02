import {tagKey,isPresetTag,listTags,createTag,renameTag,mergeTag,removeTag,transactionTags} from './tags-data.js';
import {formatMoney,usdMinor,today} from './core.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const copy=v=>JSON.parse(JSON.stringify(v));
const dateLabel=v=>new Date(v+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const money=(n,ctx,c='USD')=>ctx.privacy?'••••':formatMoney(n,c);
const sum=(a,b)=>{const n=a+b;if(!Number.isSafeInteger(n))throw Error('Tag total is too large.');return n;};
// Each label is its own report; never add totals across overlapping tags.
export function tagTotals(s,{asOf=s.settings?.demoDate||today(),year='all'}={}){
 const records=new Map(listTags(s).map(name=>[tagKey(name),{key:tagKey(name),name,gross:0,refunds:0,reimbursements:0,income:0,net:0,transactions:[]}]));
 for(const t of s.transactions){
  if(t.date>asOf||(year!=='all'&&String(year)!==t.date.slice(0,4)))continue;
  for(const tag of transactionTags(s,t)){
   const r=records.get(tagKey(tag));if(!r)continue;
   const field=t.type==='expense'?'gross':t.type==='refund'?(t.reimbursement?'reimbursements':'refunds'):t.type==='income'?'income':null;
   if(field)r[field]=sum(r[field],usdMinor(t));
   r.transactions.push(t);
  }
 }
 for(const r of records.values()){
  r.net=sum(sum(r.gross,-r.refunds),-r.reimbursements);
  r.transactions.sort((a,b)=>b.date.localeCompare(a.date)||(b.createdAt||'').localeCompare(a.createdAt||''));
 }
 return [...records.values()];
}
function yearOptions(s,asOf,year){
 const years=[...new Set([...s.transactions.map(t=>t.date.slice(0,4)),asOf.slice(0,4)])].sort((a,b)=>b.localeCompare(a));
 return '<label class="v-tag-year">Period<select data-tag-year aria-label="Tag report year"><option value="all"'+(year==='all'?' selected':'')+'>All time</option>'+years.map(y=>'<option value="'+esc(y)+'"'+(year===y?' selected':'')+'>'+esc(y)+'</option>').join('')+'</select></label>';
}
function tagRows(rows,ctx){
 return rows.map(r=>'<button type="button" class="v-payee-row v-tag-row" data-tag-key="'+esc(r.key)+'"><span class="v-payee-icon" aria-hidden="true">#</span><span class="v-payee-name"><strong>'+esc(r.name)+'</strong><small>'+r.transactions.length+' '+(r.transactions.length===1?'entry':'entries')+(isPresetTag(r.name)?' · Preset':'')+'</small></span><strong class="v-payee-amount">'+esc(money(r.net,ctx))+'</strong><span class="v-payee-chevron" aria-hidden="true">›</span></button>').join('')||'<div class="v-empty">No matching tags.</div>';
}
function ledgerRow(t,ctx){
 const s=ctx.state,kind=t.type==='expense'?(t.transferFeeOf?'Transfer fee':'Expense'):t.type==='refund'?(t.reimbursement?'Reimbursement':'Refund'):t.type==='income'?'Income':t.type==='adjustment'?'Balance adjustment':'Transfer';
 const cat=t.allocations?.length?'Split categories':s.categories.find(c=>c.id===t.categoryId)?.name;
 const account=t.payments?.length?'Split payment':s.accounts.find(a=>a.id===t.accountId)?.name;
 const affectsSpending=['expense','refund'].includes(t.type);
 const prefix=t.type==='expense'?'−':t.type==='refund'||t.type==='income'?'+':'';
 return '<button type="button" class="v-payee-transaction" data-tag-tx="'+esc(t.id)+'"><span><strong>'+esc(t.payee||kind)+'</strong><small>'+esc([dateLabel(t.date),kind,cat,t.subcategory,account].filter(Boolean).join(' · '))+'</small>'+(!affectsSpending?'<small>Not included in net spending</small>':'')+'</span><span class="v-payee-entry-value"><strong>'+esc(prefix+money(t.amount,ctx,t.currency))+'</strong></span><span class="v-payee-chevron" aria-hidden="true">›</span></button>';
}
export function renderTags(root,ctx,selectedKey,selectedYear='all'){
 const s=ctx.state,asOf=ctx.date||s.settings?.demoDate||today(),year=selectedYear==='all'||/^\d{4}$/.test(String(selectedYear))?String(selectedYear):'all';
 const rows=tagTotals(s,{asOf,year}),selected=rows.find(r=>r.key===selectedKey);
 const nav=(key,tagYear=year)=>ctx.navigate('tags',{...(key?{tagKey:key}:{}),tagYear});
 const back='<button type="button" class="v-quiet" data-tags-back>‹ '+(selected?'Tags':'Settings')+'</button>';
 const header='<header>'+back+'<h1>'+esc(selected?.name||'Tags')+'</h1><p>'+esc(selected?'Spending tagged with '+selected.name+'.':'Group expenses across categories, for occasions and projects.')+'</p></header>';
 const manage=selected&&!isPresetTag(selected.name)?'<details class="v-card v-tag-manage"><summary>Manage tag</summary><form data-tag-rename class="v-form"><label>Rename<input name="name" required maxlength="80" value="'+esc(selected.name)+'"></label><button class="v-primary" type="submit">Rename</button></form>'+
  (rows.length>1?'<form data-tag-merge class="v-form"><label>Merge into<select name="target" required><option value="">Choose another tag…</option>'+rows.filter(r=>r.key!==selected.key).map(r=>'<option value="'+esc(r.name)+'">'+esc(r.name)+'</option>').join('')+'</select></label><button class="v-quiet" type="submit">Merge tags</button></form>':'')+
  '<button type="button" class="v-tag-danger" data-tag-delete>Delete tag</button><p>Only tag labels change. Your transactions, accounts and categories are preserved.</p></details>':selected?'<p class="v-muted">Preset tag · remove it from individual transactions if needed.</p>':'';
 root.classList?.add('pf-view','v-tags');
 root.innerHTML=header+'<div class="v-card">'+yearOptions(s,asOf,year)+'<p>Each tag has its own net spending total: expenses minus refunds and reimbursements, in USD equivalent. Tags can overlap, so don’t add their totals together.</p></div>'+
 (selected?'<section class="v-card"><h2>Net spent</h2><strong class="v-value">'+esc(money(selected.net,ctx))+'</strong><div class="v-tag-summary"><span>Expenses <b>'+esc(money(selected.gross,ctx))+'</b></span><span>Refunds <b>'+esc(money(selected.refunds,ctx))+'</b></span><span>Reimbursements <b>'+esc(money(selected.reimbursements,ctx))+'</b></span><span>Other income <b>'+esc(money(selected.income,ctx))+'</b></span></div></section>'+manage+
  '<section class="v-card"><h2>Transactions · '+selected.transactions.length+'</h2>'+(selected.transactions.map(t=>ledgerRow(t,ctx)).join('')||'<div class="v-empty">No transactions for this period yet.</div>')+'</section>':
  '<section class="v-card"><form class="v-form" data-tag-create><label>New tag<input name="name" required maxlength="80" placeholder="e.g. Christmas market"></label><button type="submit" class="v-primary">Create tag</button></form><label class="v-payee-search-label">Search tags<input type="search" data-tags-search placeholder="Search by name…" autocomplete="off"></label></section><section class="v-card" data-tags-list>'+tagRows(rows,ctx)+'</section>')+
 '<p class="v-error" data-tags-error role="alert" hidden></p>';
 const error=e=>{const node=root.querySelector('[data-tags-error]');if(node){node.hidden=false;node.textContent=e.message||String(e)}};
 const mutation=(fn,key)=>{try{const next=copy(s),result=fn(next);ctx.onChange(next);nav(typeof key==='function'?key(result):key);ctx.announce?.('Tags updated.')}catch(e){error(e)}};
 const bindRows=()=>root.querySelectorAll('[data-tag-key]').forEach(b=>b.onclick=()=>nav(b.dataset.tagKey));
 bindRows();
 root.querySelector('[data-tags-search]')?.addEventListener('input',ev=>{const q=tagKey(ev.target.value);root.querySelector('[data-tags-list]').innerHTML=tagRows(rows.filter(r=>r.key.includes(q)),ctx);bindRows()});
 root.querySelector('[data-tags-back]').onclick=()=>selected?nav(null):ctx.navigate('settings');
 root.querySelector('[data-tag-year]')?.addEventListener('change',ev=>nav(selected?.key,ev.target.value));
 root.querySelectorAll('[data-tag-tx]').forEach(b=>b.onclick=()=>ctx.openEntry({transactionId:b.dataset.tagTx}));
 const create=root.querySelector('[data-tag-create]');if(create)create.onsubmit=ev=>{ev.preventDefault();mutation(next=>createTag(next,create.elements.namedItem('name').value),tagKey)};
 const rename=root.querySelector('[data-tag-rename]');if(rename)rename.onsubmit=ev=>{ev.preventDefault();mutation(next=>renameTag(next,selected.name,rename.elements.namedItem('name').value),tagKey)};
 const merge=root.querySelector('[data-tag-merge]');if(merge)merge.onsubmit=ev=>{ev.preventDefault();const target=merge.elements.namedItem('target').value;if(!target||!window.confirm('Merge '+selected.name+' into '+target+'? Transactions are kept.'))return;mutation(next=>mergeTag(next,selected.name,target),tagKey)};
 root.querySelector('[data-tag-delete]')?.addEventListener('click',()=>{if(window.confirm('Delete '+selected.name+' from all transactions? No transactions or balances will be deleted.'))mutation(next=>removeTag(next,selected.name),null)});
}
