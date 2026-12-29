import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {previewBulkCorrection,bulkSelectable} from './bulk-data.js';
import {renderView,searchTransactions} from './views.js';
import {transactionTags,listTags} from './tags-data.js';
const copy=structuredClone,qaDate='2026-12-28';
function fixture(){
 const s=C.createState();s.demo=true;s.settings.demoDate=qaDate;
 s.accounts=[{id:'cash',name:'QA Cash',currency:'USD',opening:1000000},{id:'lbp',name:'QA LBP',currency:'LBP',opening:10000000,fx:'89500'},{id:'bank',name:'QA Bank',currency:'USD',opening:1000000}];
 const base={type:'expense',date:qaDate,currency:'USD',amount:10000,accountId:'cash',categoryId:'home',subcategory:'Maintenance',payee:'QA Merchant'};
 const parent=C.addTransaction(s,{...base,id:'expense',tags:['Christmas','Original'],reimbursementExpectedUSD:2500});
 const refund=C.addTransaction(s,{type:'refund',id:'refund',refundOf:parent.id,date:qaDate,currency:'USD',amount:1000,accountId:'bank',categoryId:'home',subcategory:'Maintenance',payee:'QA Return Desk'});
 const receipt=C.addTransaction(s,{type:'refund',id:'reimb',refundOf:parent.id,reimbursement:true,date:qaDate,currency:'USD',amount:2500,accountId:'bank',categoryId:'home',subcategory:'Maintenance',payee:'QA Insurance',tags:['Insurance']});
 const other=C.addTransaction(s,{...base,id:'other',categoryId:'groceries',subcategory:'Supermarket',payee:'QA Other'});
 const payment=C.addTransaction(s,{...base,id:'split-payment',payments:[{accountId:'cash',amount:6000},{accountId:'lbp',amount:3580000,fx:'89500'}]});
 const category=C.addTransaction(s,{...base,id:'split-category',allocations:[{categoryId:'home',subcategory:'Maintenance',amount:6000},{categoryId:'groceries',subcategory:'Supermarket',amount:4000}]});
 const transfer=C.saveTransferWithFee(s,{id:'transfer',type:'transfer',date:qaDate,currency:'USD',amount:10000,accountId:'bank',toAccountId:'cash',tags:['Christmas']},{amount:300,categoryId:'other',payee:'QA Bank'});
 const fee=s.transactions.find(t=>t.transferFeeOf===transfer.id);
 C.addTransaction(s,{id:'income',type:'income',date:qaDate,currency:'USD',amount:200000,accountId:'bank',payee:'QA Employer'});
 C.addTransaction(s,{id:'adjustment',type:'adjustment',date:qaDate,currency:'USD',amount:500,accountId:'cash',direction:'increase'});
 C.toggleFavourite(s,other.id);assert.equal(C.validateState(s),true);
 return {s,parent,refund,receipt,other,payment,category,transfer,fee};
}
const tx=(s,id)=>s.transactions.find(t=>t.id===id);
const balance=s=>C.accountBalances(s);
function check(s,p){assert.equal(C.validateState(p.state),true);assert.deepEqual(balance(p.state),balance(s));assert.equal(p.state.transactions.length,s.transactions.length);for(const t of s.transactions){const n=tx(p.state,t.id);for(const k of ['amount','accountId','accountAmount','date','currency','fx','refundOf','toAccountId','toAmount','transferFeeOf','payments','allocations','receipts','occurrenceId'])assert.deepEqual(n[k],t[k],k)}}
test('category preview is isolated, includes two linked credits even if unselected; valid metadata changes preserve financial splits and balance',()=>{
 const {s}=fixture(),before=JSON.stringify(s);
 const p=previewBulkCorrection(s,['expense','other','split-payment'],{kind:'category',categoryId:'health',subcategory:'Doctor'});
 assert.equal(p.selectedCount,3);assert.equal(p.relatedCount,2);assert.equal(p.changedCount,5);
 for(const id of ['expense','other','split-payment','refund','reimb']){assert.equal(tx(p.state,id).categoryId,'health');assert.equal(tx(p.state,id).subcategory,'Doctor')}
 assert.equal(JSON.stringify(s),before);assert.equal(tx(p.state,'split-category').categoryId,'home');assert.equal(p.state.favouriteTransactions[0].template.categoryId,'groceries');
 assert.deepEqual(tx(p.state,'split-payment').payments,tx(s,'split-payment').payments);check(s,p);
});
test('invalid category selection, split category, missing parent/fee, invalid IDs, duplicate IDs, amounts/date/account edits rejected atomically',()=>{
 const {s,fee}=fixture(),before=JSON.stringify(s),good={kind:'category',categoryId:'health',subcategory:'Doctor'};
 for(const [ids,op,pattern] of [
  [['expense','income'],good,/require expenses/],[['split-category','other'],good,/Split-category/],[['refund'],good,/original expense/],
  [[fee.id],good,/Transfer fee/],[['nonexistent'],good,/no longer exists/],[['expense','expense'],good,/Select at least/],
  [['other'],{...good,amount:1},/cannot change financial/],[['other'],{...good,date:'2020-01-01'},/cannot change financial/],
  [['other'],{...good,accountId:'bank'},/cannot change financial/],[['other'],{...good,subcategory:'Rent'},/subcategory/],
  [['other'],{...good,categoryId:'missing'},/active category/]
 ])assert.throws(()=>previewBulkCorrection(s,ids,op),pattern);
 assert.equal(JSON.stringify(s),before);
});
test('linked refunds selected with their expense counted once; ordinary unlinked refunds and category without subcategory work',()=>{
 const {s}=fixture();
 const r=C.addTransaction(s,{id:'unlinked-refund',type:'refund',date:qaDate,currency:'USD',amount:350,accountId:'cash',categoryId:'groceries',payee:'Unlinked store'});
 const p=previewBulkCorrection(s,['expense','refund','reimb',r.id],{kind:'category',categoryId:'personal',subcategory:''});
 assert.equal(p.changedCount,4);assert.equal(p.relatedCount,0);assert.equal(new Set(p.changes.map(x=>x.id)).size,4);for(const id of ['expense','refund','reimb',r.id])assert.equal(tx(p.state,id).subcategory,undefined);
 check(s,p);
});
test('bulk payee correction preserves actual payer of linked credits unless explicitly selected; expense payee reporting follows merchant',()=>{
 const {s}=fixture(),p=previewBulkCorrection(s,['expense','split-category','income'],{kind:'payee',payee:'New Merchant'});
 assert.equal(p.changedCount,3);assert.equal(tx(p.state,'refund').payee,'QA Return Desk');assert.equal(tx(p.state,'reimb').payee,'QA Insurance');assert.equal(C.reportingPayee(p.state,tx(p.state,'reimb')),'New Merchant');
 assert.ok(p.state.payees.includes('New Merchant'));check(s,p);
 assert.throws(()=>previewBulkCorrection(s,['transfer'],{kind:'payee',payee:'Not meaningful'}),/require expenses/);
});
test('tag add/remove/replace, case deduplication, linked inherited preview, selection restrictions and explicit empty clear',()=>{
 const {s,fee}=fixture();const n=previewBulkCorrection(s,['expense','transfer'],{kind:'tags-add',tags:['Christmas','Seasonal']});
 assert.equal(n.changedCount,5);assert.equal(n.relatedCount,3);assert.ok(listTags(n.state).includes('Seasonal'));assert.deepEqual(transactionTags(n.state,tx(n.state,fee.id)),['Christmas','Seasonal']);assert.ok(transactionTags(n.state,tx(n.state,'reimb')).includes('Seasonal'));check(s,n);
 const removed=previewBulkCorrection(n.state,['expense','transfer'],{kind:'tags-remove',tags:['seasonal']});assert.equal(removed.changedCount,5);assert.ok(!transactionTags(removed.state,tx(removed.state,'reimb')).includes('Seasonal'));check(n.state,removed);
 assert.throws(()=>previewBulkCorrection(n.state,['refund'],{kind:'tags-remove',tags:['Christmas']}),/inherits tags/);
 const replaced=previewBulkCorrection(n.state,['expense','transfer','reimb'],{kind:'tags-replace',tags:[]});assert.equal(replaced.changedCount,5);assert.deepEqual(tx(replaced.state,'expense').tags,undefined);assert.deepEqual(transactionTags(replaced.state,tx(replaced.state,fee.id)),[]);assert.deepEqual(transactionTags(replaced.state,tx(replaced.state,'reimb')),[]);check(n.state,replaced);
 assert.throws(()=>previewBulkCorrection(s,[fee.id],{kind:'tags-add',tags:['New']}),/Transfer fee/);
});
test('unchanged metadata is explicit and posted recurring-bill links and schedule snapshots remain unchanged',()=>{
 const {s}=fixture();const unchanged=previewBulkCorrection(s,['expense'],{kind:'payee',payee:'qa merchant'});
 assert.equal(unchanged.changedCount,0);assert.equal(unchanged.unchangedCount,1);
 const demo=C.demoState(),rent=demo.transactions.find(t=>t.occurrenceId),bills=copy(demo.bills),occ=JSON.parse(JSON.stringify(rent.occurrence));
 const p=previewBulkCorrection(demo,[rent.id],{kind:'category',categoryId:'personal',subcategory:''});assert.equal(p.changedCount,1);assert.deepEqual(p.state.bills,bills);assert.deepEqual(tx(p.state,rent.id).occurrence,occ);check(demo,p);
});
test('income-category correction is isolated and accepts unclassified safely when income classification is available',{skip:typeof C.incomeCategories!=='function'},()=>{
 const {s}=fixture();const cat=C.addIncomeCategory(s,'QA Salary');C.addIncomeSubcategory(s,cat.id,'Regular');
 const p=previewBulkCorrection(s,['income'],{kind:'income-category',categoryId:cat.id,subcategory:'Regular'});assert.equal(tx(p.state,'income').incomeCategoryId,cat.id);assert.equal(tx(p.state,'income').incomeSubcategory,'Regular');check(s,p);
 const blank=previewBulkCorrection(p.state,['income'],{kind:'income-category',categoryId:'',subcategory:''});assert.equal(tx(blank.state,'income').incomeCategoryId,undefined);check(p.state,blank);
 assert.throws(()=>previewBulkCorrection(s,['income','other'],{kind:'income-category',categoryId:cat.id}),/require income/);
});
// Lightweight DOM callbacks exercise the actual global search result selection,
// preview, explicit confirmation and save handler, not only domain functions.
function fakeScreen(){
 const nodes=new Map();
 const keyFor=(parent,sel)=>parent+'|'+sel;
 function node(key,dataset={}){
  if(nodes.has(key))return nodes.get(key);
  const box={innerHTML:'',dataset,checked:false,hidden:false,value:'',classList:{add(){}},setAttribute(){},focus(){},remove(){this.removed=true},listeners:{},
   addEventListener(kind,fn){this.listeners[kind]=fn},fire(kind,value){if(value!==undefined)this.value=value;const fn=this.listeners[kind]||(kind==='click'?this.onclick:null);assert.equal(typeof fn,'function',key+' '+kind);fn({target:this,preventDefault(){}});},
   querySelector(sel){if(sel.startsWith('.')&&!this.innerHTML.includes(sel.slice(1)))return null;return node(keyFor(key,sel));},
   querySelectorAll(sel){const attr=sel.match(/^\[(data-[a-z-]+)\]$/)?.[1];if(!attr)return [];
    const matches=[...this.innerHTML.matchAll(new RegExp(attr+'(?:="([^"]*)")?(?=[\\s>])','g'))];
    return matches.map((m,i)=>{if(m[1]===undefined)return node(keyFor(key,sel));const field=attr.replace(/^data-/,'').replace(/-([a-z])/g,(_,c)=>c.toUpperCase());return node(keyFor(key,sel+'#'+m[1]),{[field]:m[1]})});
   },
   prepend(){throw Error('Unexpected render failure')},
  };nodes.set(key,box);return box;
 }
 return node('root');
}
test('actual search bulk selection, visible/all results, deselect, filter reset, preview/cancel/commit and privacy',()=>{
 const {s}=fixture();for(let i=0;i<60;i++)C.addTransaction(s,{type:'expense',id:'qa-bulk-'+i,date:'2026-11-'+String(i%28+1).padStart(2,'0'),amount:120+i,currency:'USD',accountId:'cash',categoryId:'groceries',payee:'QA Bulk Merchant'});
 let saved=null,commits=0;const root=fakeScreen(),ctx={state:s,date:qaDate,privacy:true,onChange(next){commits++;saved=next},navigate(){},openEntry(){},announce(){}};
 renderView('search',root,ctx);
 root.querySelector('[data-search-clear]').fire('click');
 root.querySelector('[data-global-search]').fire('input','qa bulk merchant');
 root.querySelector('[data-bulk-mode]').fire('click');const panel=root.querySelector('[data-bulk-panel]'),results=root.querySelector('[data-search-results]');
 assert.equal(panel.hidden,false);assert.match(panel.innerHTML,/0 selected/);assert.equal(results.querySelectorAll('[data-bulk-check]').length,50);
 panel.querySelector('[data-bulk-visible]').fire('click');assert.match(panel.innerHTML,/50 selected/);
 panel.querySelector('[data-bulk-all]').fire('click');assert.match(panel.innerHTML,/60 selected/);
 const row=results.querySelectorAll('[data-bulk-check]')[0];row.checked=false;row.fire('change');assert.match(panel.innerHTML,/59 selected/);
 root.querySelector('[data-global-search]').fire('input','qa bulk merchant');assert.match(panel.innerHTML,/0 selected/);
 panel.querySelector('[data-bulk-all]').fire('click');panel.querySelector('[data-bulk-kind]').fire('change','payee');panel.querySelector('[data-bulk-payee]').fire('input','Renamed bulk merchant');
 panel.querySelector('[data-bulk-preview]').fire('click');assert.match(panel.innerHTML,/60 transactions affected/);assert.match(panel.innerHTML,/Show all 60 preview rows/);assert.equal(commits,0);assert.doesNotMatch(panel.innerHTML,/\$[0-9]/);
 panel.querySelector('[data-bulk-show-preview]').fire('click');assert.doesNotMatch(panel.innerHTML,/Show all 60 preview rows/);
 globalThis.window={confirm:()=>false};try{panel.querySelector('[data-bulk-apply]').fire('click');assert.equal(commits,0);globalThis.window.confirm=()=>true;panel.querySelector('[data-bulk-apply]').fire('click');assert.equal(commits,1)}finally{delete globalThis.window}
 assert.equal(searchTransactions(saved,{query:'Renamed bulk merchant'}).length,60);assert.equal(searchTransactions(s,{query:'Renamed bulk merchant'}).length,0);assert.deepEqual(balance(saved),balance(s));
});
