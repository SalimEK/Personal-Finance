import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {parseCSV,createStore} from './settings.js';
import {externalTable,externalSources,previewExternal} from './external-import.js';
const fixture=()=>{const s=C.createState();s.accounts=[{id:'bank',name:'Bank',currency:'USD',opening:100000},{id:'cash',name:'Cash',currency:'LBP',opening:0,fx:'89500'}];s.categories=[{id:'food',name:'Food',subcategories:['Groceries']}];return s};
const header='Date,Type,Amount,Account,Currency,Category,Sub,Payee,Note,Rate,Destination,Received';
const row='2025-12-01,expense,20,USD,USD,Eats,Food,Shop,Note,,,';
const columns={date:0,type:1,amount:2,account:3,currency:4,category:5,subcategory:6,payee:7,note:8,rate:9,destination:10,received:11};
const table=(...rows)=>externalTable([header,...rows].join('\n'),parseCSV);
const mapping=()=>({accounts:new Map([['USD','bank'],['LBP','cash']]),categories:new Map([[JSON.stringify(['expense','Eats','Food']),{id:'food',subcategory:'Groceries'}]])});
test('mixed rows and exact historical currency movement; identical source rows preserved; no opening balance mutation',()=>{
 let s=fixture(),data=table(row,row,'2025-12-02,income,100,USD,USD,Salary,,,,,,','2025-12-03,transfer,6,USD,USD,,,,,89500,LBP,537000','2025-12-04,expense,89500,LBP,LBP,Eats,Food,Shop,,89500,,');
 let p=previewExternal(data,columns,mapping(),s);
 assert.equal(p.added.length,5);assert.equal(new Set(p.added.map(t=>t.id)).size,5);
 assert.equal(s.transactions.length,0);assert.equal(p.state.accounts[0].opening,100000);
 assert.equal(p.added[4].usdMinor,100);
 let b=C.accountBalances(p.state);assert.equal(b.find(a=>a.id==='bank').balance,105400);assert.equal(b.find(a=>a.id==='cash').balance,447500);
 let repeated=previewExternal(data,columns,mapping(),p.state);assert.equal(repeated.added.length,0);assert.equal(repeated.duplicates.length,5);
});
test('invalid rate, impossible dates, ambiguous transfer, reimbursement, missing mapping block whole import',()=>{
 const s=fixture(),old=JSON.stringify(s);
 for(const invalid of ['2025-12-03,transfer,6,USD,USD,,,,,89500,,537000','2025-02-31,expense,20,USD,USD,Eats,Food,Shop,Note,,,','2025-12-05,reimbursement,10,USD,USD,,,,,,,','2025-12-04,expense,89500,LBP,LBP,Eats,Food,Shop,,8,5,,','2025-12-04,expense,89500,LBP,LBP,Eats,Food,Shop,,,,','2025-12-04,expense,1,UNKNOWN,USD,Eats,Food,Shop,,,,','2025-12-04,expense,1,USD,USD,Unknown,Food,Shop,,,,']){
 assert.throws(()=>previewExternal(table(row,invalid),columns,mapping(),s),/Data row 2/);assert.equal(JSON.stringify(s),old);
 }
});
test('mapping conflicts, edited import rows, possible manual duplicates',()=>{
 let s=fixture(),data=table(row),p=previewExternal(data,columns,mapping(),s);
 C.updateTransaction(p.state,p.added[0].id,{amount:3000});
 assert.throws(()=>previewExternal(data,columns,mapping(),p.state),/conflict/i);
 C.addTransaction(s,{type:'expense',date:'2025-12-01',amount:2000,currency:'USD',accountId:'bank',categoryId:'food',subcategory:'Groceries',payee:'Shop'});
 p=previewExternal(data,columns,mapping(),s);assert.equal(p.possible.length,1);assert.equal(p.added.length,1);
});
test('explicit DMY, signed amounts, separate incoming/outgoing',()=>{
 let s=fixture(),m=mapping(),data=externalTable('Date,Amount,Account,Category,Sub\n01/12/2025,-20,USD,Eats,Food\n01/12/2025,21,USD,,',parseCSV);
 let p=previewExternal(data,{date:0,amount:1,account:2,category:3,subcategory:4},m,s,{dateFormat:'DMY'});
 assert.equal(p.added[0].date,'2025-12-01');assert.equal(p.added[0].type,'expense');assert.equal(p.added[1].type,'income');
 data=externalTable('Date,In,Out,Account,Category,Sub\n2025-12-01,0,20,USD,Eats,Food\n2025-12-01,21,0,USD,,',parseCSV);
 p=previewExternal(data,{date:0,inflow:1,outflow:2,account:3,category:4,subcategory:5},m,s);assert.equal(p.added[1].amount,2100);
});
test('store preview changes only selected dataset and does not persist until save; rollback on malformed row',()=>{
 const storage={d:new Map(),getItem(k){return this.d.get(k)??null},setItem(k,v){this.d.set(k,v)},removeItem(k){this.d.delete(k)}};
 const store=createStore({storage,makeEmpty:fixture,makeDemo:fixture}),data=table(row);
 let p=previewExternal(data,columns,mapping(),store.getState());assert.equal(store.getState().transactions.length,0);store.enterDemo();
 assert.throws(()=>store.save(p.state),/mix|switch/i);
 store.update(s=>previewExternal(data,columns,mapping(),s).state);assert.equal(store.getState().transactions.length,1);
 store.exitDemo();assert.equal(store.getState().transactions.length,0);
 assert.throws(()=>store.update(s=>previewExternal(table(row,'bad'),columns,mapping(),s).state));
 assert.equal(store.getState().transactions.length,0);
});
test('possible insurance payback in income category is rejected for manual linkage',()=>{
 const s=fixture(),data=table(row,'2025-12-02,income,100,USD,USD,Insurance Payback,,,,,,');
 assert.throws(()=>previewExternal(data,columns,mapping(),s),/Possible linked reimbursement.*manually/);
 assert.equal(s.transactions.length,0);
});
test('income category mappings include subcategory or explicit unclassified when classification enabled', {skip:typeof C.incomeCategories!=='function'},()=>{
 const s=fixture();s.incomeCategories=[{id:'salary',name:'Salary',subcategories:['Annual']}];
 const data=table('2025-12-02,income,100,USD,USD,Wages,Bonus,,,,,');
 const m=mapping(),k=JSON.stringify(['income','Wages','Bonus']);
 assert.throws(()=>previewExternal(data,columns,m,s),/Map income category/);
 m.categories.set(k,{id:'salary',subcategory:'Annual'});let p=previewExternal(data,columns,m,s);
 assert.equal(p.added[0].incomeCategoryId,'salary');assert.equal(p.added[0].incomeSubcategory,'Annual');
 m.categories.set(k,{id:''});p=previewExternal(data,columns,m,s);assert.equal(p.added[0].incomeCategoryId,undefined);
});
