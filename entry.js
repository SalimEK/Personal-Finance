import * as core from './core.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const copy=s=>structuredClone(s);
const today=ctx=>ctx.date||core.today();
const currencyDecimals=c=>c==='LBP'?0:2;
const moneyInput=(n,c)=>n==null?'':String(n/10**currencyDecimals(c));
const money=(n,c,privacy)=>privacy?'••••':core.formatMoney(n,c);
const id=()=>core.uid();
const kinds={expense:'Expense',income:'Income',transfer:'Transfer',refund:'Refund',adjustment:'Adjustment'};
const palette=[
 ['#bdd7f6','#3274b3','Blue'],['#e6dcf9','#7950ae','Lavender'],
 ['#f8e2d1','#b7723b','Peach'],['#d9efe3','#35835b','Mint'],
 ['#f8dce9','#b34f7e','Rose'],['#f7edbe','#977b2e','Gold'],
 ['#d4eff1','#378a95','Teal'],['#e5def5','#8667ab','Lilac']
];
const iconText={bank:'Bank',wallet:'Wallet',card:'Card',cash:'Cash',diamond:'Savings',travel:'Travel',shield:'Reserve',other:'Other'};
const iconSVG={bank:'<path d="M3 8l9-5 9 5M4 9h16M6 11v7m6-7v7m6-7v7M3 21h18"/>',wallet:'<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 10h18M15 15h4"/>',card:'<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 11h18m-6 4h3"/>',cash:'<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="3"/>',diamond:'<path d="m12 2 10 10-10 10L2 12 12 2Z"/>',travel:'<path d="m3 10 18-5-7 16-3-7-8-4Zm8 4 7-7"/>',shield:'<path d="m12 2 8 4v6c0 5-4 8-8 10-4-2-8-5-8-10V6l8-4Z"/>',other:'<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',};
const picture=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+(iconSVG[k]||iconSVG.wallet)+'</svg>';
function colors(a){const p=palette.find(x=>x[0]===a.color||x[1]===a.color)||palette[Math.max(0,(a.colorIndex??0)%palette.length)];return p;}
function heading(title,sub='',back='Back'){return '<div class="pf-entry-head"><button class="pf-back" type="button" data-entry-back aria-label="'+esc(back)+'">‹ <span>'+esc(back)+'</span></button><h1>'+esc(title)+'</h1>'+(sub?'<p>'+esc(sub)+'</p>':'')+'</div>';}
function options(items,chosen,placeholder='Choose…'){return (placeholder?'<option value="">'+esc(placeholder)+'</option>':'')+items.map(a=>'<option value="'+esc(a.id??a)+'" '+(String(a.id??a)===String(chosen)?'selected':'')+'>'+esc(a.name??a)+'</option>').join('')}
function error(el,msg){el.textContent=msg||'';el.hidden=!msg;if(msg)el.scrollIntoView?.({block:'nearest'});}
function label(text,control,help=''){return '<label class="pf-field"><span>'+text+'</span>'+control+(help?'<small>'+help+'</small>':'')+'</label>'}
function activeAccounts(s,include=[]){return s.accounts.filter(a=>(!a.archived&&a.active!==false)||include.includes(a.id))}
function activeCats(s,include=[]){return s.categories.filter(a=>(!a.archived&&a.active!==false)||include.includes(a.id))}
function dateSafe(v){return /^\d{4}-\d{2}-\d{2}$/.test(v||'')}
function occurrenceById(s,oid,ctxDate){if(!oid)return null;const m=String(oid).match(/\d{4}-\d{2}-\d{2}$/);const d=m?.[0]||ctxDate;const date=new Date(d+'T12:00:00Z');if(Number.isNaN(date.getTime()))return null;const start=new Date(date);start.setUTCDate(start.getUTCDate()-35);const end=new Date(date);end.setUTCDate(end.getUTCDate()+35);return core.occurrences(s,start.toISOString().slice(0,10),end.toISOString().slice(0,10)).find(o=>o.id===oid)||null;}
function txLabel(t){return t.payee||kinds[t.type]||'Transaction';}
export function renderEntry(root,ctx,opts={}){
 const s=ctx.state, asof=today(ctx);
 const original=opts.transactionId?s.transactions.find(t=>t.id===opts.transactionId):null;
 const template=!original&&opts.duplicateFrom?s.transactions.find(t=>t.id===opts.duplicateFrom&&['expense','income','transfer'].includes(t.type)):null;
 if(opts.duplicateFrom&&!template){root.innerHTML=heading('Transaction not found')+'<p class="pf-entry-note">Choose a saved expense, income or transfer to use as a new entry.</p>';root.querySelector('[data-entry-back]').onclick=()=>ctx.closeEntry();return;}

 const occurrenceId=opts.occurrenceId||original?.occurrenceId;
 const occ=occurrenceById(s,occurrenceId,asof);
 const bill=occ?s.bills.find(b=>b.id===occ.billId):null;
 if(opts.transactionId&&!original){root.innerHTML=heading('Transaction not found')+'<p class="pf-entry-note">This record may have been removed.</p>';root.querySelector('[data-entry-back]').onclick=()=>ctx.closeEntry();return;}
 if(occurrenceId&&!occ&&!original){root.innerHTML=heading('Scheduled bill not found')+'<p class="pf-entry-note">Check the bill schedule before recording payment.</p>';root.querySelector('[data-entry-back]').onclick=()=>ctx.closeEntry();return;}
 if(occ?.transactionId&&!original){ctx.openEntry({transactionId:occ.transactionId});return;}
 const linkedExpenseId=opts.refundOf||original?.refundOf;
 const src=linkedExpenseId?s.transactions.find(t=>t.id===linkedExpenseId):null;
 const reimbursement=original?.reimbursement===true||(!original&&opts.reimbursement===true&&!!src);
 if((opts.reimbursement||original?.reimbursement)&&src?.type!=='expense'){root.innerHTML=heading('Original expense not found')+'<p class="pf-entry-note">Reopen the original expense before recording a reimbursement.</p>';root.querySelector('[data-entry-back]').onclick=()=>ctx.closeEntry();return;}
 const claim=original?.type==='expense'?core.reimbursementClaim(s,original.id,asof):reimbursement&&src?core.reimbursementClaim(s,src.id,asof):null;
 // View-only privacy does not prevent entry, but prefilled amounts are shown
 // only after deliberately revealing the edit form.
 if(ctx.privacy&&!opts.revealPrivate&&(original||occ||src||template)){
   root.innerHTML='<section class="pf-entry">'+heading('Private mode','Recorded amounts are hidden. Reveal them only if you want to edit or verify this record.','Back')+'<button type="button" class="pf-primary" data-reveal-entry>Reveal amounts to edit</button></section>';
   root.querySelector('[data-entry-back]').onclick=()=>ctx.closeEntry();
   root.querySelector('[data-reveal-entry]').onclick=()=>renderEntry(root,ctx,{...opts,revealPrivate:true});return;
 }
 let type=original?.type||(occ?'expense':template?.type||opts.type||'expense');
 if(!kinds[type])type='expense';
 const firstAcc=core.defaultAccount(s)||activeAccounts(s,[original?.accountId,src?.accountId,bill?.accountId])[0];
 const templateAccount=template&&activeAccounts(s).find(a=>a.id===template.accountId);
 const templateCat=template&&activeCats(s).find(a=>a.id===template.categoryId);
 const splitSource=!!src?.allocations?.length;
 const sourceParts=splitSource?[...new Map(core.transactionAllocations(src).map(a=>[JSON.stringify([a.categoryId,a.subcategory]),a])).values()]:[];
 const existingParts=original?core.transactionAllocations(original):[];
 const splitRows=splitSource?sourceParts.map(a=>({categoryId:a.categoryId,subcategory:a.subcategory||'',amount:moneyInput(existingParts.filter(b=>b.categoryId===a.categoryId&&(b.subcategory||'')===(a.subcategory||'')).reduce((n,b)=>n+b.amount,0)||null,original?.currency||src.currency)})):
  (original?.allocations||template?.allocations)?.map(a=>({categoryId:template&&!activeCats(s).some(c=>c.id===a.categoryId)?'':a.categoryId,subcategory:a.subcategory||'',amount:moneyInput(a.amount,original?.currency||template.currency)}))||null;

 let model={
  type,date:original?.date||opts.date||asof,
  accountId:original?.accountId||opts.accountId||(reimbursement?'':src?.accountId||occ?.accountId||bill?.accountId||templateAccount?.id||firstAcc?.id||''),
  currency:original?.currency||occ?.currency||src?.currency||template?.currency||s.accounts.find(a=>a.id===(opts.accountId||occ?.accountId||firstAcc?.id))?.currency||'USD',
  accountAmount:original?.accountAmount!=null?moneyInput(original.accountAmount,s.accounts.find(a=>a.id===original.accountId)?.currency):'',direction:original?.direction||'increase',
  toAccountId:original?.toAccountId||(template&&activeAccounts(s).some(a=>a.id===template.toAccountId)?template.toAccountId:''), amount:original?moneyInput(original.amount,original.currency):occ?moneyInput(occ.amount,occ.currency):template?moneyInput(template.amount,template.currency):'',
  toAmount:original?.toAmount!=null?moneyInput(original.toAmount,s.accounts.find(a=>a.id===original.toAccountId)?.currency):'',
  fx:original?.fx??(occ?.fx||bill?.fx||''),categoryId:original?.categoryId||src?.categoryId||occ?.categoryId||bill?.categoryId||opts.categoryId||templateCat?.id||'',
  subcategory:original?.subcategory||src?.subcategory||occ?.subcategory||bill?.subcategory||opts.subcategory||(templateCat?.subcategories.includes(template.subcategory)?template.subcategory:'')||'',payee:original?.payee||(reimbursement?'':src?.payee||occ?.payee||bill?.payee||occ?.name||template?.payee||''),
  note:original?.note||template?.note||'',refundOf:original?.refundOf||src?.id||'',savingsContribution:original?.savingsContribution||false,
  reimbursable:!!original?.reimbursementExpectedUSD,reimbursementExpected:moneyInput(original?.reimbursementExpectedUSD,'USD'),split:splitRows
 };
 const candidates=occ&&!original?core.existingBillExpenses(s,occ.id,asof):[];
 const lockKind=!!(original||occ||src||type==='adjustment');
 const title=original?'Edit '+(reimbursement?'reimbursement':kinds[type].toLowerCase()):reimbursement?'Record reimbursement':occ?(occ.mode==='auto'?'Verify charge':'Mark bill paid'):src?'Record a refund':type==='adjustment'?'Adjust balance':'Add transaction';
 function draw(){
  const acct=s.accounts.find(a=>a.id===model.accountId),dest=s.accounts.find(a=>a.id===model.toAccountId);
  const native=acct?.currency||'USD';
  const c=['transfer','adjustment'].includes(model.type)?native:model.currency||native;
  const cx=model.type==='transfer'&&dest&&dest.currency!==c;
  const needFX=c==='LBP'||native==='LBP'||(model.type==='transfer'&&dest?.currency==='LBP');
  const cats=activeCats(s,[model.categoryId,...(model.split||[]).map(a=>a.categoryId)]);
  const cat=cats.find(a=>a.id===model.categoryId);
  const sub=(cat?.subcategories||[]).map(x=>typeof x==='string'?{id:x,name:x}:{id:x.id||x.name,name:x.name||x.id});
  const payees=core.uniquePayees(s.payees||[]).sort((a,b)=>a.localeCompare(b));
  const suggestedKeys=new Set(payees.map(core.payeeKey));
  const sameCurrencyTransfer=model.type==='transfer'&&!!dest&&!cx;
  const history=s.transactions.filter(t=>t.type===model.type&&t.payee&&suggestedKeys.has(core.payeeKey(t.payee))).sort((a,b)=>b.date.localeCompare(a.date));
  const matchesCategory=t=>!model.categoryId||core.transactionAllocations(t).some(a=>a.categoryId===model.categoryId);
  const recent=reimbursement?[]:core.uniquePayees([...history.filter(matchesCategory),...history.filter(t=>!matchesCategory(t))].map(t=>t.payee)).slice(0,5);
  const splitLabel=model.split?'Split allocations':'Category allocations';
  const splitHtml=model.type==='expense'||model.type==='refund'&&splitSource
   ?'<div class="pf-form-card pf-split-card"><div class="pf-split-heading"><h2>'+splitLabel+'</h2>'+(!splitSource?'<button type="button" class="pf-split-toggle" data-split-toggle>'+(model.split?'Remove split':'Split transaction')+'</button>':'')+'</div>'
    +(model.split?'<p class="pf-entry-note">'+(splitSource?'Allocate the actual receipt to the original categories. Leave unused allocations blank.':'Assign the amount to each category. Save records one account movement.')+'</p>'
    +model.split.map((a,i)=>'<div class="pf-split-row"><div class="pf-split-row-head"><strong>Allocation '+(i+1)+'</strong>'+(!splitSource&&model.split.length>2?'<button type="button" class="pf-split-remove" data-split-remove="'+i+'" aria-label="Remove allocation '+(i+1)+'">×</button>':'')+'</div>'
      +label('Category','<select name="splitCategory'+i+'" '+(splitSource?'disabled':'required')+'>'+options(cats,a.categoryId)+'</select>')
      +label('Subcategory','<select name="splitSubcategory'+i+'" '+(splitSource?'disabled':'')+'>'+options(s.categories.find(c=>c.id===a.categoryId)?.subcategories||[],a.subcategory||'','None')+'</select>')
      +label('Amount '+esc(c),'<input name="splitAmount'+i+'" type="text" inputmode="decimal" '+(splitSource?'':'required')+' placeholder="0" value="'+esc(a.amount)+'">')+'</div>').join('')
    +(!splitSource?'<button type="button" class="pf-secondary" data-split-add>+ Add allocation</button>':'')
    +'<p class="pf-split-total" data-split-total aria-live="polite"></p>':'')+'</div>':'';

  root.innerHTML='<section class="pf-entry">'+heading(title,occ?'Scheduled bills post only when you confirm payment.':'Keep a clear record of money in and out.',original||occ?'Back':'Cancel')
  +(!lockKind?'<div class="pf-kind-tabs" role="group" aria-label="Transaction type">'+Object.keys(kinds).filter(k=>k!=='adjustment').map(k=>'<button type="button" class="'+(k===model.type?'selected':'')+'" data-kind="'+k+'" aria-pressed="'+(k===model.type)+'">'+kinds[k]+'</button>').join('')+'</div>':'')
  +(occ?'<div class="pf-entry-alert"><strong>'+esc(occ.name||bill?.name)+'</strong><span>Scheduled due '+esc(occ.dueDate)+' · '+esc(money(occ.amount,occ.currency,ctx.privacy))+'</span><small>'+(occ.mode==='auto'?'This bank charge has not necessarily happened. Verify the actual amount, date and account before posting.':'Record what was actually paid, including any date or amount change.')+'</small></div>':'')
  +(src?'<div class="pf-entry-alert"><strong>'+(reimbursement?'Reimbursement of ':'Refund of ')+esc(txLabel(src))+'</strong><span>'+esc(src.date)+' · '+esc(money(src.amount,src.currency,ctx.privacy))+'</span></div>':'')
  +'<form class="pf-entry-form" novalidate>'
  +(candidates.length?'<div class="pf-form-card"><h2>Already recorded?</h2><p class="pf-entry-note">Select the existing expense if this bill was already entered. Linking it will not add another debit.</p>'+label('Existing expense','<select name="existingExpense">'+options(candidates.map(t=>({id:t.id,name:(t.likelyMatch?'Likely match · ':'')+t.date+' · '+txLabel(t)+' · '+money(t.amount,t.currency,ctx.privacy)+' · '+(s.accounts.find(a=>a.id===t.accountId)?.name||'Account')})),model.existingExpense,'Choose an existing expense…')+'</select>')+'<button class="pf-secondary" type="button" data-link-existing>Use existing expense</button></div>':'')
  +'<div class="pf-amount-card">'+label('Amount <b class="pf-currency">'+esc(c)+'</b>','<input name="amount" id="pf-amount" type="text" inputmode="decimal" autocomplete="off" required placeholder="0'+(c==='USD'?'.00':'')+'" value="'+esc(model.amount)+'">')+'<p>'+ (model.type==='transfer'?'Transfer principal only. Fees should be recorded separately as expenses.':model.type==='refund'?(reimbursement?'Record only money actually received. Reimbursements are credited to the receiving account, not earned income.':'Refunds reduce spending, not income.'):model.type==='adjustment'?'Use only to reconcile a balance discrepancy, not ordinary income or spending.':'Use the actual transaction amount.') +'</p></div>'
  +'<div class="pf-form-card">'+label(reimbursement?'Receiving account':model.type==='transfer'?'From account':'Account','<select name="accountId" required>'+options(activeAccounts(s,[model.accountId]).map(a=>({...a,name:a.name+' · '+a.currency})),model.accountId)+'</select>')
  +(!['transfer','adjustment'].includes(model.type)?label('Transaction currency','<select name="currency">'+options(['USD','LBP'],c,'')+'</select>'):'')
  +(c!==native?label('Actual amount posted to account · '+esc(native),'<input name="accountAmount" type="text" inputmode="decimal" required placeholder="Amount debited or credited" value="'+esc(model.accountAmount)+'">','Enter the amount actually posted to the account. This preserves the bank’s real transaction value.'):'')
  +(model.type==='adjustment'?label('Direction','<select name="direction">'+options([{id:'increase',name:'Increase balance'},{id:'decrease',name:'Decrease balance'}],model.direction,'')+'</select>'):'')
  +(model.type==='transfer'?label('To account','<select name="toAccountId" required>'+options(activeAccounts(s,[model.toAccountId]).filter(a=>a.id!==model.accountId).map(a=>({...a,name:a.name+' · '+a.currency})),model.toAccountId)+'</select>'):'')
  +(cx?label('Received amount · '+esc(dest.currency),'<input name="toAmount" type="text" inputmode="decimal" required placeholder="Amount credited" value="'+esc(model.toAmount)+'">','Enter the actual amount credited to the other account.'):sameCurrencyTransfer?'<p class="pf-inline-note">Both accounts have the same currency, so the received amount matches the transfer.</p>':'')
  +(model.type==='transfer'&&dest&&!['savings','reserve'].includes(acct?.kind)&&['savings','reserve'].includes(dest.kind)?'<label class="pf-check-field"><input name="savingsContribution" type="checkbox" '+(model.savingsContribution?'checked':'')+'> Counts toward this cycle’s savings target</label>':'')
  +(needFX?label('Actual exchange rate (LBP per $1 USD)','<input name="fx" type="text" inputmode="decimal" required value="'+esc(model.fx)+'" placeholder="Enter the rate used">','This rate is saved with the record. Later rate changes will not affect historical reports.'):'')
  +label(occ?'Actual payment date':'Transaction date','<input name="date" type="date" required value="'+esc(model.date)+'">')+'</div>'
  +(!['transfer','adjustment'].includes(model.type)?'<div class="pf-form-card">'+'<div class="pf-field"><span>'+(model.type==='income'||reimbursement?'Received from':'Payee')+'</span><button type="button" class="pf-payee-select" data-payee-picker aria-label="Choose '+(model.type==='income'||reimbursement?'payer':'payee')+'">'+esc(model.payee||'Choose payee…')+'<span aria-hidden="true">⌄</span></button><input name="payee" type="text" hidden value="'+esc(model.payee)+'"></div>'
  +(!original&&!occ&&!src&&recent.length?'<div class="pf-recent"><span>Recent payees</span><div>'+recent.map(p=>'<button type="button" data-recent="'+esc(p)+'">'+esc(p)+'</button>').join('')+'</div></div>':'')
  +((model.type==='expense'||model.type==='refund')&&!model.split?label('Category','<select name="categoryId" required'+(reimbursement?' disabled':'')+'>'+options(cats,model.categoryId)+'</select>')+(sub.length?label('Subcategory','<select name="subcategory"'+(reimbursement?' disabled':'')+'>'+options(sub,model.subcategory,'None')+'</select>'):''):'')+'</div>':'')
  +splitHtml
  +(model.type==='expense'?'<div class="pf-form-card pf-reimbursement-card"><label class="pf-check-field"><input name="reimbursable" type="checkbox" '+(model.reimbursable?'checked':'')+'> Reimbursable</label>'
   +(model.reimbursable?label('Expected reimbursement (USD)','<input name="reimbursementExpected" type="text" inputmode="decimal" placeholder="0.00" required value="'+esc(model.reimbursementExpected)+'">','Expected only; your accounts change when you record actual receipt.'):'')
   +(claim&&(claim.expected>0||claim.received>0)?'<div class="pf-reimbursement-summary"><div><small>Paid</small><strong>'+esc(money(claim.paid,'USD',ctx.privacy))+'</strong></div><div><small>Received</small><strong>'+esc(money(claim.received,'USD',ctx.privacy))+'</strong></div><div><small>Outstanding</small><strong>'+esc(money(claim.outstanding,'USD',ctx.privacy))+'</strong></div><div><small>Net cost</small><strong>'+esc(money(claim.netCost,'USD',ctx.privacy))+'</strong></div></div>':'')
   +(claim?.receipts?.length?'<div class="pf-reimbursement-receipts"><strong>Linked reimbursements</strong>'+claim.receipts.map(r=>'<button type="button" class="pf-account-row" data-reimbursement-receipt="'+esc(r.id)+'"><span><strong>'+esc(r.payee||'Reimbursement')+'</strong><small>'+esc(r.date)+' · '+esc(s.accounts.find(a=>a.id===r.accountId)?.name||'Account')+'</small></span><strong class="pf-positive">'+esc(money(r.amount,r.currency,ctx.privacy))+' ›</strong></button>').join('')+'</div>':'')+'</div>':'')
  +'<div class="pf-form-card">'+label('Note <span class="pf-optional">optional</span>','<textarea name="note" rows="2" maxlength="1000" placeholder="Add a detail">'+esc(model.note)+'</textarea>')+'</div>'
  +'<div class="pf-entry-error" role="alert" hidden></div>'
  +(!firstAcc?'<p class="pf-entry-note">Create an account before recording transactions.</p><button class="pf-primary" type="button" data-create-account>Create account</button>':'<button class="pf-primary" type="submit">'+(occ&&!original?'Confirm actual payment':original?'Save changes':reimbursement?'Save reimbursement':'Save '+kinds[model.type].toLowerCase())+'</button>')
  +(!original&&!occ&&!src&&firstAcc?'<button class="pf-secondary" type="submit" data-save-another>Save &amp; add another</button>':'')
  +(original?'<div class="pf-entry-actions">'+(['expense','income','transfer'].includes(original.type)?'<button type="button" class="pf-secondary" data-duplicate>Use as new transaction</button>':'')+(original.occurrenceId?'<button type="button" class="pf-secondary" data-unlink-bill>Unlink bill (keep expense)</button>':'')+(original.type==='expense'&&claim?.netCost>0?'<button type="button" class="pf-secondary" data-reimbursement>Record reimbursement</button><button type="button" class="pf-secondary" data-refund>Record refund</button>':'')+'<button type="button" class="pf-danger" data-delete>Delete transaction</button></div>':'')
  +'</form></section>';
  const f=root.querySelector('form'), err=root.querySelector('.pf-entry-error');
  function read(){
   for(const el of f.elements){if(el.name&&!/^split(Category|Subcategory|Amount)/.test(el.name))model[el.name]=el.type==='checkbox'?el.checked:el.value;}
   if(model.split)model.split.forEach((a,i)=>{a.categoryId=f['splitCategory'+i]?.value??a.categoryId;a.subcategory=f['splitSubcategory'+i]?.value??a.subcategory;a.amount=f['splitAmount'+i]?.value??a.amount});
  }
  function refreshSplit(){
   const el=root.querySelector('[data-split-total]');if(!model.split||!el)return;
   try{read();let total=core.parseMoney(model.amount||'0',c),allocated=model.split.reduce((n,a)=>n+core.parseMoney(a.amount||'0',c),0);el.textContent='Allocated '+core.formatMoney(allocated,c)+' · '+(allocated===total?'Balanced':allocated<total?'Remaining '+core.formatMoney(total-allocated,c):'Over by '+core.formatMoney(allocated-total,c));}catch{el.textContent='Enter valid amounts to balance the split.';}
  }
  root.querySelector('[data-split-toggle]')?.addEventListener('click',()=>{read();if(model.split){if(original?.allocations&&!window.confirm('Replace the split with a single category? The total account movement stays unchanged.'))return;model.categoryId=model.split[0]?.categoryId||model.categoryId;model.subcategory=model.split[0]?.subcategory||'';model.split=null}else{model.split=[{categoryId:model.categoryId,subcategory:model.subcategory,amount:model.amount},{categoryId:'',subcategory:'',amount:''}]};draw()});
  root.querySelector('[data-split-add]')?.addEventListener('click',()=>{read();if(model.split.length<100){model.split.push({categoryId:'',subcategory:'',amount:''});draw()}});
  root.querySelectorAll('[data-split-remove]').forEach(b=>b.onclick=()=>{read();if(model.split.length>2){model.split.splice(Number(b.dataset.splitRemove),1);draw()}});
  if(model.split){for(let i=0;i<model.split.length;i++){const cat=f['splitCategory'+i],amt=f['splitAmount'+i];if(cat&&!splitSource)cat.onchange=()=>{read();model.split[i].subcategory='';draw()};if(amt)amt.addEventListener('input',refreshSplit)}f.amount.addEventListener('input',refreshSplit);refreshSplit()}
  root.querySelector('[data-duplicate]')?.addEventListener('click',()=>ctx.openEntry({duplicateFrom:original.id,revealPrivate:true}));

  root.querySelector('[data-entry-back]').onclick=()=>ctx.closeEntry();
  root.querySelectorAll('[data-kind]').forEach(b=>b.onclick=()=>{read();model.type=b.dataset.kind;model.split=null;model.categoryId='';model.subcategory='';model.refundOf='';if(model.type==='transfer')model.currency=acct?.currency||'USD';if(model.type!=='transfer'){model.toAccountId='';model.toAmount=''}draw();});
  root.querySelector('[name=accountId]').onchange=e=>{const old=acct?.currency;const next=s.accounts.find(a=>a.id===f.accountId.value)?.currency;if(next!==old&&(f.accountAmount?.value||f.fx?.value||(['transfer','adjustment'].includes(model.type)&&f.amount.value))&&!window.confirm('Changing account currency clears amounts or rates that no longer apply. Continue?')){f.accountId.value=model.accountId;return}read();if(s.accounts.find(a=>a.id===model.accountId)?.currency!==old){if(['transfer','adjustment'].includes(model.type)){model.amount='';model.currency=s.accounts.find(a=>a.id===model.accountId)?.currency||'USD';}model.accountAmount='';model.fx='';}if(model.toAccountId===model.accountId)model.toAccountId='';draw();};
  if(f.toAccountId)f.toAccountId.onchange=()=>{if(f.toAmount?.value&&!window.confirm('Changing destination clears the entered received amount. Continue?')){f.toAccountId.value=model.toAccountId;return}read();model.toAmount='';model.savingsContribution=!['savings','reserve'].includes(s.accounts.find(a=>a.id===model.accountId)?.kind)&&['savings','reserve'].includes(s.accounts.find(a=>a.id===model.toAccountId)?.kind);draw();};
  if(f.currency)f.currency.onchange=()=>{if(f.amount.value&&!window.confirm('Changing transaction currency clears the entered amount and rate. Continue?')){f.currency.value=model.currency;return}read();model.amount='';if(model.split)model.split.forEach(a=>a.amount='');model.accountAmount='';model.fx='';draw();};
  if(f.categoryId)f.categoryId.onchange=()=>{read();model.subcategory='';draw();};
  if(f.reimbursable)f.reimbursable.onchange=()=>{read();draw();};
  function applyPrevious(p){
   if(f.payee){f.payee.value=p;f.payee.dispatchEvent?.(new Event('change',{bubbles:true}));}read();model.payee=p;
   const records=s.transactions.filter(t=>t.type===model.type&&core.payeeKey(t.payee)===core.payeeKey(p)).sort((a,b)=>b.date.localeCompare(a.date));
   if(!model.split&&!reimbursement&&records.length){
     if(!model.categoryId&&cats.some(a=>a.id===records[0].categoryId))model.categoryId=records[0].categoryId;
     const previous=records.flatMap(core.transactionAllocations).find(a=>a.categoryId===model.categoryId&&a.subcategory);
     if(!model.subcategory&&previous?.subcategory&&cats.find(a=>a.id===model.categoryId)?.subcategories.includes(previous.subcategory))model.subcategory=previous.subcategory;
   }
   draw();
  }
  function choosePayee(){
   read();
   const d=document.createElement('dialog');d.className='pf-payee-dialog';d.setAttribute('aria-labelledby','pf-payee-title');
   d.innerHTML='<header><h2 id="pf-payee-title">Choose '+(model.type==='income'||reimbursement?'payer':'payee')+'</h2><button type="button" data-payee-close aria-label="Close">×</button></header><label class="pf-field"><span>Search or enter a new name</span><input type="search" maxlength="100" autocomplete="off" data-payee-search placeholder="Search payees"></label><div class="pf-payee-results"></div><footer><button type="button" class="pf-primary" data-payee-new>Add &amp; select new payee</button></footer>';
   root.append(d);const input=d.querySelector('[data-payee-search]'),results=d.querySelector('.pf-payee-results'),newButton=d.querySelector('[data-payee-new]');
   const sorted=core.uniquePayees([...recent,...payees,...(model.payee?[model.payee]:[])]);
   const refresh=()=>{const term=core.payeeKey(input.value);const shown=sorted.filter(p=>!term||core.payeeKey(p).includes(term));results.innerHTML=shown.map(p=>'<button class="pf-payee-row" type="button" data-payee-value="'+esc(p)+'">'+esc(p)+(model.payee&&core.payeeKey(p)===core.payeeKey(model.payee)?'<span>✓</span>':'')+'</button>').join('')||'<p class="pf-entry-note">No matching payees. Enter the name and add it.</p>';newButton.disabled=!input.value.trim()||sorted.some(p=>core.payeeKey(p)===term);};
   const select=p=>{d.close();d.remove();applyPrevious(p)};
   input.addEventListener('input',refresh);d.querySelector('[data-payee-close]').onclick=()=>{d.close();d.remove()};
   d.addEventListener('cancel',()=>d.remove());results.addEventListener('click',e=>{const b=e.target.closest('[data-payee-value]');if(b)select(b.dataset.payeeValue)});
   newButton.onclick=()=>{const name=input.value.trim();if(name)select(name)};
   refresh();d.showModal();
  }
  root.querySelector('[data-payee-picker]')?.addEventListener('click',choosePayee);
  root.querySelectorAll('[data-recent]').forEach(b=>b.onclick=()=>applyPrevious(b.dataset.recent));
  root.querySelector('[data-create-account]')?.addEventListener('click',()=>ctx.navigate('accounts'));
  root.querySelector('[data-refund]')?.addEventListener('click',()=>ctx.openEntry({type:'refund',refundOf:original.id}));
  root.querySelector('[data-reimbursement]')?.addEventListener('click',()=>ctx.openEntry({type:'refund',refundOf:original.id,reimbursement:true}));
  root.querySelectorAll('[data-reimbursement-receipt]').forEach(b=>b.onclick=()=>ctx.openEntry({transactionId:b.dataset.reimbursementReceipt}));
  root.querySelector('[data-link-existing]')?.addEventListener('click',()=>{try{
   const selected=candidates.find(t=>t.id===f.existingExpense?.value);if(!selected)throw Error('Choose the existing expense first.');
   if(!window.confirm('Link this expense to '+occ.name+'? The original debit stays unchanged; no extra transaction is created.'))return;
   const next=copy(s);core.linkExistingExpense(next,occ.id,selected.id);ctx.onChange(next);ctx.closeEntry();ctx.announce?.('Existing expense linked to bill.');
  }catch(e){error(err,e.message);}});
  root.querySelector('[data-unlink-bill]')?.addEventListener('click',()=>{if(!window.confirm('Unlink this bill and keep its actual expense? The scheduled bill becomes unpaid again.'))return;try{const next=copy(s);core.unlinkBillExpense(next,original.id);ctx.onChange(next);ctx.closeEntry();ctx.announce?.('Bill unlinked; expense kept.');}catch(e){error(err,e.message);}});
  root.querySelector('[data-delete]')?.addEventListener('click',()=>{if(!window.confirm(original.occurrenceId?'Delete this payment? Its bill will become unpaid again.':'Delete this transaction? Balances and reports will be recalculated.'))return;try{const next=copy(s);core.deleteTransaction(next,original.id);ctx.onChange(next);ctx.closeEntry();}catch(e){error(err,e.message);}});
  f.onsubmit=ev=>{ev.preventDefault();read();if(!f.reportValidity())return;try{
    if(!acct)throw Error('Choose an account.');
    if(!dateSafe(model.date)||model.date>asof)throw Error('Use today or an earlier date for actual transactions. Schedule future bills separately.');
    const amount=core.parseMoney(model.amount,c);
    if(!(amount>0))throw Error('Enter an amount greater than zero.');
    const entry={type:model.type,date:model.date,amount,currency:c,accountId:model.accountId,payee:['transfer','adjustment'].includes(model.type)?'':model.payee.trim(),note:model.note.trim()};
    if(!['transfer','adjustment'].includes(model.type)&&!entry.payee)throw Error('Enter the payee or source.');
    if(needFX){const fx=String(model.fx).trim();if(!/^\d+(?:\.\d{1,8})?$/.test(fx)||Number(fx)<=0)throw Error('Enter a positive exchange rate, to eight decimal places.');entry.fx=fx;}else entry.fx=1;
    if(c!==native){entry.accountAmount=core.parseMoney(model.accountAmount,native);if(entry.accountAmount<=0)throw Error('Enter the actual amount posted to the account.');}else entry.accountAmount=amount;
    if(['expense','refund'].includes(model.type)){
      if(model.split){
       let rows=model.split.filter(a=>!splitSource||a.amount.trim()&&core.parseMoney(a.amount,c)>0).map(a=>({categoryId:a.categoryId,subcategory:a.subcategory||'',amount:core.parseMoney(a.amount,c)}));
       if(rows.length<(splitSource?1:2)||rows.some(a=>!a.categoryId||a.amount<=0))throw Error(splitSource?'Allocate the receipt to at least one original category.':'Choose at least two categories and positive allocation amounts.');
       if(rows.reduce((n,a)=>n+a.amount,0)!==amount)throw Error('Split amounts must equal the transaction amount.');
       entry.allocations=rows;entry.categoryId=rows[0].categoryId;entry.subcategory=rows[0].subcategory;
      }else{if(!cats.some(a=>a.id===model.categoryId))throw Error('Choose a category.');entry.categoryId=model.categoryId;entry.subcategory=model.subcategory||'';if(original?.allocations)entry.allocations=null;}
    }
    if(model.type==='transfer'){if(!dest||dest.id===acct.id)throw Error('Choose a different destination account.');entry.toAccountId=dest.id;entry.toAmount=cx?core.parseMoney(model.toAmount,dest.currency):amount;if(!(entry.toAmount>0))throw Error('Received amount must be positive.');entry.savingsContribution=!!(model.savingsContribution&&!['savings','reserve'].includes(acct.kind)&&['savings','reserve'].includes(dest.kind));}
    if(model.type==='adjustment')entry.direction=model.direction;
    if(model.type==='expense'){
      const expected=model.reimbursable?core.parseMoney(model.reimbursementExpected,'USD'):0;
      if(model.reimbursable&&expected<=0)throw Error('Enter the expected reimbursement amount.');
      entry.reimbursementExpectedUSD=expected;
    }
    if(reimbursement){entry.reimbursement=true;if(!splitSource){entry.categoryId=src.categoryId;entry.subcategory=src.subcategory||'';}}
    if(model.refundOf){entry.refundOf=model.refundOf;const ref=s.transactions.find(t=>t.id===model.refundOf);if(ref&&!ref.allocations?.length&&entry.categoryId!==ref.categoryId)throw Error('Refund category must match the original expense.');}
    if(occurrenceId)entry.occurrenceId=occurrenceId;
    const next=copy(s);let savedMessage='';
    if(original)core.updateTransaction(next,original.id,entry);
    else if(occ){
      if(f.existingExpense?.value)throw Error('Select Use existing expense to link without creating another debit.');
      if(candidates.some(t=>t.likelyMatch)&&!window.confirm('A likely matching expense is already recorded. Create a separate new debit anyway? Choose Cancel, then Use existing expense if this is the same charge.'))return;
      core.payOccurrence(next,occ.id,entry);
    }else{
      const tx=core.addTransaction(next,entry);
      const matches=core.matchingBillOccurrences(next,tx,asof);
      if(matches.length===1&&window.confirm('This expense matches '+matches[0].name+' due '+matches[0].dueDate+'. Link it to this bill? (No extra debit.)')){core.linkExistingExpense(next,matches[0].id,tx.id);savedMessage='Expense saved and linked to bill.';}
      else if(matches.length) savedMessage='Expense recorded. Matching bill remains unverified; link it from Bills.';
    }
    
    ctx.onChange(next);if(ev.submitter?.dataset?.saveAnother!==undefined&&!original&&!occ&&!src){ctx.openEntry({type:model.type,...(model.type==='expense'&&entry.categoryId?{categoryId:entry.categoryId}:{})})}else ctx.closeEntry();ctx.announce?.(savedMessage||(occ&&!original?'Payment recorded.':original?'Transaction updated.':reimbursement?'Reimbursement recorded.':'Transaction saved.'));
  }catch(e){error(err,e?.message||'Could not save this transaction.');}};
 }
 draw();
}
export function renderAccounts(root,ctx,accountId){
 const s=ctx.state, asof=today(ctx), bals=core.accountBalances(s,asof);
 const balances=Array.isArray(bals)?Object.fromEntries(bals.map(a=>[a.id,a.balance])):bals;
 let selected=accountId?s.accounts.find(a=>a.id===accountId):null;
 const balance=a=>typeof balances?.[a.id]==='number'?balances[a.id]:balances?.[a.id]?.balance??a.opening??0;
 function back(){ctx.navigate('home');}
 function list(){
  root.innerHTML='<section class="pf-entry pf-account-list">'+heading('All accounts','Opening balances and actual money movements.','Home')+'<div class="pf-account-grid">'+s.accounts.filter(a=>!a.archived&&a.active!==false).map(a=>{const [bg,fg]=colors(a);return '<button type="button" class="pf-account-orb" style="--orb-bg:'+bg+';--orb-fg:'+fg+'" data-account="'+esc(a.id)+'">'+picture(a.icon)+'<span>'+esc(a.name)+'</span><strong>'+esc(money(balance(a),a.currency,ctx.privacy))+'</strong><small>'+esc(a.currency)+'</small></button>';}).join('')+'</div>'
  +'<button type="button" class="pf-primary" data-new-account>+ Add account</button>'
  +(s.accounts.some(a=>a.archived||a.active===false)?'<div class="pf-form-card"><h2>Archived accounts</h2>'+s.accounts.filter(a=>a.archived||a.active===false).map(a=>'<button type="button" class="pf-account-row" data-account="'+esc(a.id)+'"><span>'+esc(a.name)+' · '+esc(a.currency)+'</span><strong>'+esc(money(balance(a),a.currency,ctx.privacy))+'</strong></button>').join('')+'</div>':'')
  +'<p class="pf-entry-note">Transfers between your accounts are not income or expenses. Opening balances are separate from your salary.</p></section>';
  root.querySelector('[data-entry-back]').onclick=back;
  root.querySelector('[data-new-account]').onclick=()=>edit(null);
  root.querySelectorAll('[data-account]').forEach(b=>b.onclick=()=>detail(s.accounts.find(a=>a.id===b.dataset.account)));
 }
 function detail(a){
  if(!a)return list();selected=a;
  const [bg,fg]=colors(a);const txs=s.transactions.filter(t=>t.accountId===a.id||t.toAccountId===a.id).sort((x,y)=>y.date.localeCompare(x.date));
  root.innerHTML='<section class="pf-entry">'+heading(a.name,a.currency+' account'+((a.archived||a.active===false)?' · Archived':''),'Accounts')+'<div class="pf-account-detail" style="--orb-bg:'+bg+';--orb-fg:'+fg+'">'+picture(a.icon)+'<span>Current balance</span><strong>'+esc(money(balance(a),a.currency,ctx.privacy))+'</strong><small>Opening balance '+esc(money(a.opening??0,a.currency,ctx.privacy))+'</small></div><div class="pf-account-detail-actions"><button class="pf-secondary" type="button" data-edit-account>'+(ctx.privacy?'Reveal and edit account':'Edit account')+'</button>'+(!(a.archived||a.active===false)?'<button class="pf-secondary" type="button" data-account-expense>+ Expense</button><button class="pf-secondary" type="button" data-account-transfer>Transfer</button><button class="pf-secondary" type="button" data-account-adjustment>Adjust balance</button>':'')+'</div>'
  +'<div class="pf-form-card"><h2>Account activity</h2>'+(txs.length?txs.map(t=>{const incoming=t.toAccountId===a.id||['income','refund'].includes(t.type)||(t.type==='adjustment'&&t.direction==='increase');const n=t.toAccountId===a.id?t.toAmount:t.accountAmount??t.amount;return '<button class="pf-account-row" type="button" data-tx="'+esc(t.id)+'"><span><strong>'+esc(txLabel(t))+'</strong><small>'+esc(t.date)+' · '+esc((t.reimbursement?'Reimbursement':kinds[t.type])+(t.allocations?.length?' · Split':''))+'</small></span><strong class="'+(incoming?'pf-positive':'')+'">'+(ctx.privacy?'••••':(incoming?'+':'−')+esc(core.formatMoney(n,a.currency)))+'</strong></button>';}).join(''):'<p class="pf-entry-note">No recorded activity yet.</p>')+'</div></section>';
  root.querySelector('[data-entry-back]').onclick=list;
  root.querySelector('[data-edit-account]').onclick=()=>edit(a);
  root.querySelector('[data-account-expense]')?.addEventListener('click',()=>ctx.openEntry({type:'expense',accountId:a.id}));
  root.querySelector('[data-account-transfer]')?.addEventListener('click',()=>ctx.openEntry({type:'transfer',accountId:a.id}));
  root.querySelector('[data-account-adjustment]')?.addEventListener('click',()=>ctx.openEntry({type:'adjustment',accountId:a.id}));
  root.querySelectorAll('[data-tx]').forEach(b=>b.onclick=()=>ctx.openEntry({transactionId:b.dataset.tx}));
 }
 function edit(a){
  const hasHistory=a&&s.transactions.some(t=>t.accountId===a.id||t.toAccountId===a.id),hasBills=a&&s.bills.some(b=>b.accountId===a.id&&b.active!==false),hasReferences=a&&(s.bills.some(b=>b.accountId===a.id)||Object.values(s.occurrenceSnapshots||{}).some(o=>o.accountId===a.id));
  const lock=!!(hasHistory||hasReferences);
  let c=a?.currency||'USD',col=colors(a||{colorIndex:s.accounts.length})[1];
  root.innerHTML='<section class="pf-entry">'+heading(a?'Edit account':'New account','Accounts can hold USD or LBP.','Back')+'<form class="pf-entry-form" novalidate><div class="pf-form-card">'+label('Account name','<input name="name" required maxlength="60" placeholder="e.g. Main bank" value="'+esc(a?.name||'')+'">')
  +label('Currency','<select name="currency" '+(lock?'disabled':'')+'>'+options(['USD','LBP'],c,'')+'</select>',lock?'Currency cannot be changed once this account has records or scheduled bills.':'')
  +label('Opening balance','<input name="opening" inputmode="decimal" type="text" required value="'+esc(moneyInput(a?.opening??0,c))+'">','Use the account balance immediately before the transactions you plan to record. Negative balances are allowed for debt; opening balance is not income.')
  +label('Account type','<select name="kind">'+options([{id:'checking',name:'Bank / checking'},{id:'cash',name:'Cash or wallet'},{id:'card',name:'Credit / debit card'},{id:'savings',name:'Savings'},{id:'reserve',name:'Reserve'},{id:'other',name:'Other'}],a?.kind||'checking','')+'</select>')
  +'<label class="pf-check-field"><input type="checkbox" name="includeInSpendable" '+(a?.includeInSpendable!==false&&!['savings','reserve'].includes(a?.kind)?'checked':'')+'> Include in spendable money (savings and reserve are always excluded)</label>'
  +'<div data-account-fx '+(c==='LBP'?'':'hidden')+'>'+label('Balance valuation rate (LBP per $1 USD)','<input name="accountFx" inputmode="decimal" type="text" value="'+esc(a?.fx??'')+'" placeholder="Optional">','Used only to estimate current spendable LBP balances. Transaction rates remain independent.')+'</div>'
  +label('Icon','<select name="icon">'+options(Object.entries(iconText).map(([id,name])=>({id,name})),a?.icon||'bank','')+'</select>')
  +'<fieldset class="pf-color-select"><legend>Color</legend>'+palette.map(([bg,fg,n])=>'<label style="--orb-bg:'+bg+';--orb-fg:'+fg+'" title="'+n+'"><input type="radio" name="color" value="'+fg+'" '+(fg===col?'checked':'')+'><span aria-label="'+n+'"></span></label>').join('')+'</fieldset></div>'
  +'<div class="pf-entry-error" hidden role="alert"></div><button type="submit" class="pf-primary">'+(a?'Save account':'Create account')+'</button>'
  +(a?'<div class="pf-entry-actions">'+((a.archived||a.active===false)?'<button class="pf-secondary" type="button" data-restore-account>Restore account</button>':'<button class="pf-secondary" type="button" data-archive-account>Archive account</button>')+(!lock?'<button type="button" class="pf-danger" data-delete-account>Delete empty account</button>':'')+'</div>':'')+'</form></section>';
  root.querySelector('[data-entry-back]').onclick=()=>{if(ctx.confirmDiscard?.()===false)return;a?detail(a):list()};
  const f=root.querySelector('form'),err=root.querySelector('.pf-entry-error');
  f.currency.onchange=()=>{if(f.opening.value!==moneyInput(a?.opening??0,c)&&!window.confirm('Changing currency resets the unsaved opening balance. Continue?')){f.currency.value=c;return}c=f.currency.value;f.opening.value='0';root.querySelector('[data-account-fx]').hidden=c!=='LBP';};
  f.kind.onchange=()=>{f.includeInSpendable.checked=!['savings','reserve'].includes(f.kind.value);};
  f.onsubmit=e=>{e.preventDefault();if(!f.reportValidity())return;try{
   const name=f.elements.namedItem('name').value.trim();if(!name)throw Error('Enter an account name.');if(s.accounts.some(x=>x.id!==a?.id&&x.name.toLowerCase()===name.toLowerCase()))throw Error('An account already has that name.');
   const raw=f.opening.value.trim(),negative=raw.startsWith('-');const opening=core.parseMoney(negative?raw.slice(1):raw,c)*(negative?-1:1);if(!Number.isSafeInteger(opening))throw Error('Enter a valid opening balance.');
   if(a&&opening!==a.opening&&hasHistory&&!window.confirm('Changing the opening balance changes the historical and current balance. Continue?'))return;
   const updated={...a,id:a?.id||id(),name,currency:c,opening,icon:f.icon.value,color:f.color.value,kind:f.kind.value,includeInSpendable:f.includeInSpendable.checked&&!['savings','reserve'].includes(f.kind.value),archived:!!a?.archived};if(c==='LBP'&&f.accountFx.value.trim())updated.fx=f.accountFx.value.trim();else delete updated.fx;
   const next=copy(s);if(a)next.accounts[next.accounts.findIndex(x=>x.id===a.id)]=updated;else next.accounts.push(updated);ctx.onChange(next);
  }catch(e){error(err,e?.message||'Could not save account.');}};
  const retire=(archive)=>{try{if(archive&&hasBills)throw Error('Move or deactivate recurring bills assigned to this account before archiving it.');if(archive&&!window.confirm('Archive this account? Historical transactions remain available.'))return;const next=copy(s),x=next.accounts.find(x=>x.id===a.id);x.archived=archive;if('active' in x)x.active=!archive;ctx.onChange(next);}catch(e){error(err,e.message);}};
  root.querySelector('[data-archive-account]')?.addEventListener('click',()=>retire(true));
  root.querySelector('[data-restore-account]')?.addEventListener('click',()=>retire(false));
  root.querySelector('[data-delete-account]')?.addEventListener('click',()=>{if(lock)return;if(!confirm('Permanently delete this empty account?'))return;try{const next=copy(s);next.accounts=next.accounts.filter(x=>x.id!==a.id);ctx.onChange(next);}catch(e){error(err,e.message);}});
 }
 if(selected)detail(selected);else list();
}
