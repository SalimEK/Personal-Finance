// Local financial domain. Dates are civil ISO dates; money is stored in minor units.
// USD has two decimals, LBP zero. FX means actual LBP per USD recorded at posting.
const VERSION = 1;
const DAY = 86400000;
const CURRENCIES = ['USD','LBP'];
const TYPES = ['expense','income','transfer','refund','adjustment'];
const PALETTE = [
 ['Groceries','food','#3274b3',['Supermarket','Market']],
 ['Dining out','restaurant','#7950ae',['Restaurant','Coffee']],
 ['Fuel','fuel','#b7723b',['Petrol','Diesel']],
 ['Home','home','#35835b',['Appliances','Maintenance','Rent','Utilities']],
 ['Health','health','#b34f7e',['Pharmacy','Doctor']],
 ['Personal','personal','#977b2e',['Clothes','Subscriptions']],
 ['Bills','bill','#378a95',['Internet','Subscription','Utilities']],
 ['Other','other','#8667ab',[]]
];
const fail = message => { throw new Error(message); };
const ensure = (condition,message) => condition || fail(message);
const int = (n,label='Amount',signed=false) => { ensure(Number.isSafeInteger(n) && (signed || n>=0),label+' must be a whole number of minor units.'); return n; };
const nonempty = (s,label) => { ensure(typeof s==='string' && s.trim().length>0,label+' is required.');return s.trim();};
const curr = c => { ensure(CURRENCIES.includes(c),'Unsupported currency.');return c; };
const copy = value => JSON.parse(JSON.stringify(value));
const sum = array => array.reduce((a,b)=>int(a+b,'Total',true),0);
const text = (v='') => typeof v==='string' ? v.trim() : '';
const inRange = (d,a,b) => d>=a && d<=b;
function dateObj(s){
  ensure(typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s),'Invalid date.');
  const d=new Date(s+'T00:00:00Z');
  ensure(!Number.isNaN(d.valueOf()) && d.toISOString().slice(0,10)===s,'Invalid date.');
  return d;
}
const iso = date => date.toISOString().slice(0,10);
export function today(){ const d=new Date();return [d.getFullYear(),d.getMonth()+1,d.getDate()].map((n,i)=>i===0?String(n).padStart(4,'0'):String(n).padStart(2,'0')).join('-'); }
export function shiftDate(s,n){return iso(new Date(dateObj(s).valueOf()+n*DAY));}
const days = (a,b)=>(dateObj(b).valueOf()-dateObj(a).valueOf())/DAY;
const monthDate=(year,month,day)=>{const d=new Date(0);d.setUTCFullYear(year,month+1,0);const end=d.getUTCDate();d.setUTCFullYear(year,month,Math.min(day,end));return iso(d);};
const monthOffset=(s,offset,day)=>{const d=dateObj(s);return monthDate(d.getUTCFullYear(),d.getUTCMonth()+offset,day??d.getUTCDate());};
const stateDate=(s,d)=>d??s.settings?.demoDate??today();
export const uid = ()=>globalThis.crypto?.randomUUID?.()??'id-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2);
export function parseMoney(value,currency='USD'){
  curr(currency);const raw=String(value).trim();
  ensure(/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(raw),'Enter an amount using a decimal point (e.g. 12.50) and only three-digit comma groups (e.g. 1,250).');
  const v=raw.replace(/,/g,'');
  const [whole,frac='']=v.split('.'),scale=currency==='USD'?2:0;
  ensure(frac.length<=scale,'Too many decimal places for '+currency+'.');
  const n=BigInt(whole)*10n**BigInt(scale)+BigInt(frac.padEnd(scale,'0')||'0');
  ensure(n<=BigInt(Number.MAX_SAFE_INTEGER),'Amount is too large.');return Number(n);
}
export function formatMoney(minor,currency='USD',options={}){
  curr(currency);int(minor,'Amount',true);
  const scale=currency==='USD'?100:1;
  const digits=currency==='USD'?(options.compact===false?2:minor%100?2:0):0;
  return new Intl.NumberFormat('en-US',{style:'currency',currency,currencyDisplay:currency==='USD'?'narrowSymbol':'code',minimumFractionDigits:digits,maximumFractionDigits:digits}).format(minor/scale);
}
function rateRatio(v){
  const str=String(v??'').trim();
  ensure(/^\d+(?:\.\d{1,8})?$/.test(str) && Number(str)>0 && Number.isFinite(Number(str)), 'Enter the actual LBP per USD exchange rate (up to 8 decimal places).');
  const [a,b='']=str.split('.');
  return [BigInt(a+b),10n**BigInt(b.length)];
}
const roundRatio=(n,d)=>{ensure(d>0n,'Invalid currency rate.');const sign=n<0n?-1n:1n;const value=sign*((2n*(n*sign)+d)/(2n*d));ensure(value<=BigInt(Number.MAX_SAFE_INTEGER)&&value>=BigInt(Number.MIN_SAFE_INTEGER),'Currency conversion is too large.');return Number(value);};
export function convertMoney(amount,from,to,fx){
  curr(from);curr(to);int(amount,'Amount',true);
  if(from===to)return amount;
  const [num,den]=rateRatio(fx);
  return from==='LBP'?roundRatio(BigInt(amount)*100n*den,num):roundRatio(BigInt(amount)*num,100n*den);
}
// Central current/default rate is never applied to already-posted records.
export function setDefaultExchangeRate(s,input){
  const raw=String(input??'').trim();
  if(!raw){delete s.settings.fx;return s;}
  ensure(/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,8})?$/.test(raw),'Enter a positive LBP per USD exchange rate (up to eight decimal places).');
  const normalized=raw.replace(/,/g,'');rateRatio(normalized);s.settings.fx=normalized;return s;
}
export function defaultExchangeRate(s,...accountIds){
  if(s.settings?.fx)return String(s.settings.fx);
  for(const id of accountIds){const a=s.accounts.find(x=>x.id===id&&x.currency==='LBP');if(a?.fx)return String(a.fx);}
  return '';
}
export const usdValue = (amount,currency,fx)=>convertMoney(amount,currency,'USD',fx);
export function cycleFor(date,payday=27){
  dateObj(date);ensure(Number.isInteger(payday)&&payday>=1&&payday<=31,'Payday must be between 1 and 31.');
  let start=monthOffset(date,0,payday);if(start>date)start=monthOffset(date,-1,payday);
  const next=monthOffset(start,1,payday),end=shiftDate(next,-1);
  return {start,end,next,daysRemaining:days(date,next),elapsedDays:days(start,date)+1,totalDays:days(start,next)};
}
function ids(array,label){ensure(Array.isArray(array),label+' must be a list.');const seen=new Set();for(const a of array){ensure(a&&typeof a==='object','Invalid '+label+' entry.');const id=nonempty(a.id,label+' ID');ensure(!(id in Object.prototype)&&id!=='prototype','Invalid '+label+' ID.');ensure(!seen.has(id),'Duplicate '+label+' ID.');seen.add(id);}return seen;}
export function createState(){
  return {version:VERSION,settings:{payday:27,expectedIncome:0,savingsTarget:0,carryover:0,buffer:0,privacy:'standard'},accounts:[],categories:PALETTE.map(([name,icon,color,subcategories])=>({id:name.toLowerCase().replace(/ /g,'-'),name,color,icon,subcategories,preset:true})),payees:[],budgets:{},budgetPeriods:{},bills:[],transactions:[],billStatuses:{},demo:false};
}
const findAcc=(s,id)=>s.accounts.find(x=>x.id===id)??fail('Choose a valid account.');
const findCat=(s,id)=>s.categories.find(x=>x.id===id)??fail('Choose a valid category.');
// One ledger record may allocate its transaction amount to several categories.
// Integer USD cents are apportioned by largest remainder, so reporting cannot
// create or lose a cent even for a historical LBP exchange rate.
export function transactionAllocations(t){
 if(!['expense','refund'].includes(t.type))return [];
 if(!t.allocations?.length)return [{categoryId:t.categoryId,subcategory:t.subcategory||'',amount:t.amount,usdMinor:postedUSD(t)}];
 const denominator=BigInt(t.amount),total=BigInt(postedUSD(t));
 const rows=t.allocations.map((a,i)=>{const n=total*BigInt(a.amount);return {...a,subcategory:a.subcategory||'',usdMinor:Number(n/denominator),remainder:n%denominator,i}});
 let extra=Number(total)-rows.reduce((n,a)=>n+a.usdMinor,0);
 const order=[...rows].sort((a,b)=>a.remainder===b.remainder?a.i-b.i:a.remainder>b.remainder?-1:1);
 for(let i=0;i<extra;i++)order[i].usdMinor++;
 return rows.map(({remainder,i,...a})=>a);
}
function normaliseAllocations(s,e){
 if(e.allocations===undefined||e.allocations===null){delete e.allocations;return}
 ensure(Array.isArray(e.allocations)&&e.allocations.length<=100,'Invalid split allocations.');
 if(!e.allocations.length){delete e.allocations;return}
 ensure(['expense','refund'].includes(e.type),'Only expenses and refunds can have split allocations.');
 const rows=e.allocations.map(a=>{
  ensure(a&&typeof a==='object'&&!Array.isArray(a),'Invalid split allocation.');
  const cat=findCat(s,a.categoryId),sub=text(a.subcategory),amount=int(a.amount,'Allocation amount');
  ensure(amount>0,'Allocation amounts must be greater than zero.');
  if(sub)ensure(cat.subcategories.includes(sub),'Invalid split subcategory.');
  return {categoryId:cat.id,...(sub?{subcategory:sub}:{}),amount};
 });
 ensure(sum(rows.map(a=>a.amount))===e.amount,'Split amounts must equal the transaction amount.');
 e.categoryId=rows[0].categoryId;if(rows[0].subcategory)e.subcategory=rows[0].subcategory;else delete e.subcategory;
 if(rows.length===1)delete e.allocations;else e.allocations=rows;
}
const allocationKey=a=>JSON.stringify([a.categoryId,a.subcategory||'']);
function validateSplitReturns(original,returns){
 const limits=new Map(),used=new Map();
 for(const a of transactionAllocations(original)){const k=allocationKey(a);limits.set(k,(limits.get(k)||0)+a.usdMinor)}
 for(const r of returns)for(const a of transactionAllocations(r)){
  const k=allocationKey(a);ensure(limits.has(k),'A linked return must use a category and subcategory from the original split.');
  const n=int((used.get(k)||0)+a.usdMinor,'Returned allocation');ensure(n<=limits.get(k),'A return exceeds the remaining amount in an original split allocation.');used.set(k,n);
 }
}
// A USD expense with LBP change is a single atomic record: debit the tendered
// USD, credit the actual LBP received, and classify only the cost as spending.
export function cashChangeDetails(expenseAmount,tenderedAmount,receivedAmount){
  int(expenseAmount,'Expense amount');int(tenderedAmount,'Cash tendered');int(receivedAmount,'LBP change');
  ensure(expenseAmount>0&&tenderedAmount>expenseAmount&&receivedAmount>0,'Cash tendered must exceed the expense, and change must be positive.');
  const difference=tenderedAmount-expenseAmount,den=BigInt(difference),scale=100000000n;
  const ratio=(BigInt(receivedAmount)*100n*scale*2n+den)/(2n*den);
  ensure(ratio>0n,'The implied exchange rate is too small.');
  const rate=String(ratio/scale)+(ratio%scale?'.'+String(ratio%scale).padStart(8,'0').replace(/0+$/,''):'');
  ensure(convertMoney(receivedAmount,'LBP','USD',rate)===difference,'The change and tendered cash cannot be reconciled at the supported exchange-rate precision.');
  return {tenderedAmount,receivedAmount,fx:rate};
}
function normaliseEntry(s,input,existing={}){
  const e={...existing,...input};
  ensure(TYPES.includes(e.type),'Invalid transaction type.');
  dateObj(e.date);ensure(e.date<=stateDate(s),'Future dates are for scheduled bills, not posted transactions.');
  e.id=e.id||uid();nonempty(e.id,'Transaction ID');
  const account=findAcc(s,e.accountId);e.currency=curr(e.currency??account.currency);
  int(e.amount);ensure(e.amount>0,'Amount must be greater than zero.');
  if(e.currency==='LBP'||account.currency!==e.currency)rateRatio(e.fx);
  e.usdMinor=usdValue(e.amount,e.currency,e.fx);
  // A reimbursement is a linked credit, not earned income. Keep the existing
  // refund posting primitive so every account and report uses the same ledger.
  if(e.reimbursement!==undefined)ensure(typeof e.reimbursement==='boolean','Invalid reimbursement flag.');
  if(e.reimbursement)ensure(e.type==='refund'&&e.refundOf,'Reimbursement must be linked to an expense.');
  else delete e.reimbursement;
  if(e.reimbursementExpectedUSD!==undefined){
    int(e.reimbursementExpectedUSD,'Expected reimbursement');
    ensure(e.type==='expense'&&e.reimbursementExpectedUSD<=e.usdMinor,'Expected reimbursement cannot exceed the expense (USD equivalent).');
    if(e.reimbursementExpectedUSD===0)delete e.reimbursementExpectedUSD;
  }
  if(e.tipAmount!==undefined&&e.tipAmount!==null){
    int(e.tipAmount,'Included tip');ensure(e.type==='expense'&&e.tipAmount<=e.amount,'The included tip cannot exceed the expense.');
    if(!e.tipAmount)delete e.tipAmount;
  }else delete e.tipAmount;
  // Optional actual debit preserves bank/cash amount in the account currency.
  const converted=convertMoney(e.amount,e.currency,account.currency,e.fx);
  let accountAmount=e.accountAmount??converted;
  if(e.cashChange!==undefined&&e.cashChange!==null){
    ensure(e.type==='expense'&&e.currency==='USD'&&account.currency==='USD','Change received is available for USD expenses from a USD account.');
    ensure(typeof e.cashChange==='object'&&!Array.isArray(e.cashChange),'Invalid cash change details.');
    const target=findAcc(s,e.cashChange.accountId);ensure(target.currency==='LBP'&&target.id!==account.id,'Choose an LBP receiving account.');
    const oldTarget=existing.cashChange?.accountId;
    ensure((!target.archived&&target.active!==false)||target.id===oldTarget,'Choose an active account for change received.');
    const detail=cashChangeDetails(e.amount,e.cashChange.tenderedAmount,e.cashChange.receivedAmount);
    if(e.accountAmount!==undefined)ensure(e.accountAmount===detail.tenderedAmount,'Cash debit must equal the tendered amount.');
    e.cashChange={accountId:target.id,...detail};accountAmount=detail.tenderedAmount;
  }else {delete e.cashChange;if(account.currency===e.currency)ensure(accountAmount===e.amount,'Same-currency account amount must equal transaction amount.');}
  int(accountAmount,'Account amount');ensure(accountAmount>0,'Account amount must be greater than zero.');
  e.accountAmount=accountAmount;
  normaliseAllocations(s,e);
  if(e.type==='transfer'){
    const target=findAcc(s,e.toAccountId);ensure(target.id!==account.id,'Choose a different destination account.');
    const expected=convertMoney(accountAmount,account.currency,target.currency,e.fx);
    e.toAmount=e.toAmount??expected;int(e.toAmount,'Destination amount');ensure(e.toAmount>0,'Destination amount must be greater than zero.');
    if(account.currency===target.currency)ensure(e.toAmount===accountAmount,'Same-currency transfers must balance.');
    e.savingsContribution=Boolean(e.savingsContribution);delete e.categoryId;delete e.subcategory;delete e.refundOf;
  }else{
    delete e.toAccountId;delete e.toAmount;delete e.savingsContribution;
    if(e.type==='expense'||e.type==='refund'){
      const cat=findCat(s,e.categoryId);if(e.subcategory)ensure(cat.subcategories.includes(e.subcategory),'Invalid subcategory.'); else delete e.subcategory;
      if(e.type==='refund' && e.refundOf){
        const original=s.transactions.find(t=>t.id===e.refundOf);ensure(original?.type==='expense','Refund must refer to an expense.');
        ensure(e.date>=original.date,'Refund cannot predate the expense.');
        const previous=s.transactions.filter(t=>t.id!==e.id&&t.type==='refund'&&t.refundOf===original.id);
        const refunded=sum(previous.map(postedUSD));
        ensure(refunded+e.usdMinor<=postedUSD(original),'Refund exceeds the original expense.');
        if(original.allocations?.length)validateSplitReturns(original,[...previous,e]);
        else{
          ensure(!e.allocations?.length&&original.categoryId===e.categoryId,'Refund category must match the original expense.');
          if(e.reimbursement)ensure((original.subcategory||'')===(e.subcategory||''),'Reimbursement subcategory must match the original expense.');
        }
      }
    }else{delete e.categoryId;delete e.subcategory;delete e.refundOf;}
  }
  if(e.transferFeeOf){
    const transfer=s.transactions.find(t=>t.id===e.transferFeeOf);
    ensure(e.type==='expense'&&transfer?.type==='transfer'&&e.accountId===transfer.accountId&&e.currency===findAcc(s,transfer.accountId).currency&&e.date===transfer.date,'Transfer fee must match its linked transfer account, currency and date.');
    ensure(!e.occurrenceId&&!e.allocations&&!e.cashChange&&!e.tipAmount&&!e.reimbursementExpectedUSD&&!e.refundOf&&!e.reimbursement,'Linked transfer fee cannot contain another linked operation.');
  }else delete e.transferFeeOf;
  if(e.type==='adjustment')ensure(['increase','decrease'].includes(e.direction),'Choose adjustment direction.');else delete e.direction;
  if(e.occurrenceId)ensure(e.type==='expense','Only expenses can settle a bill occurrence.');else {delete e.occurrence;delete e.autoRecorded;}
  if(e.autoRecorded!==undefined)ensure(e.autoRecorded===true&&e.occurrenceId,'Invalid automatic recording marker.');
  e.payee=text(e.payee);e.note=text(e.note);
  e.createdAt=existing.createdAt??e.createdAt??new Date().toISOString();
  e.updatedAt=new Date().toISOString();
  return e;
}
const occurrenceId=(billId,d)=>billId+'@'+d;
function installmentSchedule(b){
  const p=b.installmentPlan; if(!p)return [];
  const dates=[b.start];
  for(let i=1;i<=p.remainingCount;i++){
    const d=b.frequency==='weekly'?shiftDate(b.start,i*7):monthOffset(b.start,i*(b.frequency==='yearly'?12:1),b.day??dateObj(b.start).getUTCDate());
    dates.push(d);
  }
  const amounts=[p.firstAmount,...Array.from({length:p.remainingCount},(_,i)=>i===p.remainingCount-1?p.finalAmount:p.regularAmount)];
  return dates.map((date,i)=>({date,amount:amounts[i]}));
}
function billDates(b,start,end){
  if(b.kind==='installment')return installmentSchedule(b).filter(x=>inRange(x.date,start,end)&&(!b.end||x.date<=b.end)&&(!b.effectiveStart||x.date>=b.effectiveStart)).map(x=>x.date);
  const first=b.start||start, last=b.end&&b.end<end?b.end:end;
  if(b.effectiveStart&&b.effectiveStart>start)start=b.effectiveStart;
  if(last<start || last<first)return [];
  dateObj(first);dateObj(last);
  const result=[],frequency=b.frequency??'monthly';
  if(frequency==='weekly'){
    let d=shiftDate(first,Math.max(0,Math.ceil(days(first,start)/7))*7);
    for(;d<=last;d=shiftDate(d,7))if(d>=start)result.push(d);
  }else if(frequency==='yearly'){
    const f=dateObj(first);
    for(let y=Math.max(f.getUTCFullYear(),dateObj(start).getUTCFullYear());y<=dateObj(last).getUTCFullYear();y++){
      const d=monthDate(y,f.getUTCMonth(),b.day??f.getUTCDate());if(d>=first&&inRange(d,start,last))result.push(d);
    }
  }else{
    const begin=start>first?start:first,day=b.day??dateObj(first).getUTCDate();
    let d=monthOffset(begin,0,day);if(d<begin)d=monthOffset(begin,1,day);
    for(;d<=last;d=monthOffset(d,1,day))result.push(d);
  }
  return result;
}
function occurrenceFromBill(b,d){
  const amount=b.kind==='installment'?installmentSchedule(b).find(x=>x.date===d)?.amount:b.amount;
  return {id:occurrenceId(b.id,d),billId:b.id,name:b.name,dueDate:d,amount,currency:b.currency,fx:b.fx,usdMinor:usdValue(amount,b.currency,b.fx),accountId:b.accountId,categoryId:b.categoryId,subcategory:b.subcategory,payee:b.payee||b.name,mode:b.mode??'manual',...(b.kind?{kind:b.kind}:{}),...(b.autoRecordFrom?{autoRecordFrom:b.autoRecordFrom}:{})};
}
function occurrenceRaw(s,id){
  const linked=s.transactions.find(t=>t.occurrenceId===id);
  if(linked?.occurrence)return copy(linked.occurrence);
  const snapshot=s.occurrenceSnapshots?.[id];if(snapshot)return copy(snapshot);
  const i=id.lastIndexOf('@');ensure(i>0,'Invalid bill occurrence.');
  const bill=s.bills.find(b=>b.id===id.slice(0,i));ensure(bill,'Bill not found.');
  const date=id.slice(i+1);dateObj(date);ensure(billDates(bill,date,date).includes(date),'Bill is not scheduled for this date.');
  return occurrenceFromBill(bill,date);
}
function occurrenceStatus(s,o,asOf){
  const tx=s.transactions.find(t=>t.occurrenceId===o.id&&t.date<=asOf);
  if(tx)return {...o,status:'paid',transactionId:tx.id,paidDate:tx.date,paidAmount:tx.amount,paidCurrency:tx.currency,...(tx.autoRecorded?{autoRecorded:true}:{})};
  const explicit=Object.hasOwn(s.billStatuses,o.id)?s.billStatuses[o.id]:undefined;
  if(explicit)return {...o,status:explicit};
  return {...o,status:o.mode==='auto'&&o.dueDate<=asOf?'pending':o.dueDate<asOf?'overdue':'upcoming'};
}
export function occurrences(s,start,end,asOf=stateDate(s)){
  dateObj(start);dateObj(end);dateObj(asOf);ensure(start<=end,'Invalid date range.');
  const map=new Map();
  for(const bill of s.bills){
    if(bill.active===false&&!bill.end)continue;
    for(const d of billDates(bill,start,end)){const o=occurrenceFromBill(bill,d);map.set(o.id,o);}
  }
  for(const o of Object.values(s.occurrenceSnapshots??{}))if(inRange(o.dueDate,start,end))map.set(o.id,copy(o));
  for(const t of s.transactions)if(t.occurrence&&inRange(t.occurrence.dueDate,start,end))map.set(t.occurrenceId,copy(t.occurrence));
  return [...map.values()].sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.name.localeCompare(b.name)).map(o=>occurrenceStatus(s,o,asOf));
}
// Preserve written payee labels, but use one consistent case-insensitive comparison key.
export const payeeKey = value => text(value).normalize('NFC').toLowerCase();
export function uniquePayees(names){const seen=new Set(), result=[];for(const value of names){const label=text(value),key=payeeKey(label);if(key&&!seen.has(key)){seen.add(key);result.push(label);}}return result;}
function addPayee(s,entry){if(entry.payee&&!s.payees.some(p=>payeeKey(p)===payeeKey(entry.payee)))s.payees.push(entry.payee);}
export function addTransaction(s,input){
  const e=normaliseEntry(s,input);
  ensure(!s.transactions.some(t=>t.id===e.id),'Transaction ID already exists.');
  if(e.transferFeeOf)ensure(!s.transactions.some(t=>t.transferFeeOf===e.transferFeeOf),'This transfer already has a linked fee.');
  if(e.occurrenceId){
    const previous=s.transactions.find(t=>t.occurrenceId===e.occurrenceId);if(previous)return previous;
    e.occurrence=occurrenceRaw(s,e.occurrenceId);
    ensure(s.billStatuses[e.occurrenceId]!=='skipped','Restore the skipped occurrence before recording payment.');
    delete s.billStatuses[e.occurrenceId];
  }
  s.transactions.push(e);addPayee(s,e);return e;
}
export function updateTransaction(s,id,input){
  const idx=s.transactions.findIndex(t=>t.id===id);ensure(idx!==-1,'Transaction not found.');const old=s.transactions[idx];
  ensure(!old.transferFeeOf&&!s.transactions.some(t=>t.transferFeeOf===id),'Edit a transfer and its linked fee together.');
  ensure(input.occurrenceId===undefined||input.occurrenceId===old.occurrenceId,'Cannot move a linked bill payment to another occurrence.');
  const combined={...input,id,occurrenceId:old.occurrenceId,occurrence:old.occurrence};
  // Recompute saved original-account amount whenever transaction amount/currency/rate changes.
  if((input.amount!==undefined||input.currency!==undefined||input.fx!==undefined||input.accountId!==undefined)&&input.accountAmount===undefined)combined.accountAmount=undefined;
  if((input.amount!==undefined||input.currency!==undefined||input.fx!==undefined||input.accountId!==undefined||input.toAccountId!==undefined)&&input.toAmount===undefined)combined.toAmount=undefined;
  const e=normaliseEntry(s,combined,old);
  const refunds=s.transactions.filter(t=>t.refundOf===id);
  if(refunds.length){
    ensure(e.type==='expense'&&refunds.every(r=>r.date>=e.date),'This expense has linked returns. Review the linked records first.');
    ensure(sum(refunds.map(postedUSD))<=e.usdMinor,'Amount cannot be below linked refunds and reimbursements.');
    if(old.allocations?.length||e.allocations?.length){ensure(e.allocations?.length||!refunds.some(r=>r.allocations?.length),'Keep the original split while it has linked split returns.');validateSplitReturns(e,refunds);}
    else{
      ensure(refunds.every(r=>r.reimbursement||r.categoryId===e.categoryId),'This expense has linked refunds. Review the linked records first.');
      // A single-category reimbursement follows its original expense.
      for(const r of refunds.filter(t=>t.reimbursement)){
        r.categoryId=e.categoryId;if(e.subcategory)r.subcategory=e.subcategory;else delete r.subcategory;
      }
    }
  }
  s.transactions[idx]=e;addPayee(s,e);return e;
}
// A transfer and its actual fee are posted in a single state change. The fee
// remains an ordinary category expense for budgets and reports.
export function saveTransferWithFee(s,input,fee=null,existingId=null){
  ensure(input.type==='transfer','Choose a transfer.');
  const work=copy(s),oldFee=existingId?work.transactions.find(t=>t.transferFeeOf===existingId):null;
  if(oldFee){ensure(!work.transactions.some(t=>t.refundOf===oldFee.id),'Resolve refunds linked to this fee before editing the transfer.');work.transactions=work.transactions.filter(t=>t.id!==oldFee.id);}
  const transfer=existingId?updateTransaction(work,existingId,input):addTransaction(work,input);
  if(fee){
    const source=findAcc(work,transfer.accountId);
    ensure(fee.amount>0,'Enter a positive transfer fee.');
    const postedFee=addTransaction(work,{id:oldFee?.id||uid(),createdAt:oldFee?.createdAt,type:'expense',date:transfer.date,accountId:transfer.accountId,currency:source.currency,amount:fee.amount,fx:source.currency==='LBP'?transfer.fx:1,categoryId:fee.categoryId,subcategory:fee.subcategory||'',payee:fee.payee||source.name,note:'Transfer fee',transferFeeOf:transfer.id});
    const index=work.transactions.findIndex(t=>t.id===transfer.id);work.transactions.pop();work.transactions.splice(index+1,0,postedFee);
  }
  validateState(work);Object.assign(s,work);return transfer;
}
export function deleteTransaction(s,id){
  const idx=s.transactions.findIndex(t=>t.id===id);ensure(idx!==-1,'Transaction not found.');
  ensure(!s.transactions[idx].transferFeeOf,'Edit the linked transfer to remove its fee.');
  const feeIds=s.transactions.filter(t=>t.transferFeeOf===id).map(t=>t.id);
  ensure(!s.transactions.some(t=>t.refundOf===id||feeIds.includes(t.refundOf)),'Delete or unlink associated refunds and reimbursements first.');
  const [removed]=s.transactions.splice(idx,1);
  if(feeIds.length)s.transactions=s.transactions.filter(t=>!feeIds.includes(t.id));
  if(removed.occurrence){s.occurrenceSnapshots??={};s.occurrenceSnapshots[removed.occurrenceId]=copy(removed.occurrence);if(removed.occurrence.autoRecordFrom)s.billStatuses[removed.occurrenceId]='failed';}
  return removed;
}
// Explicit reconciliation is deliberately separate from recording a new debit.
function eligibleExpense(t,asOf){return t.type==='expense'&&!t.occurrenceId&&!t.transferFeeOf&&t.date<=asOf;}
function closeMatch(t,o){return t.accountId===o.accountId&&t.currency===o.currency&&t.amount===o.amount&&payeeKey(t.payee)===payeeKey(o.payee)&&Math.abs(days(t.date,o.dueDate))<=7;}
function possibleAutoMatch(t,o){return t.accountId===o.accountId&&t.currency===o.currency&&t.categoryId===o.categoryId&&(t.subcategory||'')===(o.subcategory||'')&&payeeKey(t.payee)===payeeKey(o.payee)&&Math.abs(days(t.date,o.dueDate))<=7;}
export function existingBillExpenses(s,id,asOf=stateDate(s)){
  const o=occurrenceRaw(s,id);
  if(s.billStatuses[id]==='skipped'||s.transactions.some(t=>t.occurrenceId===id))return [];
  return s.transactions.filter(t=>eligibleExpense(t,asOf)).map(t=>({...t,likelyMatch:closeMatch(t,o)}))
    .sort((a,b)=>Number(b.likelyMatch)-Number(a.likelyMatch)||Math.abs(days(a.date,o.dueDate))-Math.abs(days(b.date,o.dueDate))||b.date.localeCompare(a.date));
}
export function matchingBillOccurrences(s,t,asOf=stateDate(s)){
  if(!eligibleExpense(t,asOf))return [];
  return occurrences(s,shiftDate(t.date,-7),shiftDate(t.date,7),asOf)
    .filter(o=>!['paid','skipped'].includes(o.status)&&!s.transactions.some(x=>x.occurrenceId===o.id)&&closeMatch(t,o));
}
export function linkExistingExpense(s,id,txId){
  const o=occurrenceRaw(s,id);
  ensure(s.billStatuses[id]!=='skipped','Restore the skipped occurrence first.');
  ensure(!s.transactions.some(t=>t.occurrenceId===id),'This bill already has a linked payment.');
  const t=s.transactions.find(t=>t.id===txId);
  ensure(t&&eligibleExpense(t,stateDate(s)),'Choose an existing, unlinked, posted expense.');
  // Do not modify the real account movement, category, price or historical payee.
  t.occurrenceId=id;t.occurrence=o;t.updatedAt=new Date().toISOString();
  delete s.billStatuses[id];return t;
}
export function unlinkBillExpense(s,txId){
  const t=s.transactions.find(t=>t.id===txId);ensure(t?.occurrenceId,'No linked bill payment.');
  const id=t.occurrenceId,o=occurrenceRaw(s,id);
  s.occurrenceSnapshots??={};s.occurrenceSnapshots[id]=o;
  if(o.autoRecordFrom)s.billStatuses[id]='failed';delete t.occurrenceId;delete t.occurrence;delete t.autoRecorded;t.updatedAt=new Date().toISOString();
  return t;
}
export function payOccurrence(s,id,input={}){
  const existing=s.transactions.find(t=>t.occurrenceId===id);if(existing)return existing;
  const o=occurrenceRaw(s,id);ensure(s.billStatuses[id]!=='skipped','Restore the skipped occurrence first.');
  return addTransaction(s,{type:'expense',date:stateDate(s),amount:o.amount,currency:o.currency,fx:o.fx,accountId:o.accountId,categoryId:o.categoryId,subcategory:o.subcategory,payee:o.payee, ...input, occurrenceId:id,type:'expense'});
}
export function setOccurrenceStatus(s,id,status){
  const o=occurrenceRaw(s,id);ensure(!s.transactions.some(t=>t.occurrenceId===id),'Remove the linked payment before changing bill status.');
  ensure([null,'','upcoming','pending','skipped','failed'].includes(status),'Invalid bill status.');
  s.occurrenceSnapshots??={};s.occurrenceSnapshots[id]=o;
  if(status==='skipped'||status==='failed')s.billStatuses[id]=status;
  else delete s.billStatuses[id];
  return occurrenceStatus(s,o,stateDate(s));
}
export function accountBalances(s,date=stateDate(s)){
  dateObj(date);const b=new Map(s.accounts.map(a=>[a.id,int(a.opening??0,'Opening balance',true)]));
  const move=(id,n)=>b.set(id,int((b.get(id)??0)+n,'Account balance',true));
  for(const t of s.transactions.filter(t=>t.date<=date)){
    const account=findAcc(s,t.accountId),a=t.accountAmount??convertMoney(t.amount,t.currency,account.currency,t.fx);
    if(t.type==='transfer'){move(t.accountId,-a);move(t.toAccountId,t.toAmount);}
    else if(t.type==='income'||t.type==='refund'||(t.type==='adjustment'&&t.direction==='increase'))move(t.accountId,a);
    else {move(t.accountId,-a);if(t.cashChange)move(t.cashChange.accountId,t.cashChange.receivedAmount);}
  }
  return s.accounts.map(a=>({...a,balance:b.get(a.id)}));
}
// Account history is in the account's own currency, including transfers and corrections.
export function accountLedger(s,accountId,asOf=stateDate(s)){
  const account=findAcc(s,accountId);dateObj(asOf);
  let balance=int(account.opening??0,'Opening balance',true);
  // Recorded date first and stable ledger insertion order for same-day entries.
  return s.transactions.map((t,index)=>({t,index})).filter(({t})=>t.date<=asOf&&(t.accountId===accountId||t.toAccountId===accountId||t.cashChange?.accountId===accountId)).sort((a,b)=>a.t.date.localeCompare(b.t.date)||a.index-b.index).map(({t})=>{
    const incoming=t.toAccountId===accountId||t.cashChange?.accountId===accountId||t.type==='income'||t.type==='refund'||(t.type==='adjustment'&&t.direction==='increase');
    const amount=t.cashChange?.accountId===accountId?t.cashChange.receivedAmount:t.toAccountId===accountId?t.toAmount:t.accountAmount??convertMoney(t.amount,t.currency,account.currency,t.fx);
    const delta=incoming?amount:-amount;balance=int(balance+delta,'Running balance',true);return {transaction:t,delta,balance};
  });
}
export function accountNetWorth(s,asOf=stateDate(s)){
  let assets=0,liabilities=0;const unvalued=[];
  for(const a of accountBalances(s,asOf)){
    if(!a.balance)continue;
    let usd;try{usd=usdValue(a.balance,a.currency,a.fx||s.settings.fx);}catch{unvalued.push(a.id);continue;}
    if(usd>=0)assets=int(assets+usd,'Recorded assets');else liabilities=int(liabilities-usd,'Recorded liabilities');
  }
  return {assets,liabilities,netWorth:int(assets-liabilities,'Recorded net worth',true),unvalued,complete:unvalued.length===0};
}
const postedUSD=t=>t.usdMinor??usdValue(t.amount,t.currency,t.fx);
const spending=t=>t.type==='expense'?postedUSD(t):t.type==='refund'?-postedUSD(t):0;
function claimForExpense(expense,returns){
 const receipts=returns.filter(t=>t.reimbursement).sort((a,b)=>b.date.localeCompare(a.date));
 const paid=postedUSD(expense),expected=expense.reimbursementExpectedUSD??0;
 const received=sum(receipts.map(postedUSD)),refunds=sum(returns.filter(t=>!t.reimbursement).map(postedUSD));
 const netCost=Math.max(0,paid-received-refunds),outstanding=Math.max(0,Math.min(expected-received,netCost));
 return {expense,paid,expected,received,refunds,netCost,outstanding,receipts};
}
export function reimbursementClaim(s,id,date=stateDate(s)){
 const expense=s.transactions.find(t=>t.id===id&&t.type==='expense'&&t.date<=date);
 if(!expense)return null;
 return claimForExpense(expense,s.transactions.filter(t=>t.type==='refund'&&t.refundOf===id&&t.date<=date));
}
export function reimbursementClaims(s,date=stateDate(s)){
 const grouped=new Map();
 for(const t of s.transactions)if(t.type==='refund'&&t.refundOf&&t.date<=date){
   if(!grouped.has(t.refundOf))grouped.set(t.refundOf,[]);grouped.get(t.refundOf).push(t);
 }
 return s.transactions.filter(t=>t.type==='expense'&&t.date<=date&&(t.reimbursementExpectedUSD>0||grouped.get(t.id)?.some(r=>r.reimbursement)))
 .map(t=>claimForExpense(t,grouped.get(t.id)||[]))
 .sort((a,b)=>Number(b.outstanding>0)-Number(a.outstanding>0)||b.expense.date.localeCompare(a.expense.date));
}
function fixed(s,t){const original=t.type==='refund'&&t.refundOf?s.transactions.find(x=>x.id===t.refundOf):null;return !!(t.occurrenceId||t.fixed||original?.occurrenceId||original?.fixed);}
function between(s,start,end){return s.transactions.filter(t=>inRange(t.date,start,end));}
export function spendingReport(s,{start,end,categoryId,accountId,payee,subcategory,flexibleOnly=false}={}){
  const date=stateDate(s),cycle=cycleFor(date,s.settings.payday);start??=cycle.start;end??=date;dateObj(start);dateObj(end);ensure(start<=end,'Invalid report date range.');
  const source=between(s,start,end).filter(t=>(!accountId||t.accountId===accountId||t.toAccountId===accountId)&&(!payee||payeeKey(t.payee)===payeeKey(payee))&&(!flexibleOnly||!fixed(s,t))).sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt?.localeCompare(a.createdAt??'')||0);
  const allocationRows=[],transactions=[];
  for(const t of source){
    const rows=transactionAllocations(t).filter(a=>(!categoryId||a.categoryId===categoryId)&&(!subcategory||a.subcategory===subcategory));
    if((categoryId||subcategory)&&!rows.length)continue;
    transactions.push(t);
    for(const a of rows)allocationRows.push({...a,transactionId:t.id,type:t.type,accountId:t.accountId,payee:t.payee,reimbursement:!!t.reimbursement,fixed:fixed(s,t)});
  }
  const income=sum(transactions.filter(t=>t.type==='income').map(postedUSD));
  const signed=a=>a.type==='refund'?-a.usdMinor:a.usdMinor;
  const expenses=sum(allocationRows.map(signed));
  const flexibleSpent=sum(allocationRows.filter(a=>!a.fixed).map(signed));
  const categories=s.categories.map(c=>({...c,spent:sum(allocationRows.filter(a=>a.categoryId===c.id).map(signed))}));
  const grossExpenses=sum(allocationRows.filter(a=>a.type==='expense').map(a=>a.usdMinor));
  const reimbursements=sum(allocationRows.filter(a=>a.type==='refund'&&a.reimbursement).map(a=>a.usdMinor));
  const refunds=sum(allocationRows.filter(a=>a.type==='refund'&&!a.reimbursement).map(a=>a.usdMinor));
  return {start,end,income,expenses,net:income-expenses,flexibleSpent,categories,transactions,allocationRows,grossExpenses,reimbursements,refunds};
}
export function priorCycles(s,date=stateDate(s),count=6,sameElapsed=true){
  const cycle=cycleFor(date,s.settings.payday);ensure(Number.isInteger(count)&&count>0&&count<=120,'Invalid comparison range.');
  return Array.from({length:count},(_,i)=>{
    const start=monthOffset(cycle.start,-i-1,s.settings.payday);
    const cycleEnd=shiftDate(monthOffset(start,1,s.settings.payday),-1);
    const end=sameElapsed?([cycleEnd,shiftDate(start,cycle.elapsedDays-1)].sort()[0]):cycleEnd;
    return {...spendingReport(s,{start,end}),cycleEnd,sameElapsed};
  });
}
// The same six favourites drive the overview and the quick-entry sheet.
export function defaultAccount(s){
 const active=s.accounts.filter(a=>!a.archived&&a.active!==false);
 return active.find(a=>a.id===s.settings.defaultAccountId)||active[0]||null;
}
export function favoriteCategories(s,categories=s.categories){
  const active=categories.filter(c=>!c.archived&&c.active!==false);
  const wanted=Array.isArray(s.settings.favoriteCategoryIds)?s.settings.favoriteCategoryIds:[];
  const selected=[...new Set(wanted)].map(id=>active.find(c=>c.id===id)).filter(Boolean).slice(0,6);
  for(const c of active){if(selected.length>=6)break;if(!selected.some(x=>x.id===c.id))selected.push(c);}
  return selected;
}
export function setFavoriteCategories(s,ids){
  const active=s.categories.filter(c=>!c.archived&&c.active!==false);
  ensure(Array.isArray(ids)&&ids.length===Math.min(6,active.length)&&new Set(ids).size===ids.length&&ids.every(id=>active.some(c=>c.id===id)),'Choose six available categories (or all if fewer than six).');
  s.settings.favoriteCategoryIds=[...ids];return s;
}
export function derive(s,date=stateDate(s)){
  const cycle=cycleFor(date,s.settings.payday),current=spendingReport(s,{start:cycle.start,end:date});
  const previous=priorCycles(s,date,1,true)[0], priorFlex=spendingReport(s,{start:previous.start,end:previous.end,flexibleOnly:true}), currentFlex=spendingReport(s,{start:cycle.start,end:date,flexibleOnly:true});
  const plan=s.budgetPeriods?.[cycle.start]??{},budgets=plan.budgets??s.budgets;
  const priorKnown=previous.transactions.length>0;
  const categories=s.categories.map(c=>({...c,spent:currentFlex.categories.find(x=>x.id===c.id)?.spent??0,limit:Object.hasOwn(budgets,c.id)?budgets[c.id]:0,limitConfigured:Object.hasOwn(budgets,c.id),prior:priorFlex.categories.find(x=>x.id===c.id)?.spent??0,priorKnown}));
  const earliest=[cycle.start,...s.bills.filter(b=>b.active!==false||b.end).map(b=>b.start||cycle.start),...Object.values(s.occurrenceSnapshots??{}).map(o=>o.dueDate)].sort()[0];
  const bills=occurrences(s,earliest,cycle.end,date).filter(o=>o.dueDate>=cycle.start||!['paid','skipped'].includes(o.status));
  const possibleUnlinkedBills=bills.filter(o=>!['paid','skipped'].includes(o.status)&&s.transactions.some(t=>eligibleExpense(t,date)&&closeMatch(t,o))).length;
  const remainingBills=sum(bills.filter(o=>!['paid','skipped'].includes(o.status)).map(o=>o.usdMinor));
  const flexibleBudget=sum(Object.values(budgets));
  // An empty plan is unallocated (cash-constrained); an explicitly saved zero limit is zero allocation.
  const budgetConfigured=Object.keys(budgets).length>0;
  const flexibleSpent=current.flexibleSpent,flexibleRemaining=flexibleBudget-flexibleSpent;
  const savingsTarget=plan.savingsTarget??s.settings.savingsTarget??0;
  // Count only actual movements into savings/reserve from outside that group.
  // Transfers within savings never count again; withdrawals offset this cycle's contributions.
  const savingsAccount=id=>['savings','reserve'].includes(s.accounts.find(a=>a.id===id)?.kind);
  const saves=current.transactions.filter(t=>t.type==='transfer');
  const contributionTotal=sum(saves.filter(t=>t.savingsContribution&&!savingsAccount(t.accountId)&&savingsAccount(t.toAccountId)).map(postedUSD));
  const withdrawals=sum(saves.filter(t=>savingsAccount(t.accountId)&&!savingsAccount(t.toAccountId)).map(postedUSD));
  const savingsContributed=Math.max(0,contributionTotal-withdrawals);
  const savingsRemaining=Math.max(0,savingsTarget-savingsContributed);
  const expectedIncome=plan.expectedIncome??s.settings.expectedIncome??0;
  const carryover=plan.carryover??s.settings.carryover??0,buffer=plan.buffer??s.settings.buffer??0;
  // Savings contributions are real cash out of the income plan, but not expenses.
  // Replace the reservation with the contribution rather than adding spending capacity.
  const savingsUsed=Math.max(savingsTarget,savingsContributed);
  const cashPlan=current.income+carryover-current.expenses-remainingBills-savingsUsed-buffer;
  const accounts=accountBalances(s,date);
  let spendableCash=0;const unknownFXAccounts=[];
  for(const a of accounts){
    if(a.includeInSpendable===false||a.archived||a.active===false||a.kind==='savings'||a.kind==='reserve'||a.balance===0)continue;
    let converted;try{converted=usdValue(a.balance,a.currency,a.fx||s.settings.fx);}catch{unknownFXAccounts.push(a.id);continue;}
    spendableCash=int(spendableCash+converted,'Spendable account balance',true);
  }
  const cashKnown=unknownFXAccounts.length===0;
  // The total cannot be asserted when a nonzero spendable balance lacks a valuation rate.
  const cashAfterReservations=cashKnown?spendableCash-remainingBills-savingsRemaining-buffer:null;
  const available=cashKnown?Math.max(0,Math.min(cashPlan,budgetConfigured?flexibleRemaining:Infinity,cashAfterReservations)):null;
  return {cycle,today:date,income:current.income,expectedIncome,expenses:current.expenses,grossExpenses:current.grossExpenses,refunds:current.refunds,reimbursements:current.reimbursements,remainingBills,possibleUnlinkedBills,savingsTarget,savingsContributed,savingsRemaining,available,cashPlan,cashKnown,unknownFXAccounts,spendableCash:cashKnown?spendableCash:null,cashAfterReservations,deficit:cashKnown?Math.max(0,-Math.min(cashPlan,budgetConfigured?flexibleRemaining:Infinity,cashAfterReservations)):null,budgetConfigured,flexibleBudget,flexibleSpent,flexibleRemaining,priorExpenses:previous.expenses,priorKnown,priorFlexibleSpent:previous.flexibleSpent,categories,accounts,bills,unassigned:expectedIncome+carryover-current.expenses+flexibleSpent-remainingBills-savingsUsed-flexibleBudget-buffer};
}

