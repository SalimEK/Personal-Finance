import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {createStore,exportTransactionsCSV,previewCSV,categoryManagerTotals} from './settings.js';
import {payeeTotals} from './payees.js';
import {summaryReport} from './report-summary.js';
import {financialTrendData} from './report-trends.js';
import {lookbackReport} from './report-lookback.js';
import {cashFlowForecast} from './forecast.js';
import {dashboardBreakdowns} from './views.js';

test('five-currency populated ledger reconciles 200+ native expense, transfer, fee, edit and delete operations, historical FX and reports',()=>{
 const currencies=['USD','LBP','EUR','JPY','KWD'],scales={USD:100,LBP:1,EUR:100,JPY:1,KWD:1000},rates={USD:1,LBP:90000,EUR:.9,JPY:150,KWD:.3};
 const units={USD:100,LBP:90000,EUR:90,JPY:150,KWD:300};
 const s=C.createState();s.demo=true;s.settings.demoDate='2026-12-28';
 for(const code of currencies.slice(1)){C.addCurrency(s,code);C.setCurrencyRate(s,code,String(rates[code]));}
 s.accounts=currencies.map(code=>({id:code.toLowerCase(),name:code+' QA',currency:code,kind:'checking',opening:units[code]*50000}));
 const oracle=Object.fromEntries(s.accounts.map(a=>[a.id,a.opening]));
 const ids=[];let spending=0;
 const fx=(...codes)=>{const non=[...new Set(codes.filter(c=>c!=='USD'))];return non.length===0?1:non.length===1?String(rates[non[0]]):Object.fromEntries(non.map(c=>[c,String(rates[c])]));};
 const verify=()=>{
  assert.deepEqual(Object.fromEntries(C.accountBalances(s).map(a=>[a.id,a.balance])),oracle);
  assert.equal(C.spendingReport(s,{start:'2026-12-01',end:s.settings.demoDate}).expenses,spending);
  assert.equal(C.validateState(s),true);
 };
 for(let i=0;i<150;i++){
  const code=currencies[i%5],account=currencies[Math.floor(i/5)%5],value=5+i%31;
  const t=C.addTransaction(s,{type:'expense',date:'2026-12-28',currency:code,amount:value*units[code],accountId:account.toLowerCase(),fx:fx(code,account),categoryId:'groceries',payee:'Synthetic merchant '+(i%12)});
  assert.equal(t.usdMinor,value*100);assert.equal(t.accountAmount,value*units[account]);
  oracle[account.toLowerCase()]-=value*units[account];spending+=value*100;
  ids.push({id:t.id,code,account,value});
 }
 verify();
 for(const {id,code,account,value} of ids.slice(0,25)){
  const t=C.updateTransaction(s,id,{amount:(value+3)*units[code],accountAmount:undefined});
  assert.equal(t.accountAmount,(value+3)*units[account]);oracle[account.toLowerCase()]-=3*units[account];spending+=300;
  verify();
  C.deleteTransaction(s,id);oracle[account.toLowerCase()]+=(value+3)*units[account];spending-=(value+3)*100;
  verify();
 }
 for(let i=0;i<25;i++){
  const from=currencies[i%5],to=currencies[(Math.floor(i/5)+1+i%5)%5];if(from===to)continue;
  const src=from.toLowerCase(),dst=to.toLowerCase(),t=C.saveTransferWithFee(s,{type:'transfer',date:'2026-12-28',currency:from,amount:100*units[from],accountId:src,toAccountId:dst,fx:fx(from,to)},{amount:units[from],categoryId:'other',payee:'Synthetic bank'});
  assert.equal(t.toAmount,100*units[to]);oracle[src]-=101*units[from];oracle[dst]+=100*units[to];spending+=100;verify();
 }
 const old=JSON.stringify(s.transactions);
 C.setCurrencyRate(s,'EUR','0.85');C.setCurrencyRate(s,'LBP','100000');C.setCurrencyRate(s,'JPY','130');C.setCurrencyRate(s,'KWD','0.31');
 assert.equal(JSON.stringify(s.transactions),old);verify();
 const r=C.spendingReport(s,{start:'2026-12-01',end:s.settings.demoDate});
 const chart=dashboardBreakdowns(s,r);
 for(const rows of [chart.category,chart.subcategory,chart.payee])assert.equal(rows.reduce((n,arr)=>n+arr[1],0),r.grossExpenses);
 assert.equal(summaryReport(s,'month').netSpend,spending);
 assert.equal(lookbackReport(s,{start:'2026-12-01',end:s.settings.demoDate}).net,spending);
 assert.equal(financialTrendData(s,s.settings.demoDate,{period:'month',count:3}).rows[0].net,spending);
 assert.equal(payeeTotals(s).reduce((n,p)=>n+p.net,0),spending);
 assert.equal([...categoryManagerTotals(s).spending.values()].reduce((n,p)=>n+p.total,0),spending);
 const snapshot=JSON.stringify(s),f=cashFlowForecast(s,{months:6});
 assert.ok(Number.isSafeInteger(f.starting.total.usd));assert.equal(f.ending.total.usd,f.starting.total.usd);
 assert.equal(JSON.stringify(s),snapshot);
 const csv=exportTransactionsCSV(s),preview=previewCSV(csv,s);
 assert.equal(preview.duplicates,s.transactions.length);assert.equal(preview.added,0);
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)},store=createStore({storage,makeDemo:()=>s});
 store.enterDemo();const backup=store.backup();store.restoreBackup(backup);assert.deepEqual(store.getState(),s);
});
