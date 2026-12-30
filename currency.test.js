import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {createStore,exportTransactionsCSV,previewCSV,parseCSV,renderSettings} from './settings.js';
import {cashFlowForecast} from './forecast.js';
import {searchTransactions} from './views.js';
import {recurrenceFields} from './recurrence.js';
const date='2026-12-28';
function fixture(){
 const s=C.createState();s.demo=true;s.settings.demoDate=date;C.setDefaultExchangeRate(s,'89500');C.setCurrencyRate(s,'EUR','0.92');C.addCurrency(s,'JPY');C.setCurrencyRate(s,'JPY','150');C.addCurrency(s,'KWD');C.setCurrencyRate(s,'KWD','0.307');
 s.accounts=[{id:'usd',name:'Cash USD',currency:'USD',kind:'checking',opening:100000},{id:'lbp',name:'Cash LBP',currency:'LBP',kind:'cash',opening:8950000},{id:'eur',name:'Cash EUR',currency:'EUR',kind:'cash',opening:10000},{id:'jpy',name:'Cash JPY',currency:'JPY',kind:'cash',opening:30000},{id:'kwd',name:'Cash KWD',currency:'KWD',kind:'cash',opening:30700}];return s;
}
const balances=s=>Object.fromEntries(C.accountBalances(s).map(a=>[a.id,a.balance]));
const rates={EUR:'0.92',LBP:'89500'};
const memory=()=>{const m=new Map();return{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
test('currency manager adds valid ISO codes, preserves legacy LBP alias and stable minor units, never invents EUR rate',()=>{
 const s=C.createState();assert.deepEqual(C.availableCurrencies(s),['USD','LBP','EUR']);assert.equal(C.currencyRate(s,'EUR'),'');assert.equal(C.currencyRate(s,'LBP'),'');
 C.setCurrencyRate(s,'LBP','89,500');assert.equal(s.settings.fx,'89500');assert.equal(s.settings.currencyRates,undefined);
 C.addCurrency(s,'jpy');C.addCurrency(s,'KWD');C.setCurrencyRate(s,'EUR','0.92');C.setCurrencyRate(s,'JPY','150');C.setCurrencyRate(s,'KWD','0.307');
 assert.deepEqual(C.availableCurrencies(s),['USD','LBP','EUR','JPY','KWD']);assert.equal(C.currencyDecimals('LBP'),0);assert.equal(C.currencyDecimals('EUR'),2);assert.equal(C.currencyDecimals('JPY'),0);assert.equal(C.currencyDecimals('KWD'),3);assert.equal(C.currencyDecimals('CLF'),4);
 assert.equal(C.parseMoney('1.234','KWD'),1234);assert.throws(()=>C.parseMoney('1.234','EUR'),/decimal places/);assert.throws(()=>C.parseMoney('1.2','LBP'),/decimal places/);assert.equal(C.formatMoney(1234,'KWD',{compact:false}),'KWD\u00a01.234');
 assert.throws(()=>C.addCurrency(s,'FAK'),/ISO currency/);assert.throws(()=>C.setCurrencyRate(s,'EUR','0'),/positive/);assert.throws(()=>C.setCurrencyRate(s,'USD','1'),/base currency/);
 C.setCurrencyRate(s,'EUR','');assert.equal(C.currencyRate(s,'EUR'),'');assert.ok(C.availableCurrencies(s).includes('EUR'));assert.equal(C.validateState(s),true);
});
test('exact integer conversion: all pairs, two explicit foreign rates or reject, historical actuals survive current rate changes',()=>{
 const s=fixture(),before=balances(s);
 const a=C.addTransaction(s,{type:'expense',date,currency:'EUR',amount:4600,accountId:'usd',fx:'0.92',accountAmount:5100,categoryId:'home',payee:'Fictional EUR'});
 const b=C.addTransaction(s,{type:'expense',date,currency:'EUR',amount:4600,accountId:'lbp',fx:rates,accountAmount:4475000,categoryId:'groceries',payee:'Fictional EUR'});
 assert.equal(a.usdMinor,5000);assert.equal(b.usdMinor,5000);assert.equal(balances(s).usd,before.usd-5100);assert.equal(balances(s).lbp,before.lbp-4475000);
 assert.throws(()=>C.addTransaction(s,{...b,id:'bad',fx:'89500'}),/separate EUR and LBP/);
 assert.throws(()=>C.convertMoney(100,'EUR','LBP',{EUR:'0.92'}),/LBP/);
 assert.equal(C.convertMoney(4600,'EUR','LBP',rates),4475000);assert.equal(C.convertMoney(307,'KWD','JPY',{KWD:'0.307',JPY:'150'}),150);
 assert.equal(C.convertMoney(-307,'KWD','JPY',{KWD:'0.307',JPY:'150'}),-150);
 const t=C.saveTransferWithFee(s,{type:'transfer',date,currency:'EUR',amount:4600,accountId:'eur',toAccountId:'lbp',toAmount:4475000,fx:rates},{amount:92,categoryId:'other'});
 assert.equal(balances(s).eur,before.eur-4692);assert.equal(balances(s).lbp,before.lbp);
 const fee=s.transactions.at(-1);assert.equal(fee.fx,'0.92');assert.equal(fee.usdMinor,100);
 C.setCurrencyRate(s,'EUR','0.95');C.setCurrencyRate(s,'LBP','90000');assert.equal(C.spendingReport(s).expenses,10100);assert.deepEqual(t.fx,rates);assert.equal(C.validateState(s),true);
});
test('split payment, category report, reimbursements, verification and CSV explicit mapping round trip preserve the original native amounts',()=>{
 const s=fixture(),before=balances(s),t=C.addTransaction(s,{type:'expense',date,currency:'EUR',amount:9200,accountId:'usd',fx:'0.92',categoryId:'groceries',payments:[{accountId:'usd',amount:6000,fx:'0.92'},{accountId:'lbp',amount:3580000,fx:rates}],allocations:[{categoryId:'groceries',amount:4600},{categoryId:'home',amount:4600}],reimbursementExpectedUSD:3000});
 assert.equal(t.usdMinor,10000);assert.equal(balances(s).usd,before.usd-6000);assert.equal(balances(s).lbp,before.lbp-3580000);assert.equal(C.spendingReport(s,{accountId:'lbp'}).expenses,4000);
 C.addTransaction(s,{type:'refund',date,currency:'KWD',amount:3070,accountId:'jpy',fx:{KWD:'0.307',JPY:'150'},accountAmount:1500,categoryId:'home',allocations:[{categoryId:'home',amount:3070}],refundOf:t.id,reimbursement:true});
 assert.equal(C.reimbursementClaim(s,t.id,date).received,1000);assert.equal(C.spendingReport(s).expenses,9000);assert.equal(balances(s).jpy,before.jpy+1500);
 C.verifyAccountBalance(s,'jpy',date,before.jpy+1500,[s.transactions.at(-1).id]);assert.equal(C.accountVerificationStatus(s,'jpy').stale,false);
 const blank=structuredClone(s);blank.transactions=[];const restored=previewCSV(exportTransactionsCSV(s),blank).state;assert.deepEqual(restored.transactions,JSON.parse(JSON.stringify(s.transactions)));assert.equal(C.validateState(restored),true);
 const table=parseCSV(exportTransactionsCSV(s)),fxColumn=table[0].indexOf('fx');const refundRow=table.at(-1);refundRow[fxColumn]='{"KWD":"0.9","JPY":"150"}';const csv=table.map(r=>r.map(t=>'"'+t.replaceAll('"','""')+'"').join(',')).join('\n');assert.throws(()=>previewCSV(csv,blank),/columns and record JSON disagree/);
 const store=createStore({storage:memory(),makeDemo:()=>s});store.enterDemo();const backup=store.backup();const parsed=store.parseBackup(backup);assert.deepEqual(parsed.state.settings.currencyRates,s.settings.currencyRates);assert.deepEqual(parsed.state.transactions,s.transactions);
});
test('recurring EUR and KWD bills preserve original installment precision, automatic current explicit rates and forecast scenarios; search matches native amounts',()=>{
 const s=fixture();const b=C.upsertBill(s,{id:'euro-plan',name:'Fixture EUR plan',start:date,day:28,amount:4600,currency:'EUR',accountId:'lbp',fx:rates,categoryId:'home',mode:'auto',autoRecordFrom:date,kind:'installment',installmentPlan:{total:9200,firstAmount:4600,regularAmount:4600,finalAmount:4600,remainingCount:1}});
 assert.match(recurrenceFields(b,{currency:'EUR'}),/value="46.00"/);
 C.setCurrencyRate(s,'EUR','0.94');C.setCurrencyRate(s,'LBP','90000');
 assert.equal(C.recordDueBills(s,date).recorded,1);const t=s.transactions.at(-1);assert.deepEqual(t.fx,{EUR:'0.94',LBP:'90000'});assert.equal(t.usdMinor,4894);
 const forecast=cashFlowForecast(s,{months:1,includeIncome:false,rates:{EUR:'0.92',LBP:'89500',JPY:'150',KWD:'0.307'}});
 assert.equal(forecast.commitments.length,1);assert.equal(forecast.commitments[0].nativeAmount,4475000);assert.equal(forecast.totals.commitments.usd,5000);
 assert.ok(searchTransactions(s,{query:'EUR 46.00'}).some(x=>x.id===t.id));assert.equal(searchTransactions(s,{query:'EUR 46.00',privacy:true}).length,0);
 const second=C.upsertBill(s,{id:'kwd-plan',name:'KWD plan',start:'2027-01-10',day:10,amount:1234,currency:'KWD',accountId:'kwd',fx:'0.307',categoryId:'home',kind:'installment',installmentPlan:{total:2468,firstAmount:1234,regularAmount:1234,finalAmount:1234,remainingCount:1}});
 assert.match(recurrenceFields(second,{currency:'KWD'}),/value="1.234"/);assert.equal(C.validateState(s),true);
});
class El{
 constructor(tag){this.tagName=tag;this.children=[];this.listeners={};this.textContent='';this.dataset={};this.hidden=false;this.isConnected=false;this.classList={toggle(){}};this.attributes={};}
 append(...xs){this.children.push(...xs)}
 replaceChildren(...xs){this.children=xs}
 setAttribute(k,v){this.attributes[k]=v}
 addEventListener(k,fn){this.listeners[k]=fn}
 querySelectorAll(){return []}
 querySelector(){return null}
 find(fn){if(fn(this))return this;for(const n of this.children){const x=n.find?.(fn);if(x)return x;}}
}
test('actual Settings currency manager callbacks add JPY and KWD, set EUR/LBP rates, blank EUR clears and no account is created',()=>{
 globalThis.document={createElement:t=>new El(t)};globalThis.window={scrollY:0,scrollTo(){}};globalThis.requestAnimationFrame=cb=>cb();
 try{
  const store=createStore({storage:memory()}),root=new El('root'),page=()=>renderSettings(root,{store});
  let p=page();
  assert.ok(p.find(x=>x.textContent==='Currency Manager'));
  const rateForm=()=>p.find(x=>x.tagName==='form'&&x.find(y=>y.textContent==='Save exchange rates'));
  const rateInput=code=>rateForm().find(x=>x.tagName==='label'&&x.children.some(y=>y.textContent.startsWith(code+' ·'))).find(x=>x.tagName==='input');
  assert.equal(rateInput('EUR').value,'');assert.equal(rateInput('LBP').value,'');
  rateInput('EUR').value='0.92';rateInput('LBP').value='89500';rateForm().listeners.submit({preventDefault(){}});
  assert.equal(C.currencyRate(store.getState(),'EUR'),'0.92');assert.equal(store.getState().settings.fx,'89500');
  for(const code of ['JPY','KWD']){
   p=page();const addForm=p.find(x=>x.tagName==='form'&&x.find(y=>y.textContent==='＋ Add currency'));const select=addForm.find(x=>x.tagName==='select');select.value=code;addForm.listeners.submit({preventDefault(){}});assert.ok(C.availableCurrencies(store.getState()).includes(code));
  }
  p=page();rateInput('JPY').value='150';rateInput('KWD').value='0.307';rateInput('EUR').value='';rateForm().listeners.submit({preventDefault(){}});
  assert.equal(C.currencyRate(store.getState(),'JPY'),'150');assert.equal(C.currencyRate(store.getState(),'EUR'),'');assert.equal(store.getState().accounts.length,0);
 }finally{for(const k of ['document','window','requestAnimationFrame'])delete globalThis[k]}
});
test('large safe integers retain exact cents and three-decimal minor units for conversion, display, and editable amounts',()=>{
 const largest=Number.MAX_SAFE_INTEGER;
 assert.equal(C.currencyInput(largest,'USD'),'90071992547409.91');assert.equal(C.parseMoney(C.currencyInput(largest,'USD'),'USD'),largest);assert.equal(C.formatMoney(largest,'USD'),'$90,071,992,547,409.91');
 assert.equal(C.currencyInput(largest,'KWD'),'9007199254740.991');assert.equal(C.parseMoney(C.currencyInput(largest,'KWD'),'KWD'),largest);
 assert.match(C.formatMoney(largest,'KWD'),/9,007,199,254,740\.991/);assert.equal(C.formatMoney(-1,'USD'),'-$0.01');
});
test('external CSV supports EUR, custom ISO native amounts and explicit two-rate mappings; ambiguous mixed rate rejects atomically',async()=>{
 const {externalTable,previewExternal}=await import('./external-import.js'),s=fixture(),before=JSON.stringify(s);
 const cols={date:0,type:1,amount:2,account:3,currency:4,category:5,payee:6,rate:7,destination:8,received:9};
 const mapping={accounts:new Map([['EUR','eur'],['LBP','lbp'],['KWD','kwd']]),categories:new Map([[JSON.stringify(['expense','Food','']),{id:'groceries'}]])};
 const csv=rows=>[['Date','Type','Amount','Account','Currency','Category','Payee','Rate','Destination','Received'],...rows].map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\n');
 const records=[['2026-12-01','transfer','46','EUR','EUR','','','{"EUR":"0.92","LBP":"89500"}','LBP','4475000'],['2026-12-02','expense','1.234','KWD','KWD','Food','Test vendor','0.307','','']];
 const result=previewExternal(externalTable(csv(records),parseCSV),cols,mapping,s);
 assert.deepEqual(result.added[0].fx,rates);assert.equal(result.added[1].amount,1234);assert.equal(result.added[1].usdMinor,402);
 assert.equal(C.validateState(result.state),true);assert.equal(JSON.stringify(s),before);
 records[0][7]='89500';assert.throws(()=>previewExternal(externalTable(csv(records),parseCSV),cols,mapping,s),/separate EUR and LBP/i);assert.equal(JSON.stringify(s),before);
});
