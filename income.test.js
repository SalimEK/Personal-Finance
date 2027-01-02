import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import * as S from './settings.js';
import {searchTransactions} from './views.js';
import {renderIncome} from './income.js';
const date='2026-12-28';
const make=(s,fields={})=>C.addTransaction(s,{type:'income',date,currency:'USD',amount:10000,accountId:'bank',payee:'QA payer',...fields});
const storage=()=>{const m=new Map();return{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const can=x=>JSON.parse(JSON.stringify(x));
test('new and legacy personal ledgers start with no preset income categories; old records remain unclassified',()=>{
 const fresh=C.createState();assert.deepEqual(C.incomeCategories(fresh),[]);delete fresh.incomeCategories;assert.deepEqual(C.incomeCategories(fresh),[]);assert.equal(C.validateState(fresh),true);
 const s=C.demoState();for(const t of s.transactions){delete t.incomeCategoryId;delete t.incomeSubcategory;}const before=can(s.transactions);delete s.incomeCategories;const legacy=C.incomeReport(s);assert.equal(legacy.income,C.derive(s).income);assert.equal(legacy.categories[0].name,'Uncategorised');C.addIncomeCategory(s,'Fictional income group');assert.deepEqual(can(s.transactions),before);assert.equal(C.validateState(s),true);
});
test('categorization matches existing income totals, preserves payer/account/FX and linked reimbursement stays separate',()=>{
 const s=C.demoState(),before=C.derive(s),cat=C.addIncomeCategory(s,'Fictional earnings');C.addIncomeSubcategory(s,cat.id,'Contract');s.accounts.push({id:'qa-lbp',name:'QA LBP',currency:'LBP',kind:'cash',opening:100000,fx:'89500'});
 const a=make(s,{incomeCategoryId:cat.id,incomeSubcategory:'Contract'}),b=make(s,{incomeCategoryId:cat.id,accountId:'qa-lbp',currency:'LBP',fx:'89500',amount:1790000,payee:'QA local payer'});
 const expense=C.addTransaction(s,{type:'expense',date,currency:'USD',amount:5000,accountId:'bank',categoryId:'health',payee:'QA doctor'});
 C.addTransaction(s,{type:'refund',date,currency:'USD',amount:2000,accountId:'bank',categoryId:'health',payee:'QA insurer',refundOf:expense.id,reimbursement:true});
 const r=C.incomeReport(s);assert.equal(r.income,before.income+12000);assert.equal(r.reimbursements,2000);assert.equal(r.cashInflows,r.income+2000);assert.equal(C.derive(s).income,r.income);assert.equal(C.derive(s).expenses,before.expenses+3000);
 const group=C.incomeReport(s,{categoryId:cat.id});assert.equal(group.income,12000);assert.equal(group.reimbursements,0);assert.deepEqual(new Set(group.transactions.map(t=>t.id)),new Set([a.id,b.id]));
 assert.equal(C.incomeReport(s,{categoryId:cat.id,subcategory:'Contract'}).income,10000);assert.equal(C.incomeReport(s,{accountId:'qa-lbp'}).income,2000);assert.equal(C.incomeReport(s,{payer:'QA local payer'}).income,2000);
 assert.deepEqual(searchTransactions(s,{query:'fictional earnings',type:'income'}).map(t=>t.id).sort(),[a.id,b.id].sort());assert.equal(searchTransactions(s,{query:'Contract',type:'income'}).length,1);
 C.setDefaultExchangeRate(s,'90000');assert.equal(C.incomeReport(s,{categoryId:cat.id}).income,12000);assert.equal(C.validateState(s),true);
});
test('rename/remove/archive preserve ledger, update favourites and historical subcategory labels; new entries cannot select archived category',()=>{
 const s=C.demoState(),cat=C.addIncomeCategory(s,'QA source');C.addIncomeSubcategory(s,cat.id,'QA sub');const tx=make(s,{incomeCategoryId:cat.id,incomeSubcategory:'QA sub'}),f=C.toggleFavourite(s,tx.id),before=C.accountBalances(s);
 C.renameIncomeCategory(s,cat.id,'Renamed QA');C.renameIncomeSubcategory(s,cat.id,'QA sub','Renamed sub');assert.equal(C.favouriteTemplate(s,f.id).incomeSubcategory,'Renamed sub');assert.equal(tx.incomeSubcategory,'Renamed sub');
 C.removeIncomeSubcategory(s,cat.id,'Renamed sub');assert.equal(tx.incomeSubcategory,undefined);assert.equal(C.favouriteTemplate(s,f.id).incomeSubcategory,undefined);
 C.removeIncomeCategory(s,cat.id);assert.equal(C.incomeCategories(s).find(x=>x.id===cat.id).archived,true);assert.throws(()=>make(s,{incomeCategoryId:cat.id}),/active/);
 C.updateTransaction(s,tx.id,{note:'Historical edited'});assert.equal(C.incomeReport(s,{categoryId:cat.id}).income,10000);C.restoreIncomeCategory(s,cat.id);
 C.updateTransaction(s,tx.id,{incomeCategoryId:null,incomeSubcategory:null});assert.equal(s.transactions.find(t=>t.id===tx.id).incomeCategoryId,undefined);assert.deepEqual(C.accountBalances(s),before);
 C.removeIncomeCategory(s,cat.id);assert.equal(C.incomeCategories(s).find(x=>x.id===cat.id).archived,true); // favourite reference still retained
 C.removeFavourite(s,f.id);C.removeIncomeCategory(s,cat.id);assert.equal(C.incomeCategories(s).some(x=>x.id===cat.id),false);assert.equal(C.validateState(s),true);
});
test('reject income classification on refunds/expenses, unknown categories, invalid subcategories and malformed lists',()=>{
 const s=C.demoState(),cat=C.addIncomeCategory(s,'QA distinct'),n=s.transactions.length;
 assert.throws(()=>C.addIncomeCategory(s,'qa DISTINCT'),/exists/);assert.throws(()=>make(s,{incomeCategoryId:'missing'}),/valid income category/);assert.throws(()=>make(s,{incomeSubcategory:'none'}),/category first/);assert.throws(()=>make(s,{incomeCategoryId:cat.id,incomeSubcategory:'missing'}),/Invalid income subcategory/);
 assert.throws(()=>C.addTransaction(s,{type:'expense',date,currency:'USD',amount:1000,accountId:'cash',categoryId:'health',payee:'QA',incomeCategoryId:cat.id}),/only apply/);assert.equal(s.transactions.length,n);
 for(const invalid of [null,[{id:'groceries',name:'collision',subcategories:[]}],[{id:'x',name:'x',subcategories:['A','a']}],[{id:'x',name:'x',subcategories:[]},{id:'y',name:'X',subcategories:[]}]]){const c=can(s);c.incomeCategories=invalid;assert.throws(()=>C.validateState(c));}
});
test('CSV, JSON backup and repeated 3 populated ledger edit/restore cycles preserve exact classification and income',()=>{
 for(let j=0;j<3;j++){
  const st=storage(),store=S.createStore({storage:st});store.enterDemo();const s=store.getState();const cats=Array.from({length:5},(_,i)=>C.addIncomeCategory(s,'QA group '+i));for(const c of cats)C.addIncomeSubcategory(s,c.id,'QA sub');
  let total=C.derive(s).income;
  for(let i=0;i<50;i++){const a=make(s,{amount:1000+i*10,incomeCategoryId:cats[i%5].id,incomeSubcategory:'QA sub',payee:'QA '+i});total+=a.amount;if(i%5===0)C.toggleFavourite(s,a.id);}
  store.save(s);const raw=store.backup(),original=store.getState();assert.equal(C.incomeReport(original).income,total);assert.equal(C.derive(original).income,total);const blank=can(original);blank.transactions=[];
  assert.deepEqual(S.previewCSV(S.exportTransactionsCSV(original),blank).state.transactions,original.transactions);
  for(let i=0;i<3;i++){const edited=store.getState();C.renameIncomeSubcategory(edited,cats[0].id,i?'Sub '+(i-1):'QA sub','Sub '+i);store.save(edited);assert.equal(C.incomeReport(store.getState()).income,total);}
  store.restoreBackup(raw);assert.deepEqual(store.getState(),original);
 }
});
test('income view displays independent classification, privacy masking and prefilled add/category history',()=>{
 const s=C.demoState(),cat=C.addIncomeCategory(s,'QA <Income>');const tx=make(s,{incomeCategoryId:cat.id,amount:123456});const nav=[],open=[];
 const nodes={};
 const root={innerHTML:'',classList:{add(){}},querySelector(sel){return nodes[sel]??={addEventListener(k,f){this[k]=f}}},querySelectorAll(sel){if(sel==='[data-income-category]')return [nodes.cat??={dataset:{incomeCategory:cat.id},addEventListener(k,f){this[k]=f}}];if(sel==='[data-income-add-category]')return [nodes.add??={dataset:{incomeAddCategory:cat.id},addEventListener(k,f){this[k]=f}}];return [];}};
 const ctx={state:s,date,privacy:true,navigate:(...a)=>nav.push(a),openEntry:o=>open.push(o)};
 renderIncome(root,ctx);assert.match(root.innerHTML,/‹ Activity/);nodes['[data-income-back]'].click();assert.deepEqual(nav.at(-1),['activity']);
 renderIncome(root,ctx,{incomeBack:'home'});assert.match(root.innerHTML,/‹ Home/);nodes['[data-income-back]'].click();assert.deepEqual(nav.at(-1),['home']);
 renderIncome(root,ctx);assert.match(root.innerHTML,/QA &lt;Income&gt;/);assert.doesNotMatch(root.innerHTML,/1,234\.56/);nodes.cat.click();assert.equal(nav.at(-1)[1].incomeCategoryId,cat.id);nodes.add.click();assert.deepEqual(open.at(-1),{type:'income',incomeCategoryId:cat.id});
 renderIncome(root,{...ctx,privacy:false},{incomeCategoryId:cat.id,incomePeriod:'all'});assert.match(root.innerHTML,/\$1,234\.56/);nodes['[data-income-add]'].click();assert.deepEqual(open.at(-1),{type:'income',incomeCategoryId:cat.id});
});
