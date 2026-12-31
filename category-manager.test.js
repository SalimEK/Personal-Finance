import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {categoryManagerTotals,renderSettings,createStore,addCategory,addSubcategory,deleteCategory} from './settings.js';
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
function fixture(){
 const s=C.createState();s.demo=true;s.settings.demoDate='2027-01-22';
 s.accounts.push({id:'cash',name:'Cash',currency:'USD',opening:1000000},{id:'bank',name:'Bank',currency:'USD',opening:1000000},{id:'lbp',name:'Cash LBP',currency:'LBP',opening:20000000});
 addCategory(s,'Books');const books=s.categories.at(-1).id;addSubcategory(s,books,'Fiction');addSubcategory(s,books,'Nonfiction');
 const salary=C.addIncomeCategory(s,'Salary').id;C.addIncomeSubcategory(s,salary,'Principal');
 const add=(type,date,amount,data={})=>C.addTransaction(s,{type,date,amount,currency:'USD',accountId:'cash',...(['expense','refund'].includes(type)?{categoryId:books,subcategory:'Fiction'}:{}),...data});
 const original=add('expense','2025-02-01',15000,{reimbursementExpectedUSD:6000,payee:'Bookseller'});
 add('expense','2026-07-01',10000,{allocations:[{categoryId:books,subcategory:'Nonfiction',amount:6000},{categoryId:'groceries',subcategory:'Market',amount:4000}],payments:[{accountId:'cash',amount:6000},{accountId:'lbp',amount:3580000,fx:'89500'}]});
 add('expense','2026-12-01',8950000,{currency:'LBP',fx:'89500',accountId:'lbp',subcategory:'Nonfiction'});
 add('refund','2027-01-01',3000,{refundOf:original.id,payee:'Bookseller'});
 add('refund','2027-01-02',6000,{refundOf:original.id,accountId:'bank',reimbursement:true,payee:'Insurer'});
 add('income','2025-01-01',100000,{incomeCategoryId:salary,incomeSubcategory:'Principal'});
 add('income','2027-01-03',8950000,{currency:'LBP',fx:'89500',accountId:'lbp',incomeCategoryId:salary});
 add('income','2027-01-04',2500);
 add('expense','2027-01-04',750,{subcategory:''});
 C.saveTransferWithFee(s,{type:'transfer',date:'2027-01-05',amount:10000,currency:'USD',accountId:'bank',toAccountId:'cash'},{amount:250,categoryId:'home',subcategory:'Maintenance'});
 add('adjustment','2027-01-05',75000,{direction:'increase'});
 add('expense','2027-01-22',10000);
 C.setDefaultExchangeRate(s,'100000');C.validateState(s);
 return {s,books,salary};
}

