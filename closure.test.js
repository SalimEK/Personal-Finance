import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {createStore,exportTransactionsCSV,previewCSV} from './settings.js';
const date='2026-12-28';
const fixture=()=>{const s=C.createState();s.demo=true;s.settings.demoDate=date;C.setDefaultExchangeRate(s,'89500');s.accounts.push({id:'old',name:'Old cash',kind:'cash',currency:'USD',opening:10000},{id:'open',name:'Cash USD',kind:'checking',currency:'USD',opening:100000},{id:'lbp',name:'Cash LBP',kind:'cash',currency:'LBP',opening:5000000});return s;};
const balance=(s,id)=>C.accountBalances(s,date).find(a=>a.id===id)?.balance;
const expense={type:'expense',date,currency:'USD',accountId:'old',amount:100,categoryId:'home',payee:'Fictional test'};
const transfer={type:'transfer',date,currency:'USD',accountId:'old',toAccountId:'open',amount:10000,toAmount:10000};
function settle(s){
 const t=C.addTransaction(s,transfer);assert.equal(balance(s,'old'),0);s.accounts[0].archived=true;return t;
}
test('closed balance rejects nonzero edits, additions, and deletions before any ledger mutation; reopen first works',()=>{
 const s=fixture(),t=settle(s);
 const snapshot=()=>JSON.stringify(s),reject=action=>{const before=snapshot();assert.throws(action,/Reopen Old cash/);assert.equal(snapshot(),before);};
 reject(()=>C.updateTransaction(s,t.id,{amount:9000,toAmount:9000}));
 reject(()=>C.deleteTransaction(s,t.id));
 reject(()=>C.addTransaction(s,expense));
 reject(()=>C.addTransaction(s,{type:'transfer',date,currency:'USD',accountId:'open',toAccountId:'old',amount:500,toAmount:500}));
 C.updateTransaction(s,t.id,{note:'Verified metadata correction'});assert.equal(balance(s,'old'),0);
 s.accounts[0].archived=false;C.updateTransaction(s,t.id,{amount:9000,toAmount:9000});assert.equal(balance(s,'old'),1000);
});
test('atomic linked transfer fee permits offsetting historical edits with unchanged closed balance, rejects new imbalance',()=>{
 const s=fixture(),t=C.saveTransferWithFee(s,{...transfer,amount:9800,toAmount:9800},{amount:200,categoryId:'other',payee:'Fictional fee'});
 s.accounts[0].archived=true;assert.equal(balance(s,'old'),0);
 C.saveTransferWithFee(s,{...transfer,amount:9700,toAmount:9700,note:'Corrected breakdown'},{amount:300,categoryId:'other',payee:'Fictional fee'},t.id);
 assert.equal(balance(s,'old'),0);assert.equal(s.transactions.length,2);
 const before=JSON.stringify(s);
 assert.throws(()=>C.saveTransferWithFee(s,{...transfer,amount:9700,toAmount:9700},{amount:200,categoryId:'other'},t.id),/Reopen Old cash/);assert.equal(JSON.stringify(s),before);
 assert.throws(()=>C.deleteTransaction(s,t.id),/Reopen Old cash/);assert.equal(JSON.stringify(s),before);
});
test('secondary split-payment and LBP-change closed accounts cannot silently gain or lose value',()=>{
 const s=fixture();C.addTransaction(s,{...expense,accountId:'old',amount:10000});s.accounts[0].archived=true;
 const t=C.addTransaction(s,{...expense,accountId:'open',amount:2000,payments:[{accountId:'open',amount:1000},{accountId:'lbp',amount:895000,fx:'89500'}]});
 s.accounts.find(a=>a.id==='lbp').opening=895000;s.accounts.find(a=>a.id==='lbp').archived=true;
 assert.equal(balance(s,'lbp'),0);
 const before=JSON.stringify(s);
 assert.throws(()=>C.updateTransaction(s,t.id,{payments:[{accountId:'open',amount:1500},{accountId:'lbp',amount:447500,fx:'89500'}]}),/Reopen Cash LBP/);
 assert.throws(()=>C.deleteTransaction(s,t.id),/Reopen Cash LBP/);assert.equal(JSON.stringify(s),before);
});
test('older closed nonzero ledgers load unchanged and allow metadata corrections or reconciliation to zero, not new balance drift',()=>{
 const s=fixture();s.accounts[0].archived=true;assert.equal(C.validateState(s),true);
 let next=structuredClone(s);next.accounts[0].note='Historical note';assert.equal(C.assertAccountChangesAllowed(s,next),true);
 next.accounts[0].opening=9000;assert.throws(()=>C.assertAccountChangesAllowed(s,next),/Reopen Old cash/);
 C.addTransaction(s,{...expense,amount:10000});assert.equal(balance(s,'old'),0);assert.equal(C.validateState(s),true);
});
test('permanent account removal needs zero balance and no movement, bill, verification or favourite references',()=>{
 const s=fixture(),drop=()=>({...structuredClone(s),accounts:s.accounts.slice(1)});
 assert.throws(()=>C.assertAccountChangesAllowed(s,drop()),/Settle the remaining/);
 s.accounts[0].opening=0;assert.equal(C.assertAccountChangesAllowed(s,drop()),true);
 C.verifyAccountBalance(s,'old',date,0,[]);assert.throws(()=>C.assertAccountChangesAllowed(s,drop()),/financial history or saved references/i);
 delete s.accounts[0].verification;
 const e=C.addTransaction(s,{...expense,amount:100});C.toggleFavourite(s,e.id);C.deleteTransaction(s,e.id);
 assert.throws(()=>C.assertAccountChangesAllowed(s,drop()),/financial history or saved references/i);
});
test('store-level guard catches opening changes and account deletes, preview CSV catches new nonzero closed movements, reset demo remains possible',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const initial=fixture();settle(initial);
 const store=createStore({storage,makeDemo:()=>structuredClone(initial)});store.enterDemo();let s=store.getState(),key=store.storageKey('demo');
 let before=storage.getItem(key);s.accounts[0].opening=20000;assert.throws(()=>store.save(s),/Reopen Old cash/);assert.equal(storage.getItem(key),before);
 s=store.getState();s.accounts=s.accounts.filter(a=>a.id!=='lbp');assert.throws(()=>store.save(s),/Choose a valid account|Settle the remaining/);assert.equal(storage.getItem(key),before);
 const from=fixture();C.addTransaction(from,expense);assert.throws(()=>previewCSV(exportTransactionsCSV(from),store.getState()),/Reopen Old cash/);
 store.update(s=>{s.accounts.push({id:'extra',name:'Extra',opening:100,currency:'USD'});});assert.equal(store.getState().accounts.length,4);
 store.resetDemo();assert.equal(store.getState().accounts.length,3);
});
