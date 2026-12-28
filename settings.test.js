import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {createStore,exportTransactionsCSV,parseCSV,previewCSV,addCategory,renameCategory,deleteCategory,addSubcategory,renameSubcategory,deleteSubcategory,addPayee,renamePayee,deletePayee} from './settings.js';
function memory(){
 const data=new Map();return {data,getItem:k=>data.get(k)??null,setItem(k,v){if(this.fail)throw Error('Storage quota exceeded');data.set(k,String(v))},removeItem:k=>data.delete(k)}
}
const fixture=()=>{let s=C.createState();s.accounts=[{id:'bank',name:'Bank',currency:'USD',opening:100000},{id:'wallet',name:'Wallet',currency:'LBP',opening:0,fx:'90000'}];return s};
const today=C.today();
test('empty personal dataset remains empty while demo is opt-in and persisted separately',()=>{
 let storage=memory(),store=createStore({storage});assert.equal(store.getState().transactions.length,0);
 store.update(s=>{s.settings.expectedIncome=22200});store.enterDemo();let demo=store.getState();assert.equal(demo.demo,true);assert.ok(demo.transactions.length>0);
 store.update(s=>{s.settings.expectedIncome=777});let reopened=createStore({storage});assert.equal(reopened.getMode(),'demo');assert.equal(reopened.getState().settings.expectedIncome,777);
 store.exitDemo();assert.equal(store.getState().settings.expectedIncome,22200);assert.equal(store.getState().transactions.length,0);
 assert.throws(()=>store.save(demo),/Demo|switched/);store.enterDemo();store.resetDemo();assert.equal(store.getState().settings.expectedIncome,320000);store.exitDemo();assert.equal(store.getState().settings.expectedIncome,22200);
});
test('transaction save uses one validated write and fails without overwriting on storage error',()=>{
 let storage=memory(),store=createStore({storage,makeEmpty:fixture}),state=store.getState(),key=store.storageKey('real'),before=storage.getItem(key);
 state.accounts[0].opening=100;storage.fail=true;assert.throws(()=>store.save(state),/quota/);storage.fail=false;assert.equal(storage.getItem(key),before);
 state.accounts[0].opening=1.5;assert.throws(()=>store.save(state));assert.equal(storage.getItem(key),before);
 state.accounts[0].opening=500;assert.equal(store.save(state).accounts[0].opening,500);assert.equal(store.getState().accounts[0].opening,500);
});
test('stale snapshot and cross-window conflicts are not silently overwritten',()=>{
 let storage=memory(),a=createStore({storage}),b=createStore({storage}),old=a.getState();b.update(s=>{s.settings.expectedIncome=1000});old.settings.expectedIncome=2000;assert.throws(()=>a.save(old),/another window/);assert.equal(a.getState().settings.expectedIncome,1000);
});
test('read clones cannot modify durable state; update accepts mutating core functions',()=>{
 let storage=memory(),store=createStore({storage,makeEmpty:fixture}),s=store.getState();s.accounts[0].opening=0;assert.equal(store.getState().accounts[0].opening,100000);
 store.update(d=>C.addTransaction(d,{type:'expense',date:today,amount:1200,currency:'USD',accountId:'bank',categoryId:'groceries',payee:'Demo store'}));assert.equal(store.getState().transactions.length,1);
});
test('backup validates source, data and schema before replacement; retains old snapshot',()=>{
 let storage=memory(),store=createStore({storage,makeEmpty:fixture}),backup=store.backup();assert.equal(store.parseBackup(backup).accounts,2);
 store.update(s=>{s.settings.expectedIncome=3500});let key=store.storageKey('real'),previous=storage.getItem(key);
 for(let invalid of ['{}','bad json',JSON.stringify({...JSON.parse(backup),schema:99})])assert.throws(()=>store.restoreBackup(invalid));
 assert.equal(storage.getItem(key),previous);store.restoreBackup(backup);assert.equal(store.getState().settings.expectedIncome,0);
 assert.equal(storage.getItem('personal-finance.v1.before-restore.real'),previous);
 store.enterDemo();assert.throws(()=>store.restoreBackup(backup),/matching mode/);
});
test('corrupt storage is preserved; explicit validated backup can recover it',()=>{
 let storage=memory(),store=createStore({storage}),backup=store.backup(),key=store.storageKey('real');storage.setItem(key,'broken');assert.throws(()=>store.getState(),/not been overwritten/);assert.equal(storage.getItem(key),'broken');
 store.restoreBackup(backup);assert.equal(store.getState().transactions.length,0);
 assert.equal(storage.getItem('personal-finance.v1.before-restore.real'),'broken');
});
test('private preferences and manual backup receipts are independent of demo mode',()=>{
 let store=createStore({storage:memory()});store.setPreferences({privacy:'private',reminderLeadDays:7});store.recordBackupVerified();let before=store.getPreferences().lastBackups.real;
 store.enterDemo();store.recordBackupVerified();assert.equal(store.getPreferences().lastBackups.real.verifiedAt,before.verifiedAt);store.exitDemo();assert.equal(store.getPreferences().privacy,'private');assert.throws(()=>store.setPreferences({activeMode:'demo'}));assert.throws(()=>store.setPreferences({privacy:'unknown'}));
});
test('CSV round trip is lossless for original FX, destination amounts, notes, bill links and refunds',()=>{
 let s=C.demoState();s.accounts.push({id:'lbp',name:'LBP account',currency:'LBP',opening:1000000,fx:'89500'});
 C.addTransaction(s,{id:'transfer-test',type:'transfer',date:s.settings.demoDate,currency:'USD',amount:2500,fx:'89500.25',accountId:'bank',toAccountId:'lbp',toAmount:2237506,savingsContribution:true,note:'Quoted "note", newline\nsecond line'});
 C.addTransaction(s,{id:'lbp-test',type:'expense',date:s.settings.demoDate,currency:'LBP',amount:89500,fx:'89500',accountId:'bank',accountAmount:100,categoryId:'groceries',payee:'=HYPERLINK("fictional")'});
 C.addTransaction(s,{id:'refund-test',type:'refund',date:s.settings.demoDate,currency:'LBP',amount:10000,fx:'89500',accountId:'lbp',categoryId:'groceries',refundOf:'lbp-test',payee:'=HYPERLINK("fictional")'});
 let csv=exportTransactionsCSV(s),empty=JSON.parse(JSON.stringify(s));empty.transactions=[];let preview=previewCSV(csv,empty);
 assert.deepEqual(preview.state.transactions,JSON.parse(JSON.stringify(s.transactions)));assert.equal(preview.added,s.transactions.length);assert.equal(previewCSV(csv,s).duplicates,s.transactions.length);
 const rows=parseCSV(csv),header=rows[0],payeeIdx=header.indexOf('payee');assert.equal(rows.find(r=>r[header.indexOf('id')]==='lbp-test')[payeeIdx],"'=HYPERLINK(\"fictional\")");
 assert.throws(()=>previewCSV(csv,{...empty,demo:false}),/dataset/);assert.equal(empty.transactions.length,0);
});
test('CSV conflicts and malformed rows reject atomically',()=>{
 let s=fixture();C.addTransaction(s,{id:'a',type:'expense',date:today,currency:'USD',amount:100,accountId:'bank',categoryId:'groceries'});let csv=exportTransactionsCSV(s),copy=structuredClone(s);
 copy.transactions[0].amount=200;assert.throws(()=>previewCSV(csv,copy),/conflict/);assert.equal(copy.transactions[0].amount,200);
 assert.throws(()=>parseCSV('"unclosed'),/Unclosed/);assert.throws(()=>parseCSV('"closed"bad'),/Unexpected/);assert.throws(()=>previewCSV('id,broken\na,b',s),/header/);
 assert.throws(()=>previewCSV('dataset,id,type,date,amount,currency,accountId\nreal,new,expense,'+today+',100,USD,missing',s),/valid account/);
});
test('central custom list edits preserve IDs and financial history',()=>{
 let s=fixture();assert.throws(()=>deleteCategory(s,'groceries'),/Preset/);
 addCategory(s,'Custom');let id=s.categories.at(-1).id;addSubcategory(s,id,'Repairs');addPayee(s,'Old store');
 C.addTransaction(s,{id:'custom-tx',type:'expense',date:today,currency:'USD',amount:100,accountId:'bank',categoryId:id,subcategory:'Repairs',payee:'Old store'});
 renameCategory(s,id,'Updated');renameSubcategory(s,id,'Repairs','Maintenance');renamePayee(s,'Old store','New store');
 assert.equal(s.transactions[0].categoryId,id);assert.equal(s.transactions[0].subcategory,'Maintenance');assert.equal(s.transactions[0].payee,'New store');deletePayee(s,'New store');assert.equal(s.transactions[0].payee,'New store');
 deleteSubcategory(s,id,'Maintenance');assert.equal(s.transactions[0].subcategory,undefined);assert.equal(s.transactions.length,1);
 deleteCategory(s,id);assert.equal(s.categories.find(c=>c.id===id).archived,true);assert.equal(C.validateState(s),true);
});

test('renaming one payee updates matching casing variants only; removing suggestions retains history',()=>{
 const s=C.demoState();for(const [amount,payee] of [[1000,'Demo Mart'],[1500,'demo mart'],[200,'Demo Mart West']])C.addTransaction(s,{date:'2026-12-28',type:'expense',accountId:'bank',currency:'USD',amount,categoryId:'groceries',payee});
 renamePayee(s,'Demo Mart','New Mart');assert.equal(C.spendingReport(s,{payee:'new mart'}).expenses,2500);assert.equal(C.spendingReport(s,{payee:'Demo Mart West'}).expenses,200);assert.equal(C.spendingReport(s,{payee:'Demo Mart'}).expenses,0);
 deletePayee(s,'NEW MART');assert.equal(C.spendingReport(s,{payee:'New Mart'}).expenses,2500);assert.ok(!s.payees.includes('New Mart'));
});
