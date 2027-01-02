import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createState,demoState,addTransaction} from './core.js';
import {renderView,searchTransactions} from './views.js';

function data(){
 const s=createState();
 s.accounts=[
  {id:'wallet',name:'Cash USD',currency:'USD',opening:100000},
  {id:'lbp-wallet',name:'Cash LBP',currency:'LBP',opening:10000000},
  {id:'bank',name:'Arab Bank',currency:'USD',opening:500000}
 ];
 // Preserve canonical category IDs/subcategories; custom tag references remain local.
 const shop=addTransaction(s,{type:'expense',id:'historic-split',date:'2024-12-25',amount:10000,currency:'USD',accountId:'wallet',categoryId:'groceries',payee:'Café Marché',note:'Family gathering',tags:['Christmas'],allocations:[{categoryId:'groceries',amount:7000},{categoryId:'home',subcategory:'Maintenance',amount:3000}],payments:[{accountId:'wallet',amount:6000},{accountId:'lbp-wallet',amount:3580000,fx:'89500'}]});
 const receipt=addTransaction(s,{type:'refund',refundOf:shop.id,date:'2025-01-07',amount:3000,currency:'USD',accountId:'bank',categoryId:'home',subcategory:'Maintenance',payee:'Return counter'});
 const transfer=addTransaction(s,{type:'transfer',date:'2023-02-10',amount:1000,currency:'USD',accountId:'bank',toAccountId:'lbp-wallet',fx:'89500',toAmount:895000,note:'Exchange money'});
 return {s,shop,receipt,transfer};
}
test('all history search finds case-insensitive accent-normalized words and full date',()=>{
 const {s,shop}=data();
 for(const query of ['CAFE MARCHE','family gathering','café Christmas','25 December 2024','2024-12-25','12/25/2024','2024-12','maintenance','groceries Cash LBP']){
  assert.ok(searchTransactions(s,{query}).some(t=>t.id===shop.id),query);
 }
 assert.equal(searchTransactions(s,{query:'café nonexistent'}).length,0);
});
test('tag inheritance, split secondary category and account search, currency-specific exact amount',()=>{
 const {s,shop,receipt,transfer}=data();
 assert.deepEqual(searchTransactions(s,{query:'#christmas'}).map(x=>x.id),[receipt.id,shop.id]);
 assert.deepEqual(searchTransactions(s,{query:'Maintenance',type:'expense'}).map(x=>x.id),[shop.id]);
 assert.deepEqual(searchTransactions(s,{account:'lbp-wallet'}).map(x=>x.id),[shop.id,transfer.id]);
 for(const query of ['$100','$60','60.00','LBP 3,580,000','LBP3580000','USD 100','3,580,000'])assert.ok(searchTransactions(s,{query}).some(t=>t.id===shop.id),query);
 assert.equal(searchTransactions(s,{query:'$1,000'}).length,0);
 assert.deepEqual(searchTransactions(s,{query:'LBP 895,000',type:'transfer'}).map(x=>x.id),[transfer.id]);
});
test('private mode never indexes monetary amounts, including split payment native movement values',()=>{
 const {s,shop}=data();
 for(const query of ['$100','$60','60.00','LBP 3,580,000','3580000','USD100'])assert.equal(searchTransactions(s,{query,privacy:true}).length,0);
 assert.equal(searchTransactions(s,{query:'Café',privacy:true})[0].id,shop.id);
 assert.equal(searchTransactions(s,{query:'2024-12-25',privacy:true})[0].id,shop.id);
});
function mockScreen(){
 const handlerMap=new Map(),nodes=new Map();
 function node(selector){if(!nodes.has(selector))nodes.set(selector,{innerHTML:'',value:'',dataset:{},focus(){},querySelector(){return null},querySelectorAll(sel){
  if(sel==='[data-edit-entry]'){return [...this.innerHTML.matchAll(/data-edit-entry="([^"]+)"/g)].map(m=>({dataset:{editEntry:m[1]},addEventListener(type,fn){handlerMap.set('edit:'+m[1],()=>fn({}))}}))}
  if(sel==='[data-search-more]'&&this.innerHTML.includes('data-search-more'))return [node(sel)];
  return [];
 },addEventListener(type,fn){handlerMap.set(selector+':'+type,()=>fn({target:this}))}});return nodes.get(selector)}
 const root={innerHTML:'',classList:{add(){}},prepend(){throw Error('unexpected render error')},querySelector(sel){return node(sel)},querySelectorAll(sel){return [node(sel)]}};
 return {root,node,handlerMap,fire(sel,type,value){const n=node(sel);if(value!==undefined)n.value=value;handlerMap.get(sel+':'+type)()}};
}
test('Activity shows search icon; search updates results live, filters, opens original transaction, masks amounts',()=>{
 const {s,shop,transfer}=data(),ui=mockScreen();let nav=null,opened=null;
 const ctx={state:s,date:'2026-12-28',privacy:false,onChange(){},navigate(n){nav=n},openEntry(o){opened=o}};
 renderView('activity',ui.root,ctx);
 assert.match(ui.root.innerHTML,/aria-label="Search all transactions"/);ui.fire('[data-action="search-all"]','click');assert.equal(nav,'search');
 renderView('search',ui.root,ctx);
 assert.match(ui.root.innerHTML,/Search all dates/);
 ui.fire('[data-global-search]','input','cafe');const r=ui.node('[data-search-results]');
 assert.match(r.innerHTML,/1 transaction/);assert.match(r.innerHTML,/Café Marché/);assert.match(r.innerHTML,/LBP\s3,580,000/);assert.doesNotMatch(r.innerHTML,/Return counter/);
 ui.handlerMap.get('edit:'+shop.id)();assert.deepEqual(opened,{transactionId:shop.id});
 ui.fire('[data-search-type]','change','transfer');assert.match(r.innerHTML,/No matching transactions/);
 ui.fire('[data-search-clear]','click');assert.match(r.innerHTML,/3 transactions/);
 assert.match(r.innerHTML,/From \$10 · To LBP\s895,000/);
 ui.fire('[data-global-search]','input','$100');assert.match(r.innerHTML,/Café Marché/);
 renderView('search',ui.root,{...ctx,privacy:true});assert.doesNotMatch(ui.root.innerHTML,/value="\$100"/);assert.doesNotMatch(r.innerHTML,/\$100|3,580,000|895,000/);
 ui.fire('[data-global-search]','input','LBP 3,580,000');assert.match(r.innerHTML,/No matching transactions/);
});
test('app routes search as Activity and no new runtime module is required',()=>{
 const app=readFileSync(new URL('./app.js',import.meta.url),'utf8');assert.match(app,/const routes=new Set\(\['home','activity','search'/);assert.match(app,/if\(\['search','reimbursements'\]\.includes\(n\)\)n='activity'/);
});

test('hashtag search never mistakes note text for a tag, and quoted multiword tags work',()=>{
 const {s,shop,receipt}=data();
 const noteOnly=addTransaction(s,{type:'expense',date:'2024-12-26',amount:2500,currency:'USD',accountId:'wallet',categoryId:'groceries',payee:'Christmas market',note:'Christmas Wedding Anniversary'});
 const tagged=addTransaction(s,{type:'expense',date:'2024-12-27',amount:1500,currency:'USD',accountId:'wallet',categoryId:'groceries',payee:'Bakery',tags:['Wedding Anniversary']});
 assert.deepEqual(searchTransactions(s,{query:'#christmas'}).map(t=>t.id),[receipt.id,shop.id]);
 assert.ok(searchTransactions(s,{query:'Christmas'}).some(t=>t.id===noteOnly.id));
 assert.deepEqual(searchTransactions(s,{query:'#"Wedding Anniversary"'}).map(t=>t.id),[tagged.id]);
});
