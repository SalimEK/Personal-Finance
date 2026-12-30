import * as Core from './core.js';
const err=m=>{throw Error(m)}, active=x=>!x.archived&&x.active!==false;
const incomeCategories=s=>Core.incomeCategories?.(s)??s.incomeCategories??[];
const key=(...v)=>JSON.stringify(v), val=(r,c)=>c===undefined||c===''||c===null?'':String(r[Number(c)]??'').trim();
const fields=['date','type','amount','inflow','outflow','account','currency','category','subcategory','payee','note','rate','destination','received'];
export function externalTable(raw,parse){
 const [headers,...rows]=parse(raw);if(!headers||!rows.length)err('CSV needs a header and at least one transaction.');
 if(headers.some(x=>!x.trim())||new Set(headers.map(x=>x.trim().toLowerCase())).size!==headers.length)err('CSV column headings must be nonempty and distinct.');
 if(rows.length>5000)err('Import at most 5,000 transactions at a time.');
 return {headers,rows};
}
function typeOf(r,c){
 const label=val(r,c.type).toLowerCase().replace(/[_-]/g,' ');
 if(/reimburs|insurance payback/.test(label)||/reimbursement|insurance[ -]+pay[ -]*back/i.test([val(r,c.category),val(r,c.subcategory),val(r,c.payee)].join(' ')))err('Possible linked reimbursement cannot be inferred. Exclude this row from a copy of the source CSV, then record it manually against the original expense.');
 const aliases={expense:'expense',spending:'expense',payment:'expense',debit:'expense',withdrawal:'expense',outflow:'expense',income:'income',credit:'income',deposit:'income',inflow:'income',transfer:'transfer',refund:'refund'};
 if(label&&!aliases[label])err('Unsupported transaction type: '+label);
 if(label)return aliases[label];
 if(val(r,c.destination))return 'transfer';
 if(c.amount!==''&&c.amount!==undefined&&c.amount!==null)return val(r,c.amount).startsWith('-')?'expense':'income';
 const incoming=val(r,c.inflow),outgoing=val(r,c.outflow);
 const nonzero=v=>!!v&&!/^[+-]?0+(?:\.0+)?$/.test(v);
 if(nonzero(incoming)===nonzero(outgoing))err('Exactly one incoming or outgoing amount is required.');
 return nonzero(incoming)?'income':'expense';
}
function dateOf(v,fmt){
 let a;if(fmt==='YMD'){a=v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);if(!a)err('Expected YYYY-MM-DD date.');return a[1]+'-'+a[2].padStart(2,'0')+'-'+a[3].padStart(2,'0')}
 a=v.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);if(!a)err('Expected '+(fmt==='DMY'?'day/month/year':'month/day/year')+' date.');
 return a[3]+'-'+a[fmt==='DMY'?2:1].padStart(2,'0')+'-'+a[fmt==='DMY'?1:2].padStart(2,'0');
}
function cur(v){const s=v.trim().toUpperCase();if(['USD','US$','$'].includes(s))return 'USD';if(['LBP','LL','L.L.','LEBANESE POUND'].includes(s))return 'LBP';if(['EUR','EURO','€'].includes(s))return 'EUR';if(Core.isCurrencyCode(s))return s;err('Unsupported currency: '+v)}
const sourceAccount=(r,c)=>val(r,c.account)||'(account not in file)';
const categoryKey=(r,c,t)=>key(t==='refund'?'expense':t,val(r,c.category),val(r,c.subcategory));
export function externalSources(table,c){
 if(c.date===''||c.date===undefined)err('Select the date column.');
 if(c.amount!==''&&c.amount!==undefined){if(c.inflow!==''&&c.inflow!==undefined||c.outflow!==''&&c.outflow!==undefined)err('Use either amount or incoming/outgoing columns, not both.')}
 else if((c.inflow===''||c.inflow===undefined)&&(c.outflow===''||c.outflow===undefined))err('Select an amount column.');
 const used=fields.filter(f=>c[f]!==''&&c[f]!==undefined).map(f=>Number(c[f]));
 if(new Set(used).size!==used.length||used.some(i=>!Number.isInteger(i)||i<0||i>=table.headers.length))err('Choose distinct, valid source columns.');
 const accounts=new Set(),cats=new Map();
 for(const [i,r] of table.rows.entries()){
  try{if(r.length!==table.headers.length)err('Wrong number of columns.');const t=typeOf(r,c);accounts.add(sourceAccount(r,c));
   if(t==='transfer'){const d=val(r,c.destination);if(!d)err('Transfer needs an explicit destination account; paired debit/credit exports cannot be inferred. Exclude ambiguous rows from a copy of the CSV and record them manually.');accounts.add(d)}
   if(t==='expense'||t==='refund'||t==='income'){const k=categoryKey(r,c,t);cats.set(k,{type:t==='refund'?'expense':t,label:[val(r,c.category),val(r,c.subcategory)].filter(Boolean).join(' / ')||'(no category in file)'})}
  }catch(e){err('Data row '+(i+1)+': '+e.message)}
 }
 return {accounts:[...accounts],categories:[...cats]};
}
function hash(s){let h=14695981039346656037n;for(const ch of s){h=BigInt.asUintN(64,(h^BigInt(ch.codePointAt(0)))*1099511628211n)}return h.toString(16).padStart(16,'0')}
const amountSet=c=>c.amount!==undefined&&c.amount!=='';
function readAmount(r,c,t,currency){
 const nonzero=v=>!!v&&!/^[+-]?0+(?:\.0+)?$/.test(v);
 const isOut=t==='expense'||t==='transfer';
 let raw;
 if(amountSet(c)){
  raw=val(r,c.amount);if(!isOut&&raw.startsWith('-'))err('Income/refund cannot be negative.'); // Explicit expense/transfer labels may accompany unsigned amounts.
 }else{
  const incoming=val(r,c.inflow),outgoing=val(r,c.outflow);if(nonzero(incoming)===nonzero(outgoing))err('Exactly one incoming or outgoing amount is required.');
  if(isOut!==nonzero(outgoing))err('Transaction type disagrees with incoming/outgoing amounts.');
  raw=isOut?outgoing:incoming;if(!isOut&&raw.startsWith('-'))err('Incoming amount cannot be negative.');
 }
 return Core.parseMoney(raw.replace(/^[+-]/,''),currency);
}
function rate(r,c,settings){const v=val(r,c.rate)||settings.fallbackRate||'';if(v.trim().startsWith('{')){try{return JSON.parse(v)}catch{err('Invalid exchange rate mapping. Use explicit currency-rate pairs.')}}if(v&&!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,8})?$/.test(v))err('Invalid exchange rate format.');return v.replace(/,/g,'')}
export function previewExternal(table,c,mapping,state,options={}){
 externalSources(table,c);
 const draft=structuredClone(state),counts=new Map(),existing=new Map(state.transactions.map(t=>[t.id,t])),added=[],duplicates=[],possible=[];
 const lookupAccount=name=>{const a=state.accounts.find(x=>x.id===mapping.accounts.get(name)&&active(x));if(!a)err('Map source account '+name+' to an active account.');return a};
 for(const [i,r] of table.rows.entries()){
  try{
   const t=typeOf(r,c),a=lookupAccount(sourceAccount(r,c)),currency=val(r,c.currency)?cur(val(r,c.currency)):a.currency,fx=rate(r,c,options);
   if(fx&&!Core.isFxMap(fx)&&(!/^\d+(?:\.\d{1,8})?$/.test(fx)||!Number.isFinite(Number(fx))||Number(fx)<=0))err('Invalid exchange rate; enter foreign units per USD.');
   const date=dateOf(val(r,c.date),options.dateFormat||'YMD'),amount=readAmount(r,c,t,currency);
   const entry={type:t,date,accountId:a.id,amount,currency,payee:val(r,c.payee),note:val(r,c.note)};
   if(fx)entry.fx=fx;
   if(t==='expense'||t==='refund'){
    const mapped=mapping.categories.get(categoryKey(r,c,t)),cat=state.categories.find(x=>x.id===mapped?.id&&active(x));
    if(!cat||(mapped.subcategory&&!(cat.subcategories||[]).includes(mapped.subcategory)))err('Map expense category to an existing active category/subcategory.');
    entry.categoryId=cat.id;if(mapped.subcategory)entry.subcategory=mapped.subcategory;
   }
   if(t==='income'&&incomeCategories(state).length){
    const mapped=mapping.categories.get(categoryKey(r,c,t));if(!mapped)err('Map income category or explicitly choose unclassified.');
    if(mapped.id){const cat=incomeCategories(state).find(x=>x.id===mapped.id&&active(x));if(!cat||(mapped.subcategory&&!(cat.subcategories||[]).includes(mapped.subcategory)))err('Map income category to an existing active income category/subcategory.');entry.incomeCategoryId=cat.id;if(mapped.subcategory)entry.incomeSubcategory=mapped.subcategory;}
   }
   if(t==='transfer'){
    const dest=lookupAccount(val(r,c.destination));entry.toAccountId=dest.id;
    if(currency!==a.currency)err('Transfer amount must be in the source account currency.');
    if(val(r,c.received))entry.toAmount=Core.parseMoney(val(r,c.received),dest.currency);
    else if(a.currency!==dest.currency)err('Cross-currency transfer requires an actual received amount.');
    if(a.currency!==dest.currency&&!fx)err('Cross-currency transfer requires the exchange rate actually used.');
   }else if(val(r,c.destination)||val(r,c.received))err('Destination/received amount on a non-transfer row is ambiguous.');
   const required=Core.foreignCurrencies(currency,a.currency,state.accounts.find(x=>x.id===entry.toAccountId)?.currency);
   if(required.length){if(!fx)err('Enter the historical exchange rate for '+required.join(' and ')+' per USD.');entry.fx=Core.normalizeFx(fx,required);}
   const signature=key(t,date,...fields.filter(f=>f!=='date'&&f!=='type').map(f=>val(r,c[f])));
   const n=(counts.get(signature)||0)+1;counts.set(signature,n);entry.id='external-'+hash(signature)+'-'+n;
   const old=existing.get(entry.id);
   if(old){
    const tmp=structuredClone(state);tmp.transactions=tmp.transactions.filter(x=>x.id!==entry.id);
    const expected=Core.addTransaction(tmp,entry);
    const keys=['type','date','accountId','amount','accountAmount','currency','fx','categoryId','subcategory','incomeCategoryId','incomeSubcategory','payee','note','toAccountId','toAmount'];
    if(keys.some(k=>(old[k]??'')!==(expected[k]??'')))err('Previously imported row was edited or mapped differently. Resolve the conflict manually.');
    duplicates.push(old);continue;
   }
   const saved=Core.addTransaction(draft,entry);added.push(saved);
   if(Core.possibleDuplicateTransactions(state,saved).some(t=>!t.id.startsWith('external-'+hash(signature)+'-')))possible.push(saved);
  }catch(e){err('Data row '+(i+1)+': '+e.message)}
 }
 if(Core.validateState(draft)!==true)err('Import did not pass financial validation.');
 return {state:draft,added,duplicates,possible};
}
const el=(tag,txt)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n};
function button(txt,fn){const b=el('button',txt);b.type='button';b.onclick=fn;return b}
function selector(items){const s=el('select');for(const [v,t] of items){const o=el('option',t);o.value=v;s.append(o)}return s}
function labeled(root,label,input){const l=el('label',label);l.style.display='block';input.style.maxWidth='100%';l.append(input);root.append(l);return input}
export function mountExternalImport(host,{store,parse,notify,beforeCommit,onComplete,effectivePrivacy}){
 const file=el('input');file.type='file';file.accept='.csv,text/csv';file.hidden=true;
 const panel=el('div');host.append(button('Choose Budget / external CSV',()=>file.click()),file,panel);
 const mode=store.getMode();
 file.onchange=async()=>{
  try{
   const f=file.files[0];if(!f)return;const table=externalTable(await f.text(),parse);panel.replaceChildren();
   const selects={};const options=[['','Not supplied'],...table.headers.map((h,i)=>[String(i),h])];
   panel.append(el('p','Match your CSV columns. Amounts use normal currency units, with decimal points and optional comma thousands separators. With no type column: negative = expense, positive = income. Only single-row transfers with source and destination are supported. Income and standalone refunds do not automatically link to original expenses; review old reimbursement records separately.'));
   const labels={date:'Date',type:'Type (optional)',amount:'Signed amount (or unsigned with type)',inflow:'Incoming amount',outflow:'Outgoing amount',account:'Source account',currency:'Currency (otherwise mapped account currency)',category:'Category',subcategory:'Subcategory',payee:'Payee',note:'Note',rate:'Exchange rate (LBP/USD)',destination:'Transfer destination',received:'Transfer received amount'};
   for(const k of fields){selects[k]=labeled(panel,labels[k],selector(options));const match=table.headers.findIndex(h=>h.trim().toLowerCase()===k);if(match>=0)selects[k].value=String(match)}
   const dateFormat=labeled(panel,'Date order',selector([['YMD','YYYY-MM-DD'],['DMY','DD/MM/YYYY'],['MDY','MM/DD/YYYY']]));
   const fallback=labeled(panel,'Fallback historical foreign units per USD (one non-USD currency only; optional)',el('input'));fallback.inputMode='text';
   const maps=el('div');const control=button('Map accounts and categories',()=>{
    try{
     maps.replaceChildren();const cols=Object.fromEntries(fields.map(k=>[k,selects[k].value])),sources=externalSources(table,cols),state=store.getState(),mapping={accounts:new Map(),categories:new Map()},accountSelects=new Map(),catSelects=new Map();
     maps.append(el('p','Create any missing accounts/categories in Finance first. For existing accounts use the opening balance at the start of the imported period, NOT today’s balance; no balances will be reset.'));
     for(const name of sources.accounts){const s=labeled(maps,'Source account: '+name,selector([['','Choose account'],...state.accounts.filter(active).map(a=>[a.id,a.name+' · '+a.currency])]));accountSelects.set(name,s)}
     for(const [k,info] of sources.categories){
      const list=info.type==='income'?incomeCategories(state):state.categories;if(info.type==='income'&&(!list||!list.length)){maps.append(el('p','Income category '+info.label+': imported as unclassified income (no income categories configured).'));continue}
      const variants=list.filter(active).flatMap(c=>[[key(c.id,''),c.name],...(c.subcategories||[]).map(sub=>[key(c.id,sub),c.name+' / '+sub])]);
      const s=labeled(maps,info.type+' category: '+info.label,selector([['','Choose category'],...(info.type==='income'?[[key('',''),'Unclassified income']]:[]),...variants]));catSelects.set(k,s)
     }
     const result=el('div');
     const preview=button('Preview import',()=>{
      try{
       result.replaceChildren();mapping.accounts=new Map([...accountSelects].map(([k,s])=>[k,s.value]));mapping.categories=new Map([...catSelects].filter(([,s])=>s.value).map(([k,s])=>{const [id,subcategory]=JSON.parse(s.value);return [k,{id,subcategory}]}));
       if(store.getMode()!==mode)err('Dataset changed. Reopen import.');
       const opts={dateFormat:dateFormat.value,fallbackRate:fallback.value.trim()},snapshot=store.getState(),p=previewExternal(table,cols,mapping,snapshot,opts);
       result.append(el('p',p.added.length+' new, '+p.duplicates.length+' already imported, '+p.possible.length+' possible matches to existing transactions.'));
       if(!effectivePrivacy()){
        const rows=el('div');rows.style.maxHeight='20rem';rows.style.overflow='auto';const matches=new Set(p.possible.map(t=>t.id));for(const t of p.added){const a=snapshot.accounts.find(x=>x.id===t.accountId),cat=snapshot.categories.find(x=>x.id===t.categoryId)||incomeCategories(snapshot).find(x=>x.id===t.incomeCategoryId),dest=snapshot.accounts.find(x=>x.id===t.toAccountId);rows.append(el('p',t.date+' · '+t.type+' · '+Core.formatMoney(t.amount,t.currency)+' · '+a.name+(cat?' · '+cat.name:'')+((t.subcategory||t.incomeSubcategory)?' / '+(t.subcategory||t.incomeSubcategory):'')+(a.currency!==t.currency?' · '+(t.type==='income'||t.type==='refund'?'Account credit ':'Account debit ')+Core.formatMoney(t.accountAmount,a.currency):'')+(dest?' → '+dest.name+' '+Core.formatMoney(t.toAmount,dest.currency):'')+(t.fx?' · FX '+t.fx:'')+(t.payee?' · '+t.payee:'')+(matches.has(t.id)?' · possible duplicate':'')))}result.append(rows);
       }else result.append(el('p','Amounts hidden in Private mode. Switch to Standard and reopen import to review amounts.'));
       if(!p.added.length)return;
       if(effectivePrivacy())return;
       const confirm=el('input');confirm.type='checkbox';labeled(result,'I reviewed the rows, have a backup, and confirmed all opening balances are from before the imported period.',confirm);
       const possible=el('input');possible.type='checkbox';if(p.possible.length)labeled(result,'Include the possible duplicate transactions after review.',possible);
       result.append(button('Import '+p.added.length+' transactions',()=>{try{
        if(!confirm.checked||p.possible.length&&!possible.checked)err('Confirm the import conditions first.');
        if(!beforeCommit())return;
        if(store.getMode()!==mode)err('Dataset changed. Reopen import.');
        store.update(s=>{if(JSON.stringify(s)!==JSON.stringify(snapshot))err('Records changed after preview. Preview again.');return previewExternal(table,cols,mapping,s,opts).state});
        onComplete('External CSV imported. Opening balances were unchanged.');
       }catch(e){notify(e,true)}}));
      }catch(e){notify(e,true)}
     });
     maps.append(preview,result);
     for(const s of [...accountSelects.values(),...catSelects.values(),dateFormat,fallback])s.addEventListener('change',()=>result.replaceChildren());
    }catch(e){notify(e,true)}
   });
   panel.append(control,maps);
   for(const s of Object.values(selects))s.addEventListener('change',()=>maps.replaceChildren());
  }catch(e){notify(e,true)}finally{file.value=''}
 };
}
