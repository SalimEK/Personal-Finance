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
test('payee rename updates future occurrence payee without rewriting schedule title',()=>{
 const s=fixture(),d=C.today();
 C.upsertBill(s,{id:'vendor1',name:'Recurring Vendor',amount:5000,currency:'USD',accountId:'bank',categoryId:'groceries',start:d,day:Number(d.slice(8)),frequency:'monthly',mode:'manual'},d);
 C.payOccurrence(s,C.occurrences(s,d,d,d)[0].id,{date:d});
 renamePayee(s,'Recurring Vendor','Renamed Vendor');
 assert.equal(s.transactions[0].payee,'Renamed Vendor');assert.equal(s.bills[0].name,'Recurring Vendor');
 assert.equal(C.occurrences(s,C.shiftDate(d,1),C.shiftDate(d,40),d)[0].payee,'Renamed Vendor');
 assert.equal(C.validateState(s),true);
});
test('extended backups restore local display/reminder prefs but never create a legal acceptance',async()=>{
 const {makeLegalReceipt}=await import('./legal.js');const receipt=makeLegalReceipt('2026-12-28T12:00:00Z');
 const source=createStore({storage:memory(),makeEmpty:fixture});source.setPreferences({privacy:'private',reminderLeadDays:17,licenseAccepted:receipt});
 const exported=JSON.parse(source.backup());assert.deepEqual(exported.preferences.licenseAccepted,receipt);
 const target=createStore({storage:memory()});target.getState();target.restoreBackup(JSON.stringify(exported));
 assert.equal(target.getPreferences().privacy,'private');assert.equal(target.getPreferences().reminderLeadDays,17);
 assert.equal(target.getPreferences().licenseAccepted,null);assert.deepEqual(target.getPreferences().importedLegalReceipts,[receipt]);assert.equal(target.getState().accounts.length,2);
 target.setPreferences({licenseAccepted:receipt});
 exported.preferences.licenseAccepted={...receipt,application:'Not Finance',fingerprint:'bad'};
 target.restoreBackup(JSON.stringify(exported));assert.deepEqual(target.getPreferences().licenseAccepted,receipt);assert.deepEqual(target.getPreferences().importedLegalReceipts,[receipt]);
 const legacy=JSON.parse(source.backup());delete legacy.preferences;
 target.setPreferences({reminderLeadDays:8});target.restoreBackup(JSON.stringify(legacy));assert.equal(target.getPreferences().reminderLeadDays,8);
});
test('damaged preferences recover privately without changing either ledger, then legacy restore works',()=>{
 const storage=memory(),store=createStore({storage,makeEmpty:fixture});const backup=store.backup();store.enterDemo();store.getState();
 const real=storage.getItem(store.storageKey('real')),demo=storage.getItem(store.storageKey('demo'));
 storage.setItem('personal-finance.v1.preferences','broken');
 assert.throws(()=>store.getState(),/Preferences could not be read/);
 store.recoverPreferences();
 assert.equal(storage.getItem('personal-finance.v1.before-preferences-recovery'),'broken');
 assert.equal(storage.getItem(store.storageKey('real')),real);assert.equal(storage.getItem(store.storageKey('demo')),demo);
 assert.equal(store.getMode(),'real');assert.equal(store.getPreferences().privacy,'private');
 store.restoreBackup(backup);assert.equal(store.getState().accounts.length,2);
 assert.throws(()=>store.recoverPreferences(),/not needed/);
});
test('restore rolls back changed preferences if ledger write fails and retains both recovery snapshots',()=>{
 const source=createStore({storage:memory(),makeEmpty:fixture});source.setPreferences({privacy:'private',reminderLeadDays:9});const backup=source.backup();
 const storage=memory(),store=createStore({storage});store.getState();store.setPreferences({reminderLeadDays:5});
 const key=store.storageKey('real'),prefKey='personal-finance.v1.preferences',old=storage.getItem(key),oldPrefs=storage.getItem(prefKey),write=storage.setItem.bind(storage);
 storage.setItem=(k,v)=>{if(k===key)throw Error('Ledger quota exhausted');write(k,v)};
 assert.throws(()=>store.restoreBackup(backup),/quota/);
 assert.equal(storage.getItem(key),old);assert.equal(storage.getItem(prefKey),oldPrefs);
 assert.equal(storage.getItem('personal-finance.v1.before-restore.real'),old);assert.equal(storage.getItem('personal-finance.v1.before-restore.preferences'),oldPrefs);
});
test('actual Settings recovery screen exposes a guarded preferences-only recovery button',async()=>{
 const {renderSettings}=await import('./settings.js');
 const storage=memory(),store=createStore({storage,makeEmpty:fixture});store.getState();
 const real=storage.getItem(store.storageKey('real'));storage.setItem('personal-finance.v1.preferences','broken');
 class El{constructor(tag){this.tagName=tag;this.children=[];this.listeners={};this.textContent='';this.hidden=false;this.classList={toggle(){}};this.isConnected=false}append(...xs){this.children.push(...xs)}replaceChildren(...xs){this.children=xs}setAttribute(){}addEventListener(k,fn){this.listeners[k]=fn}querySelectorAll(){return []}querySelector(){return null}find(fn){if(fn(this))return this;for(const n of this.children){const found=n.find?.(fn);if(found)return found}}}
 const root=new El('root');let ok=false,committed=0;
 globalThis.document={createElement:tag=>new El(tag)};globalThis.window={confirm:()=>ok,scrollY:0,scrollTo(){}};globalThis.requestAnimationFrame=fn=>fn();
 try{
  const host=renderSettings(root,{store,onCommitted:()=>committed++});
  const btn=host.find(x=>x.textContent==='Recover preferences only');assert.ok(btn);
  btn.listeners.click();assert.equal(storage.getItem('personal-finance.v1.preferences'),'broken');
  ok=true;btn.listeners.click();assert.equal(committed,1);assert.equal(store.getPreferences().privacy,'private');assert.equal(storage.getItem(store.storageKey('real')),real);
 }finally{for(const k of ['document','window','requestAnimationFrame'])delete globalThis[k]}
});
test('CSV duplicate detection compares all present structured columns, even without recordJSON',()=>{
 const s=fixture();
 const t=C.addTransaction(s,{id:'qa-json-duplicate',type:'expense',date:today,amount:10000,currency:'USD',accountId:'bank',categoryId:'groceries',payee:'Fictional shop',tags:['Christmas'],allocations:[{categoryId:'groceries',amount:7000},{categoryId:'home',amount:3000}]});
 const rows=parseCSV(exportTransactionsCSV(s)),header=rows[0];const row=rows[1],column=n=>header.indexOf(n);
 const csv=()=>rows.map(r=>r.map(v=>'"'+v.replaceAll('"','""')+'"').join(',')).join('\n');
 row[column('recordJSON')]='';assert.equal(previewCSV(csv(),s).duplicates,1);
 row[column('tagsJSON')]=JSON.stringify(['Valentine']);assert.throws(()=>previewCSV(csv(),s),/ID conflict/);
 row[column('tagsJSON')]=JSON.stringify(t.tags);row[column('allocationsJSON')]=JSON.stringify([{categoryId:'groceries',amount:6000},{categoryId:'home',amount:4000}]);assert.throws(()=>previewCSV(csv(),s),/ID conflict/);
 row[column('allocationsJSON')]=JSON.stringify(t.allocations);row[column('tagsJSON')]='';assert.throws(()=>previewCSV(csv(),s),/ID conflict/);
 assert.deepEqual(s.transactions[0].tags,['Christmas']);
});