// Editing a recurrence takes effect prospectively; stable past occurrences are snapshots.
function validateBill(s,b){
  nonempty(b.id,'Bill ID');ensure(!b.id.includes('@'),'Bill ID cannot contain @.');
  nonempty(b.name,'Bill name');curr(b.currency);int(b.amount);ensure(b.amount>0,'Bill amount must be greater than zero.');
  const acc=findAcc(s,b.accountId);if(b.currency==='LBP'||acc.currency!==b.currency)rateRatio(b.fx);
  const cat=findCat(s,b.categoryId);if(b.subcategory)ensure(cat.subcategories.includes(b.subcategory),'Invalid bill subcategory.');
  dateObj(b.start);if(b.end)dateObj(b.end);if(b.effectiveStart)dateObj(b.effectiveStart);
  ensure(['monthly','weekly','yearly'].includes(b.frequency??'monthly'),'Invalid recurrence frequency.');
  ensure(['manual','auto'].includes(b.mode??'manual'),'Invalid payment mode.');
  if(b.day!==undefined)ensure(Number.isInteger(b.day)&&b.day>=1&&b.day<=31,'Invalid bill day.');
  if(b.active!==undefined)ensure(typeof b.active==='boolean','Invalid bill active value.');
  if(b.paused!==undefined)ensure(b.paused===true&&b.active===false,'Invalid paused bill.');
  ensure(['repeat','subscription','installment'].includes(b.kind??'repeat'),'Invalid recurrence type.');
  if(b.autoRecordFrom!==undefined){dateObj(b.autoRecordFrom);ensure(b.mode==='auto','Automatic recording requires automatic mode.');}
  if(b.kind==='installment'){
    const p=b.installmentPlan;ensure(p&&typeof p==='object','Installment plan is required.');
    int(p.total,'Total purchase amount');int(p.firstAmount,'First payment');int(p.regularAmount,'Regular installment');int(p.finalAmount,'Final installment');
    ensure(Number.isInteger(p.remainingCount)&&p.remainingCount>=1&&p.remainingCount<=360,'Choose 1–360 remaining installments.');
    ensure(p.firstAmount>0&&p.regularAmount>0&&p.finalAmount>0,'Installment amounts must be positive.');
    ensure(sum([p.firstAmount,p.finalAmount,...Array.from({length:p.remainingCount-1},()=>p.regularAmount)])===p.total,'First, regular and final payments must add up to the purchase total.');
  }
  return b;
}
function snapshotPrior(s,b,effectiveDate){
  const end=shiftDate(effectiveDate,-1);
  if(b.start>end)return;
  s.occurrenceSnapshots??={};
  for(const o of occurrences(s,b.start,end,effectiveDate).filter(o=>o.billId===b.id)){
    const {status,transactionId,paidDate,paidAmount,paidCurrency,autoRecorded,...planned}=o;
    s.occurrenceSnapshots[o.id]=planned;
  }
}
export function upsertBill(s,input,effectiveDate=stateDate(s)){
  dateObj(effectiveDate);
  const idx=s.bills.findIndex(b=>b.id===input.id);
  const old=idx<0?null:s.bills[idx];
  const b={frequency:'monthly',mode:'manual',active:true,...old,...input,id:input.id||uid()};
  if(b.mode!=='auto')delete b.autoRecordFrom;
  if(input.autoRecordFrom===null)delete b.autoRecordFrom;
  if(b.kind!=='installment')delete b.installmentPlan;
  validateBill(s,b);
  if(!old){s.bills.push(b);return b;}
  // An already-paid future occurrence keeps its original due date. Changing its
  // scheduled day would create another due occurrence alongside that payment.
  for(const t of s.transactions.filter(t=>t.occurrence?.billId===old.id&&t.occurrence.dueDate>=effectiveDate)){
    const due=t.occurrence.dueDate;
    ensure(billDates(b,due,due).includes(due),'A future occurrence is already paid. Choose a change date after '+due+' to avoid a duplicate bill.');
  }
  // If the same recurrence has already been settled in this monthly/yearly
  // period, a due-day change must not silently schedule a second payment.
  if((b.frequency??'monthly')===(old.frequency??'monthly')&&(b.kind??'repeat')===(old.kind??'repeat')&&b.kind!=='installment'){
    const frequency=b.frequency??'monthly';
    for(const t of s.transactions.filter(t=>t.occurrence?.billId===old.id&&t.occurrence.dueDate<effectiveDate)){
      const due=t.occurrence.dueDate,end=frequency==='weekly'?shiftDate(due,6):frequency==='yearly'?due.slice(0,4)+'-12-31':monthOffset(due,0,31);
      if(end<effectiveDate)continue;
      ensure(!billDates(b,effectiveDate,end).length,'This recurrence is already paid for the period containing '+due+'. Choose a later change date to avoid a duplicate bill.');
    }
  }
  snapshotPrior(s,old,effectiveDate);b.effectiveStart=effectiveDate;
  s.bills[idx]=b;return b;
}
export function archiveBill(s,id,effectiveDate=stateDate(s)){
  const b=s.bills.find(x=>x.id===id);ensure(b,'Bill not found.');
  snapshotPrior(s,b,effectiveDate);b.active=false;const end=shiftDate(effectiveDate,-1);b.end=b.end&&b.end<end?b.end:end;delete b.paused;return b;
}
export function pauseBill(s,id,effectiveDate=stateDate(s)){
  const b=archiveBill(s,id,effectiveDate);b.paused=true;return b;
}
export function resumeBill(s,id,effectiveDate=stateDate(s)){
  const b=s.bills.find(x=>x.id===id);ensure(b?.paused&&b.active===false,'Bill is not paused.');
  dateObj(effectiveDate);b.active=true;b.effectiveStart=effectiveDate;delete b.paused;delete b.end;
  if(b.autoRecordFrom)b.autoRecordFrom=effectiveDate;
  return b;
}
// Explicit opt-in only: legacy automatic bank charges have no autoRecordFrom.
export function recordDueBills(s,asOf=stateDate(s)){
  dateObj(asOf);ensure(asOf<=stateDate(s),'Cannot record future transactions.');
  let recorded=0,review=0;
  for(const b of s.bills){
    if(b.active===false||b.mode!=='auto'||!b.autoRecordFrom||b.autoRecordFrom>asOf)continue;
    const begin=b.autoRecordFrom>b.start?b.autoRecordFrom:b.start;
    for(const d of billDates(b,begin,asOf)){
      const id=occurrenceId(b.id,d);
      if(s.billStatuses[id]||s.transactions.some(t=>t.occurrenceId===id))continue;
      const o=occurrenceRaw(s,id);
      if(!o.autoRecordFrom||o.autoRecordFrom>d)continue;
      const a=findAcc(s,o.accountId),c=findCat(s,o.categoryId);
      if(a.archived||a.active===false||c.archived||c.active===false||s.transactions.some(t=>eligibleExpense(t,asOf)&&(closeMatch(t,o)||possibleAutoMatch(t,o)))){
        setOccurrenceStatus(s,id,'failed');review++;continue;
      }
      try{payOccurrence(s,id,{date:d,autoRecorded:true});recorded++;}
      catch(error){setOccurrenceStatus(s,id,'failed');review++;}
    }
  }
  return {recorded,review};
}
// Turn today's actual expense into a recurring settlement without a second debit.
export function createRecurringFromExpense(s,transactionId,input={}){
  const t=s.transactions.find(x=>x.id===transactionId);
  ensure(t?.type==='expense'&&!t.occurrenceId&&!t.transferFeeOf,'Choose an unlinked, posted expense.');
  ensure(!t.allocations?.length,'A split expense cannot be made a recurring bill.');
  const id=uid(),name=text(input.name)||t.payee||findCat(s,t.categoryId).name,frequency=input.frequency??'monthly';
  const kind=input.kind??'repeat',mode=input.mode==='auto'?'auto':'manual';
  const start=input.dueDate??t.date;dateObj(start);
  const b={id,name,payee:t.payee||name,amount:t.amount,currency:t.currency,fx:t.fx,accountId:t.accountId,categoryId:t.categoryId,subcategory:t.subcategory||'',day:Number(start.slice(8)),start,frequency,kind,mode,active:true};
  if(mode==='auto')b.autoRecordFrom=stateDate(s);
  if(kind==='installment'){
    ensure(input.installmentPlan?.firstAmount===t.amount,'The expense amount has changed. Review the installment plan.');
    b.installmentPlan={...input.installmentPlan};
    b.amount=b.installmentPlan.regularAmount;
  }
  // Schedule the paid transaction on its real date, then subsequent recurring dates.
  // A unique match is already offered by the entry form; avoid duplicate identical schedules here.
  const existing=s.bills.find(x=>x.active!==false&&x.accountId===b.accountId&&x.categoryId===b.categoryId&&(x.subcategory||'')===b.subcategory&&payeeKey(x.payee||x.name)===payeeKey(b.payee)&&x.currency===b.currency&&x.frequency===b.frequency&&(x.kind??'repeat')===kind&&(payeeKey(x.name)===payeeKey(b.name)||x.amount===b.amount));
  ensure(!existing,'A similar recurring bill already exists. Link the expense to its existing occurrence instead.');
  upsertBill(s,b,stateDate(s));linkExistingExpense(s,occurrenceId(b.id,start),t.id);
  return b;
}
export function installmentProgress(s,b,asOf=stateDate(s)){
  ensure(b.kind==='installment','Not an installment plan.');
  const schedule=installmentSchedule(b), dates=[...schedule.map(x=>x.date),...Object.values(s.occurrenceSnapshots??{}).filter(o=>o.billId===b.id).map(o=>o.dueDate),...s.transactions.filter(t=>t.occurrence?.billId===b.id).map(t=>t.occurrence.dueDate)].sort();
  const rows=occurrences(s,dates[0],dates.at(-1),asOf).filter(x=>x.billId===b.id);
  const paid=rows.filter(x=>x.status==='paid');
  const actual=sum(paid.map(x=>{const t=s.transactions.find(t=>t.id===x.transactionId);return t.currency===b.currency?t.amount:convertMoney(t.amount,t.currency,b.currency,t.fx)}));
  return {paidCount:paid.length,count:b.installmentPlan.remainingCount+1,total:b.installmentPlan.total,paid:actual,outstanding:Math.max(0,b.installmentPlan.total-actual),remainingScheduled:rows.filter(x=>!['paid','skipped'].includes(x.status)).length};
}
export const usdMinor = entry=>postedUSD(entry);
export function validateState(s){
  ensure(s&&typeof s==='object'&&!Array.isArray(s),'Invalid backup.');
  ensure(s.version===VERSION,'Unsupported backup version.');
  ensure(s.settings&&typeof s.settings==='object','Missing settings.');
  const settings=s.settings;
  ensure(Number.isInteger(settings.payday)&&settings.payday>=1&&settings.payday<=31,'Invalid payday.');
  for(const key of ['expectedIncome','savingsTarget','carryover','buffer'])if(settings[key]!==undefined)int(settings[key],key);
  if(settings.fx!==undefined&&settings.fx!=='')rateRatio(settings.fx);
  if(settings.privacy!==undefined)ensure(['standard','private'].includes(settings.privacy),'Invalid privacy option.');
  if(settings.defaultAccountId!==undefined)ensure(typeof settings.defaultAccountId==='string','Invalid default account.');
  if(settings.favoriteCategoryIds!==undefined)ensure(Array.isArray(settings.favoriteCategoryIds)&&settings.favoriteCategoryIds.length<=6&&settings.favoriteCategoryIds.every(id=>typeof id==='string'&&id.trim())&&new Set(settings.favoriteCategoryIds).size===settings.favoriteCategoryIds.length,'Invalid favourite categories.');
  if(settings.demoDate!==undefined){ensure(s.demo===true,'Demo date applies to demo data only.');dateObj(settings.demoDate);}
  if(s.demo!==undefined)ensure(typeof s.demo==='boolean','Invalid demo mode.');
  const accountIds=ids(s.accounts,'account'),catIds=ids(s.categories,'category'),billIds=ids(s.bills,'bill'),txIds=ids(s.transactions,'transaction');
  for(const a of s.accounts){
    nonempty(a.name,'Account name');curr(a.currency);int(a.opening??0,'Opening balance',true);
    if(a.fx!==undefined&&a.fx!=='')rateRatio(a.fx);
    if(a.includeInSpendable!==undefined)ensure(typeof a.includeInSpendable==='boolean','Invalid spendable account flag.');
    if(a.note!==undefined)ensure(typeof a.note==='string'&&a.note.length<=1000,'Invalid account note.');
  }
  for(const c of s.categories){
    nonempty(c.name,'Category name');
    ensure(Array.isArray(c.subcategories),'Subcategories must be a list.');
    const set=new Set();for(const ss of c.subcategories){const item=nonempty(ss,'Subcategory');ensure(!set.has(item.toLowerCase()),'Duplicate subcategory.');set.add(item.toLowerCase());}
  }
  ensure(Array.isArray(s.payees)&&s.payees.every(p=>typeof p==='string'&&p.trim()),'Invalid payees.');
  function validateBudgets(value){
    ensure(value&&typeof value==='object'&&!Array.isArray(value),'Invalid budget.');
    for(const [id,total] of Object.entries(value)){ensure(catIds.has(id),'Budget refers to missing category.');int(total,'Category budget');}
  }
  validateBudgets(s.budgets);
  if(s.budgetPeriods!==undefined){
    ensure(s.budgetPeriods&&typeof s.budgetPeriods==='object'&&!Array.isArray(s.budgetPeriods),'Invalid budget periods.');
    for(const [start,plan] of Object.entries(s.budgetPeriods)){
      dateObj(start);ensure(plan&&typeof plan==='object','Invalid budget plan.');
      if(plan.budgets!==undefined)validateBudgets(plan.budgets);
      for(const key of ['expectedIncome','savingsTarget','carryover','buffer'])if(plan[key]!==undefined)int(plan[key],key);
    }
  }
  for(const b of s.bills)validateBill(s,b);
  ensure(s.billStatuses&&typeof s.billStatuses==='object'&&!Array.isArray(s.billStatuses),'Invalid occurrence status list.');
  function validateOccurrence(o,id){
    ensure(o&&typeof o==='object'&&o.id===id&&typeof o.billId==='string'&&o.id===occurrenceId(o.billId,o.dueDate),'Invalid occurrence snapshot.');
    dateObj(o.dueDate);nonempty(o.name,'Bill name');curr(o.currency);int(o.amount);ensure(o.amount>0,'Invalid planned amount.');
    ensure(o.usdMinor===usdValue(o.amount,o.currency,o.fx),'Invalid recorded bill conversion.');
    ensure(accountIds.has(o.accountId)&&catIds.has(o.categoryId),'Bill refers to missing account/category.');
    if(o.subcategory)ensure(findCat(s,o.categoryId).subcategories.includes(o.subcategory),'Invalid occurrence subcategory.');
    ensure(['auto','manual'].includes(o.mode),'Invalid planned payment mode.');
    if(o.autoRecordFrom!==undefined){dateObj(o.autoRecordFrom);ensure(o.mode==='auto','Invalid automatic recording snapshot.');}
    if(o.kind!==undefined)ensure(['repeat','subscription','installment'].includes(o.kind),'Invalid occurrence recurrence type.');
  }
  for(const [id,o] of Object.entries(s.occurrenceSnapshots??{}))validateOccurrence(o,id);
  const linkedIds=new Set(),feeParents=new Set();
  for(const t of s.transactions){
    const normal=normaliseEntry(s,t,t);
    if(t.transferFeeOf){ensure(!feeParents.has(t.transferFeeOf),'Duplicate linked transfer fee.');feeParents.add(t.transferFeeOf);}
    if(t.allocations?.length)ensure(normal.categoryId===t.categoryId&&(normal.subcategory||'')===(t.subcategory||''),'Split primary category does not match allocations.');
    if(t.usdMinor!==undefined)ensure(t.usdMinor===normal.usdMinor,'Invalid historical currency conversion.');
    if(t.cashChange)ensure(t.cashChange.fx===normal.cashChange.fx&&t.accountAmount===normal.accountAmount,'Invalid saved cash change details.');
    if(!t.occurrenceId)ensure(!t.occurrence,'Unexpected bill snapshot on unlinked entry.');
    if(t.occurrenceId){
      ensure(!linkedIds.has(t.occurrenceId),'Duplicate bill payment.');linkedIds.add(t.occurrenceId);
      const o=t.occurrence??occurrenceRaw(s,t.occurrenceId);validateOccurrence(o,t.occurrenceId);
      ensure(!s.billStatuses[t.occurrenceId],'Paid bill cannot have another status.');
    }
    if(t.refundOf)ensure(txIds.has(t.refundOf),'Refund refers to missing expense.');
  }
  for(const [id,status] of Object.entries(s.billStatuses)){
    ensure(['skipped','failed'].includes(status),'Invalid bill status.');
    validateOccurrence(occurrenceRaw(s,id),id);
    ensure(!linkedIds.has(id),'Paid bill has another status.');
  }
  // Calculate balances and cycle totals to reject aggregate integer overflow.
  accountBalances(s,stateDate(s));derive(s,stateDate(s));
  return true;
}
export function demoState(){
  const s=createState();s.demo=true;
  Object.assign(s.settings,{demoDate:'2026-12-28',expectedIncome:320000,savingsTarget:65000});
  const defs=[
    ['bank','Bank','bank','#3274b3','checking',160000],
    ['card','Card account','card','#7950ae','checking',61600],
    ['wallet','Wallet','wallet','#b7723b','cash',12600],
    ['cash','Cash','wallet','#35835b','cash',20000],
    ['savings','Savings','diamond','#b34f7e','savings',250000],
    ['reserve','Reserve','bank','#977b2e','reserve',80000],
    ['emergency','Emergency','diamond','#378a95','savings',35000],
    ['travel','Travel','card','#8667ab','savings',15000]
  ];
  s.accounts=defs.map(([id,name,icon,color,kind])=>({id,name,icon,color,currency:'USD',kind,opening:0,includeInSpendable:!['savings','reserve'].includes(kind)}));
  const cats=['groceries','dining-out','fuel','home','health','personal'];
  const limits=[35000,20000,20000,15000,15000,15000];
  s.budgets=Object.fromEntries(cats.map((c,i)=>[c,limits[i]]));
  s.bills=[
    {id:'rent',name:'Rent',amount:90000,day:28,start:'2026-12-28',mode:'manual',categoryId:'home',subcategory:'Rent',accountId:'bank'},
    {id:'internet',name:'Internet',amount:4500,day:2,start:'2027-01-02',mode:'manual',categoryId:'bills',subcategory:'Internet',accountId:'bank'},
    {id:'netflix',name:'Netflix',amount:1600,day:4,start:'2027-01-04',mode:'auto',categoryId:'personal',subcategory:'Subscriptions',accountId:'card'},
    {id:'utilities',name:'Utilities',amount:8900,day:12,start:'2027-01-12',mode:'manual',categoryId:'home',subcategory:'Utilities',accountId:'bank'}
  ].map(b=>({...b,currency:'USD',frequency:'monthly',active:true}));
  const post=e=>addTransaction(s,{currency:'USD',accountId:'bank',...e});
  post({id:'salary-current',date:'2026-12-27',type:'income',amount:320000,payee:'Demo employer'});
  payOccurrence(s,'rent@2026-12-28',{id:'rent-current',date:'2026-12-27'});
  const payees=['Demo supermarket','Demo cafe','Demo fuel station','Demo home shop','Demo pharmacy','Demo retailer'];
  const current=[3200,1800,1400,500,300,200],prior=[4300,2500,2000,500,300,200];
  cats.forEach((c,i)=>{
    post({id:'current-'+i,type:'expense',date:'2026-12-28',amount:current[i],categoryId:c,payee:payees[i],accountId:i===0?'card':i===1?'wallet':'bank'});
    post({id:'prior-'+i,type:'expense',date:'2026-11-28',amount:prior[i],categoryId:c,payee:payees[i],accountId:'bank'});
  });
  post({id:'salary-prior',date:'2026-11-27',type:'income',amount:320000,payee:'Demo employer'});
  post({id:'rent-prior',date:'2026-11-27',type:'expense',amount:90000,categoryId:'home',subcategory:'Rent',payee:'Rent',fixed:true});
  // Earlier completed cycles demonstrate reports without altering current vs prior same-day totals.
  for(let m=6;m<=9;m++){
    const month=String(m+1).padStart(2,'0');
    post({id:'salary-hist-'+m,type:'income',date:'2026-'+month+'-27',amount:320000,payee:'Demo employer'});
    post({id:'rent-hist-'+m,type:'expense',date:'2026-'+month+'-27',amount:90000,categoryId:'home',subcategory:'Rent',payee:'Rent',fixed:true});
    cats.forEach((c,i)=>post({id:'hist-'+m+'-'+i,type:'expense',date:'2026-'+month+'-28',amount:prior[i]+(m-5)*100*(i+1),categoryId:c,payee:payees[i]}));
  }
  // Opening balances are fictional starting balances, not income. Preserve the approved current account examples.
  const balances=accountBalances(s,s.settings.demoDate);
  for(let i=0;i<defs.length;i++)s.accounts[i].opening=defs[i][5]-balances[i].balance;
  validateState(s);return s;
}
