import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {PRESET_TAGS,listTags,createTag,renameTag,mergeTag,removeTag,transactionTags} from './tags-data.js';
import {tagTotals,renderTags} from './tags.js';
import {exportTransactionsCSV,previewCSV} from './settings.js';
const expense=(s,fields={})=>C.addTransaction(s,{type:'expense',date:'2026-12-28',amount:10000,currency:'USD',accountId:'cash',categoryId:'groceries',payee:'QA shop',...fields});
const value=(s,name,year='all')=>tagTotals(s,{year}).find(t=>t.name===name);
test('preset tags are present in existing and new ledgers without creating transactions, protected from deletion',()=>{
 const s=C.demoState(),old=s.transactions.length;
 assert.deepEqual(PRESET_TAGS,['Christmas','Valentine','Wedding Anniversary','Baby’s Birthday','Easter','New Year']);
 assert.equal(listTags(s).length,6);assert.equal(s.transactions.length,old);
 assert.throws(()=>removeTag(s,'Christmas'),/Preset tags/);
 assert.throws(()=>renameTag(s,'Christmas','Holiday'),/Preset tags/);
 assert.throws(()=>createTag(s,' christmas '),/already exists/);
});
test('multiple labels preserve full existing ledger expense and independently report net spending once per tag',()=>{
 const s=C.demoState(),before=C.derive(s).expenses,tx=expense(s,{tags:['christmas','CHRISTMAS','Holiday market'],allocations:[{categoryId:'groceries',amount:7000},{categoryId:'home',amount:3000}]});
 assert.deepEqual(tx.tags,['Christmas','Holiday market']);assert.equal(C.derive(s).expenses,before+10000);
 assert.equal(value(s,'Christmas').net,10000);assert.equal(value(s,'Holiday market').net,10000);
 assert.equal(value(s,'Christmas').transactions.length,1);
 C.updateTransaction(s,tx.id,{tags:['Holiday market']});assert.equal(value(s,'Christmas').net,0);assert.equal(value(s,'Holiday market').net,10000);
 assert.equal(C.derive(s).expenses,before+10000);assert.equal(C.validateState(s),true);
});
test('linked reimbursement follows original tag and same explicit refund tag does not double count',()=>{
 const s=C.demoState(),tx=expense(s,{tags:['Christmas']});
 const r=C.addTransaction(s,{type:'refund',refundOf:tx.id,reimbursement:true,date:'2026-12-28',amount:2500,currency:'USD',accountId:'bank',categoryId:'groceries',payee:'QA insurer',tags:['Christmas','Recovery']});
 assert.deepEqual(transactionTags(s,r),['Christmas','Recovery']);assert.equal(value(s,'Christmas').net,7500);assert.equal(value(s,'Christmas').reimbursements,2500);assert.equal(value(s,'Christmas').transactions.length,2);
 C.updateTransaction(s,tx.id,{tags:['Easter']});assert.equal(value(s,'Easter').net,7500);assert.equal(value(s,'Christmas').net,-2500);
});
test('transfer tag includes its actual fee as spending without counting principal',()=>{
 const s=C.demoState();const t=C.saveTransferWithFee(s,{type:'transfer',date:'2026-12-28',currency:'USD',amount:10000,accountId:'bank',toAccountId:'cash',tags:['Christmas']},{amount:125,categoryId:'other',payee:'QA bank'});
 assert.equal(value(s,'Christmas').net,125);assert.equal(value(s,'Christmas').transactions.length,2);assert.equal(C.validateState(s),true);
});
test('rename, merge, and deletion change labels only and preserve amounts and account movements',()=>{
 const s=C.demoState(),t=expense(s,{tags:['Project A','Project B']}),before=C.accountBalances(s);
 renameTag(s,'Project A','Project C');assert.equal(value(s,'Project C').net,10000);
 mergeTag(s,'Project B','Project C');assert.deepEqual(t.tags,['Project C']);
 removeTag(s,'Project C');assert.equal(t.tags,undefined);assert.equal(value(s,'Project C'),undefined);assert.deepEqual(C.accountBalances(s),before);
 assert.equal(C.validateState(s),true);
});
test('year filtering uses the actual posting date and USD historical rate; unused tags remain available',()=>{
 const s=C.demoState();createTag(s,'Winter');
 expense(s,{date:'2025-12-25',tags:['Christmas'],amount:20000});expense(s,{tags:['Christmas'],currency:'LBP',amount:895000,fx:'89500',accountAmount:1000});
 assert.equal(value(s,'Christmas','2025').net,20000);assert.equal(value(s,'Christmas','2026').net,1000);assert.equal(value(s,'Christmas').net,21000);
 assert.ok(listTags(s).includes('Winter'));assert.equal(value(s,'Winter').net,0);
});
test('backup validation and CSV roundtrip preserve tags; malformed and duplicate stored labels rejected',()=>{
 const s=C.demoState();expense(s,{tags:['Christmas','Festivities']});const csv=exportTransactionsCSV(s);assert.match(csv,/"tagsJSON"/);
 const blank=structuredClone(s);blank.transactions=[];const restored=previewCSV(csv,blank).state;
 assert.deepEqual(restored.transactions.at(-1).tags,['Christmas','Festivities']);
 let bad=structuredClone(s);bad.transactions.at(-1).tags=['Christmas','christmas'];assert.throws(()=>C.validateState(bad),/duplicate/);
 bad=structuredClone(s);bad.tags=[''];assert.throws(()=>C.validateState(bad),/Tag names/);
});
test('tags list and detail render annual filter, private masking, link transactions and escape labels',()=>{
 const s=C.demoState(),t=expense(s,{tags:['Christmas','<safe>']});
 const navigations=[],opened=[],mock={innerHTML:'',classList:{add(){}},buttons:{},querySelector(sel){if(sel==='[data-tags-back]'||sel==='[data-tag-year]')return this.buttons[sel]??={addEventListener(k,fn){this[k]=fn}};return null},querySelectorAll(sel){if(sel==='[data-tag-tx]'&&this.innerHTML.includes('data-tag-tx'))return [this.buttons.tx??={dataset:{tagTx:t.id}}];if(sel==='[data-tag-key]'&&this.innerHTML.includes('data-tag-key'))return [this.buttons.tag??={dataset:{tagKey:'christmas'}}];return []}};
 const ctx={state:s,date:s.settings.demoDate,privacy:true,navigate:(...a)=>navigations.push(a),openEntry:o=>opened.push(o)};
 renderTags(mock,ctx);assert.match(mock.innerHTML,/All time/);assert.match(mock.innerHTML,/&lt;safe&gt;/);assert.doesNotMatch(mock.innerHTML,/\$100/);
 mock.buttons.tag.onclick();assert.deepEqual(navigations.at(-1),['tags',{tagKey:'christmas',tagYear:'all'}]);
 renderTags(mock,ctx,'christmas','2026');assert.match(mock.innerHTML,/Net spent/);assert.match(mock.innerHTML,/Transactions · 1/);assert.doesNotMatch(mock.innerHTML,/\$100/);
 mock.buttons.tx.onclick();assert.deepEqual(opened.at(-1),{transactionId:t.id});
 mock.buttons['[data-tag-year]'].change({target:{value:'all'}});assert.deepEqual(navigations.at(-1),['tags',{tagKey:'christmas',tagYear:'all'}]);
 mock.buttons['[data-tags-back]'].onclick();assert.deepEqual(navigations.at(-1),['tags',{tagYear:'2026'}]);
 renderTags(mock,ctx);assert.match(mock.innerHTML,/‹ Settings/);
 mock.buttons['[data-tags-back]'].onclick();assert.deepEqual(navigations.at(-1),['settings']);
});
test('split payment with two tags appears once per tag, and favourites retain the chosen labels',async()=>{
 const C=await import('./core.js'),{tagTotals}=await import('./tags.js'),s=C.demoState();
 s.accounts.push({id:'tag-lbp',name:'Cash LBP',currency:'LBP',kind:'cash',opening:5000000});
 const t=C.addTransaction(s,{type:'expense',date:'2026-12-28',currency:'USD',amount:10000,accountId:'cash',categoryId:'groceries',payee:'QA tagged split',tags:['Christmas','Easter'],payments:[{accountId:'cash',amount:6000},{accountId:'tag-lbp',amount:3580000,fx:89500}]});
 const totals=tagTotals(s);for(const tag of ['Christmas','Easter']){const row=totals.find(x=>x.name===tag);assert.equal(row.net,10000);assert.equal(row.transactions.length,1);}
 const f=C.toggleFavourite(s,t.id);assert.deepEqual(C.favouriteTemplate(s,f.id).tags,['Christmas','Easter']);assert.equal(C.validateState(s),true);
});