test('Category Manager totals match full historical spending with split payments, linked credits, historical FX, fee, future cutoff and independent income',()=>{
 const {s,books,salary}=fixture(),totals=categoryManagerTotals(s,'2027-01-21');
 assert.equal(totals.spending.get(books).total,22750);
 assert.equal(totals.spending.get(books).subcategories.get('Fiction'),6000);
 assert.equal(totals.spending.get(books).subcategories.get('Nonfiction'),16000);
 assert.equal(totals.spending.get(books).unclassified,750);
 assert.equal(totals.spending.get('groceries').total,4000);
 assert.equal(totals.spending.get('home').total,250);
 assert.equal(totals.income.get(salary).total,110000);
 assert.equal(totals.income.get(salary).subcategories.get('Principal'),100000);
 assert.equal(totals.income.get(salary).unclassified,10000);
 assert.equal(totals.income.get('').total,2500);
 const spending=C.spendingReport(s,{start:'2025-01-01',end:'2027-01-21'}),income=C.incomeReport(s,{start:'2025-01-01',end:'2027-01-21'});
 assert.equal([...totals.spending.values()].reduce((n,r)=>n+r.total,0),spending.expenses);
 assert.equal([...totals.income.values()].reduce((n,r)=>n+r.total,0),income.income);
});
test('category referenced by favourite only archives instead of losing that category',()=>{
 const {s}=fixture();addCategory(s,'Only favourite');const id=s.categories.at(-1).id;
 const t=C.addTransaction(s,{type:'expense',date:'2027-01-21',amount:100,currency:'USD',accountId:'cash',categoryId:id});
 C.toggleFavourite(s,t.id);C.deleteTransaction(s,t.id);deleteCategory(s,id);
 assert.equal(s.categories.find(c=>c.id===id).archived,true);assert.equal(s.favouriteTransactions.at(-1).template.categoryId,id);assert.equal(C.validateState(s),true);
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
 collect(fn){return [...(fn(this)?[this]:[]),...this.children.flatMap(x=>x.collect?.(fn)||[])];}
}
function harness(fn){
 globalThis.document={createElement:tag=>new El(tag)};globalThis.window={scrollY:0,scrollTo(){}};globalThis.requestAnimationFrame=cb=>cb();
 try{return fn()}finally{for(const k of ['document','window','requestAnimationFrame'])delete globalThis[k]}
}
test('Category Manager current list exposes all-time income and spending summary, private masking and no duplicate Payee actions; history routes work',()=>harness(()=>{
 const {s,books,salary}=fixture(),store=createStore({storage:memory(),makeDemo:()=>s});store.enterDemo();
 const root=new El('root'),nav=[];const opts={store,listsOnly:true,onNavigate:(...args)=>nav.push(args)};
 let page=renderSettings(root,opts);
 assert.equal(page.find(x=>x.tagName==='h1').textContent,'Category Manager');
 const summaries=page.collect(x=>x.tagName==='summary').map(x=>x.textContent);
 assert.ok(summaries.includes('Books · $327.50'));assert.ok(summaries.includes('Salary · $1,100'));assert.ok(summaries.includes('Groceries · $40'));
 assert.ok(page.find(x=>x.textContent==='Fiction · $160'));assert.ok(page.find(x=>x.textContent==='Nonfiction · $160'));assert.ok(page.find(x=>x.textContent==='Without subcategory · $7.50'));
 assert.ok(!page.find(x=>x.textContent==='Payees'||x.textContent==='Add payee'||x.textContent==='New payee'));
 const cat=page.find(x=>x.dataset.detail==='category:'+books);
 cat.find(x=>x.textContent==='View spending history').listeners.click();assert.deepEqual(nav.pop(),['categories',{categoryId:books}]);
 const inc=page.find(x=>x.dataset.detail==='income-category:'+salary);
 inc.find(x=>x.textContent==='View income history').listeners.click();assert.deepEqual(nav.pop(),['income',{incomeCategoryId:salary,incomePeriod:'all'}]);
 page=renderSettings(root,{...opts,effectivePrivacy:()=>true});
 assert.ok(!page.find(x=>/\$\d/.test(x.textContent||'')));assert.ok(page.find(x=>x.textContent==='Books · ••••'));
}));
test('Category Manager callbacks add, rename, classify and safely remove custom subcategory/category; preset controls stay protected',()=>harness(()=>{
 const {s,books}=fixture(),store=createStore({storage:memory(),makeDemo:()=>s});store.enterDemo();
 const root=new El('root'),render=()=>renderSettings(root,{store,listsOnly:true});
 let page=render(),cat=page.find(x=>x.dataset.detail==='category:'+books);
 const preset=page.find(x=>x.dataset.detail==='category:groceries');
 assert.ok(!preset.find(x=>x.textContent==='Rename category'));assert.ok(!preset.find(x=>x.textContent==='Remove category'));
 const kind=cat.find(x=>x.tagName==='select'&&x.attributes['aria-label']==='Spending type for Books');kind.value='discretionary';
 const before=structuredClone(store.getState().transactions);cat.find(x=>x.textContent==='Save spending type').listeners.click();
 assert.equal(store.getState().categories.find(c=>c.id===books).spendingType,'discretionary');assert.deepEqual(store.getState().transactions,before);
 page=render();cat=page.find(x=>x.dataset.detail==='category:'+books);
 let label=cat.find(x=>x.tagName==='label'&&x.children.some(y=>y.textContent==='New subcategory'));label.find(x=>x.tagName==='input').value='Reference';cat.find(x=>x.textContent==='Add subcategory').listeners.click();
 assert.ok(store.getState().categories.find(c=>c.id===books).subcategories.includes('Reference'));
 page=render();cat=page.find(x=>x.dataset.detail==='category:'+books);
 const sub=cat.find(x=>x.className==='pf-setting-list-row'&&x.find(y=>y.textContent==='Fiction · $160'));sub.find(x=>x.tagName==='input').value='Novels';sub.find(x=>x.textContent==='Rename').listeners.click();
 assert.ok(store.getState().transactions.some(t=>t.subcategory==='Novels'));assert.equal(categoryManagerTotals(store.getState()).spending.get(books).subcategories.get('Novels'),16000);
 page=render();cat=page.find(x=>x.dataset.detail==='category:'+books);
 cat.find(x=>x.textContent==='Remove category').listeners.click();cat.find(x=>x.textContent==='Confirm').listeners.click();
 const after=store.getState();assert.equal(after.categories.find(c=>c.id===books).archived,true);assert.equal(after.transactions.length,before.length);assert.equal(categoryManagerTotals(after).spending.get(books).total,32750);assert.equal(C.validateState(after),true);
}));
test('Category Manager can add and rename custom spending categories and edit income classifications without changing posted amounts',()=>harness(()=>{
 const {s,books,salary}=fixture(),store=createStore({storage:memory(),makeDemo:()=>s});store.enterDemo();
 const root=new El('root'),render=()=>renderSettings(root,{store,listsOnly:true});
 const inputFor=(host,caption)=>host.find(x=>x.tagName==='label'&&x.children.some(y=>y.textContent===caption)).find(x=>x.tagName==='input');
 let page=render(),before=structuredClone(store.getState().transactions);
 inputFor(page,'New category').value='Household tests';page.find(x=>x.textContent==='Add category').listeners.click();
 let created=store.getState().categories.find(c=>c.name==='Household tests');assert.ok(created);
 page=render();let details=page.find(x=>x.dataset.detail==='category:'+created.id);inputFor(details,'Category name').value='Household tests updated';details.find(x=>x.textContent==='Rename category').listeners.click();
 assert.equal(store.getState().categories.find(c=>c.id===created.id).name,'Household tests updated');
 page=render();details=page.find(x=>x.dataset.detail==='category:'+books);
 const fiction=details.find(x=>x.className==='pf-setting-list-row'&&x.find(y=>y.textContent==='Fiction · $160'));
 fiction.find(x=>x.textContent==='Remove').listeners.click();assert.equal(store.getState().categories.find(c=>c.id===books).subcategories.includes('Fiction'),true);
 fiction.find(x=>x.textContent==='Confirm').listeners.click();
 let after=store.getState();assert.equal(after.categories.find(c=>c.id===books).subcategories.includes('Fiction'),false);assert.equal(after.transactions.length,before.length);
 assert.equal(categoryManagerTotals(after).spending.get(books).unclassified,16750);assert.equal(categoryManagerTotals(after).spending.get(books).total,32750);
 page=render();const income=page.find(x=>x.dataset.detail==='income-category:'+salary);inputFor(income,'Income category name').value='Employment';income.find(x=>x.textContent==='Rename category').listeners.click();
 assert.equal(C.incomeCategoryName(store.getState(),salary),'Employment');
 page=render();const incDetails=page.find(x=>x.dataset.detail==='income-category:'+salary);const sub=incDetails.find(x=>x.className==='pf-setting-list-row');
 inputFor(sub,'Income subcategory').value='Main job';sub.find(x=>x.textContent==='Rename').listeners.click();
 after=store.getState();assert.equal(categoryManagerTotals(after).income.get(salary).subcategories.get('Main job'),100000);
 assert.deepEqual(after.transactions.map(t=>[t.id,t.amount,t.accountId,t.date,t.fx]),before.map(t=>[t.id,t.amount,t.accountId,t.date,t.fx]));assert.equal(C.validateState(after),true);
}));

test('category override editor saves independently of master, supports income and resets to inheritance',()=>harness(()=>{
 const {s,books,salary}=fixture(),store=createStore({storage:memory(),makeDemo:()=>s});store.enterDemo();
 store.update(d=>{d.settings.defaultAccountId='cash';});
 const root=new El('root'),render=()=>renderSettings(root,{store,listsOnly:true});
 const select=(details,name)=>details.find(x=>x.tagName==='select'&&x.attributes['aria-label']==='Default account for '+name);
 let page=render(),cat=page.find(x=>x.dataset.detail==='category:'+books);
 assert.equal(select(cat,'Books').value,'');
 select(cat,'Books').value='bank';cat.find(x=>x.textContent==='Save category default account').listeners.click();
 let saved=store.getState();assert.equal(C.defaultAccount(saved,{categoryId:books}).id,'bank');assert.equal(C.defaultAccount(saved,{categoryId:'groceries'}).id,'cash');
 page=render();const inc=page.find(x=>x.dataset.detail==='income-category:'+salary);
 select(inc,'Salary').value='lbp';inc.find(x=>x.textContent==='Save category default account').listeners.click();
 saved=store.getState();assert.equal(C.defaultAccount(saved,{incomeCategoryId:salary}).id,'lbp');
 assert.deepEqual(saved.transactions,s.transactions);assert.deepEqual(saved.bills,s.bills);
 store.update(d=>{d.settings.defaultAccountId='lbp';});
 saved=store.getState();assert.equal(C.defaultAccount(saved,{categoryId:'groceries'}).id,'lbp');assert.equal(C.defaultAccount(saved,{categoryId:books}).id,'bank');
 page=render();cat=page.find(x=>x.dataset.detail==='category:'+books);select(cat,'Books').value='';cat.find(x=>x.textContent==='Save category default account').listeners.click();
 assert.equal(C.defaultAccount(store.getState(),{categoryId:books}).id,'lbp');
 const backup=store.parseBackup(store.backup());assert.equal(backup.state.incomeCategories.find(c=>c.id===salary).defaultAccountId,'lbp');
}));
test('unavailable category account falls back; malformed override is rejected',()=>{
 const {s,books}=fixture();s.settings.defaultAccountId='cash';
 C.setCategoryDefaultAccount(s,books,'bank');
 s.accounts.find(a=>a.id==='bank').archived=true;
 assert.equal(C.defaultAccount(s,{categoryId:books}).id,'cash');
 assert.throws(()=>C.setCategoryDefaultAccount(s,books,'bank'),/active account/);
 assert.throws(()=>C.setCategoryDefaultAccount(s,books,'missing'),/active account/);
 s.categories.find(c=>c.id===books).defaultAccountId=123;
 assert.throws(()=>C.validateState(s),/Invalid category default account/);
});
