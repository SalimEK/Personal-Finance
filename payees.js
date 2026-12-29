import {payeeKey,uniquePayees,usdMinor,usdValue,formatMoney,today} from './core.js';

const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateLabel=v=>new Date(v+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const add=(n,m)=>{const total=n+m;if(!Number.isSafeInteger(total))throw Error('Payee total is too large.');return total;};
// This is a lifetime net expense report, not a cash-flow report. Refunds and
// reimbursements lower the original merchant's total, even if another payer
// issued the credit. A split ledger transaction is counted only once.
export function payeeTotals(s,asOf=s.settings?.demoDate||today()){
 const tx=s.transactions.filter(t=>t.date<=asOf);
 const names=uniquePayees([...s.payees,...tx.map(t=>t.payee)]);
 const records=new Map(names.map(name=>[payeeKey(name),{key:payeeKey(name),name,gross:0,refunds:0,reimbursements:0,tips:0,net:0,transactions:[]}]));
 const byId=new Map(tx.map(t=>[t.id,t]));
 for(const t of tx){
   if(t.type!=='expense'&&t.type!=='refund')continue;
   const original=t.type==='refund'&&t.refundOf?byId.get(t.refundOf):null;
   const key=payeeKey(original?.type==='expense'?original.payee:t.payee);
   const row=records.get(key);if(!row)continue;
   const amount=usdMinor(t);
   const field=t.type==='expense'?'gross':t.reimbursement?'reimbursements':'refunds';
   row[field]=add(row[field],amount);
   if(t.type==='expense'&&t.tipAmount)row.tips=add(row.tips,usdValue(t.tipAmount,t.currency,t.fx));
   row.transactions.push(t);
 }
 for(const r of records.values()){
   r.net=add(add(r.gross,-r.refunds),-r.reimbursements);
   r.transactions.sort((a,b)=>b.date.localeCompare(a.date)||(b.createdAt??'').localeCompare(a.createdAt??''));
 }
 return [...records.values()].sort((a,b)=>a.name.localeCompare(b.name,undefined,{sensitivity:'base'}));
}
const money=(n,ctx,currency='USD')=>ctx.privacy?'••••':formatMoney(n,currency);
const icon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg>';
const back=(label)=>'<button type="button" class="v-quiet" data-payees-back aria-label="'+e(label)+'">‹ '+e(label)+'</button>';
const header=(title,sub,returnLabel)=>'<header><div class="v-row">'+back(returnLabel)+'<button type="button" class="v-quiet" data-payees-manage>Manage payees</button></div><h1>'+e(title)+'</h1><p>'+e(sub)+'</p></header>';
const rowMarkup=(r,ctx)=>'<button type="button" class="v-payee-row" data-payee-key="'+e(r.key)+'"><span class="v-payee-icon">'+icon+'</span><span class="v-payee-name"><strong>'+e(r.name)+'</strong><small>'+r.transactions.length+' spending '+(r.transactions.length===1?'entry':'entries')+'</small></span><strong class="v-payee-amount">'+e(money(r.net,ctx))+'</strong><span class="v-payee-chevron" aria-hidden="true">›</span></button>';
const groupedMarkup=(rows,ctx)=>{
 if(!rows.length)return '<div class="v-empty">No matching payees.</div>';
 let previous='',html='';
 for(const r of rows){
   const first=(Array.from(r.name.trim())[0]||'#').toLocaleUpperCase();
   if(first!==previous){if(previous)html+='</section>';html+='<section class="v-payee-group"><h2>'+e(first)+'</h2>';previous=first}
   html+=rowMarkup(r,ctx);
 }
 return html+'</section>';
};
function bindRows(container,ctx){
 container.querySelectorAll('[data-payee-key]').forEach(el=>el.addEventListener('click',()=>ctx.navigate('payees',{payeeKey:el.dataset.payeeKey})));
}
function transactionMarkup(t,ctx){
 const account=ctx.state.accounts.find(a=>a.id===t.accountId)?.name||'Account';
 const category=t.allocations?.length?'Split · '+t.allocations.length+' allocations':ctx.state.categories.find(c=>c.id===t.categoryId)?.name;
 const kind=t.type==='expense'?'Expense':t.reimbursement?'Reimbursement':'Refund';
 const amount=money(t.amount,ctx,t.currency);
 const converted=t.currency!=='USD'?' · '+money(usdMinor(t),ctx)+' equivalent':'';
 return '<button type="button" class="v-payee-transaction" data-payee-transaction="'+e(t.id)+'"><span><strong>'+e(kind+(t.payee?' · '+t.payee:''))+'</strong><small>'+e([dateLabel(t.date),account,category,t.subcategory].filter(Boolean).join(' · '))+'</small>'+(t.tipAmount?'<small>Tip included: '+e(money(t.tipAmount,ctx,t.currency))+'</small>':'')+(t.note?'<small>'+e(t.note)+'</small>':'')+'</span><span class="v-payee-entry-value'+(t.type==='refund'?' v-positive':'')+'"><strong>'+e((t.type==='expense'?'−':'+')+amount)+'</strong>'+(converted?'<small>'+e(converted.slice(3))+'</small>':'')+'</span><span class="v-payee-chevron" aria-hidden="true">›</span></button>';
}
export function renderPayees(container,ctx,selectedKey=''){
 const rows=payeeTotals(ctx.state,ctx.date);
 const selected=selectedKey?rows.find(r=>r.key===selectedKey):null;
 container.classList.add('pf-view','v-payees-page');
 if(selected){
   container.innerHTML=header(selected.name,'Lifetime spending · USD equivalent at the original transaction rates.','Payees')
      +'<section class="v-card v-payee-summary"><p>Net spent</p><strong class="v-value">'+e(money(selected.net,ctx))+'</strong><div class="v-grid2"><div><p>Gross spending</p><strong class="v-number">'+e(money(selected.gross,ctx))+'</strong></div><div><p>Refunds</p><strong class="v-number v-positive">'+e(money(selected.refunds,ctx))+'</strong></div><div><p>Reimbursements</p><strong class="v-number v-positive">'+e(money(selected.reimbursements,ctx))+'</strong></div><div><p>Spending entries</p><strong class="v-number">'+selected.transactions.length+'</strong></div>'+(selected.tips?'<div><p>Tips included in gross spending</p><strong class="v-number">'+e(money(selected.tips,ctx))+'</strong></div>':'')+'</div></section>'
      +'<section class="v-card"><h2>Spending history</h2><p>Credits linked to this payee’s expenses appear here, even when paid by someone else.</p>'
      +(selected.transactions.map(t=>transactionMarkup(t,ctx)).join('')||'<div class="v-empty">No expense, refund or reimbursement records.</div>')+'</section>';
   container.querySelectorAll('[data-payee-transaction]').forEach(el=>el.addEventListener('click',()=>ctx.openEntry({transactionId:el.dataset.payeeTransaction})));
 }else{
   container.innerHTML=header('Payees','Lifetime net spending by payee, in USD equivalent.','More')
     +'<section class="v-card v-payees-intro"><label class="v-payee-search-label">Search payees<input type="search" data-payees-search placeholder="Search by name…" autocomplete="off"></label><p>Net spent = expenses minus refunds and reimbursements. Past transactions retain their original exchange rates.</p><p data-payees-count role="status">'+rows.length+' payees</p></section><div data-payees-results>'+groupedMarkup(rows,ctx)+'</div>';
   bindRows(container,ctx);
   const search=container.querySelector('[data-payees-search]');
   if(search)search.addEventListener('input',()=>{
     const query=payeeKey(search.value);const shown=rows.filter(r=>r.key.includes(query));
     container.querySelector('[data-payees-results]').innerHTML=groupedMarkup(shown,ctx);
     container.querySelector('[data-payees-count]').textContent=shown.length+' '+(shown.length===1?'payee':'payees');
     bindRows(container,ctx);
   });
 }
 container.querySelector('[data-payees-back]')?.addEventListener('click',()=>ctx.navigate(selected?'payees':'more'));
 container.querySelector('[data-payees-manage]')?.addEventListener('click',()=>ctx.navigate('lists'));
}
