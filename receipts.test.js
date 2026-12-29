import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {createStore,exportTransactionsCSV,previewCSV} from './settings.js';
import {prepareReceiptFile} from './entry.js';
const pdf=(bytes=12,name='invoice.pdf')=>{
 const b=Buffer.alloc(bytes,65);Buffer.from('%PDF-1.7\n').copy(b);
 return {name,type:'application/pdf',size:b.length,data:b.toString('base64')};
};
const expense=(s,extra={})=>C.addTransaction(s,{type:'expense',accountId:'bank',currency:'USD',amount:10000,date:s.settings.demoDate,categoryId:'health',payee:'QA clinic',...extra});
const recordMap=()=>{const m=new Map();return{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),m}};
test('optional receipts attach without changing ledger/subcategory or reimbursement values, edit preserves them, delete releases storage',()=>{
 const s=C.demoState(),before=C.derive(s),r=pdf();
 const t=expense(s,{receipts:[r],reimbursementExpectedUSD:8000});
 assert.deepEqual(t.receipts,[r]);assert.equal(C.derive(s).expenses,before.expenses+10000);assert.equal(C.reimbursementClaim(s,t.id).expected,8000);
 C.updateTransaction(s,t.id,{amount:11000});assert.deepEqual(s.transactions.at(-1).receipts,[r]);assert.equal(C.validateState(s),true);
 C.updateTransaction(s,t.id,{receipts:null});assert.equal(s.transactions.at(-1).receipts,undefined);
 C.updateTransaction(s,t.id,{receipts:[r]});C.deleteTransaction(s,t.id);assert.equal(C.checkReceiptBudget(s),0);assert.equal(C.validateState(s),true);
});
test('receipt validation rejects overlarge files, bad signatures, unsupported types, malformed content and paths',()=>{
 const s=C.demoState(),n=s.transactions.length;
 for(const r of [pdf(C.MAX_RECEIPT_BYTES+1),{...pdf(),type:'text/html'},{...pdf(),type:'image/png'},{...pdf(),name:'../bad.pdf'},{...pdf(),size:1000},{...pdf(),data:'invalid!'}]){
   assert.throws(()=>expense(s,{receipts:[r]}),/receipt|Receipt|Attach/);assert.equal(s.transactions.length,n);
 }
 assert.throws(()=>expense(s,{receipts:[pdf(),pdf(),pdf(),pdf()]}),/3 receipts/);
 assert.equal(C.validateState(s),true);
});
test('total receipt cap enforced atomically, including imported data; removal frees capacity',()=>{
 const s=C.demoState(),r=pdf(C.MAX_RECEIPT_BYTES);
 const first=expense(s,{receipts:[r,r]});assert.equal(C.checkReceiptBudget(s),C.MAX_RECEIPT_TOTAL_BYTES);
 const n=s.transactions.length;assert.throws(()=>expense(s,{receipts:[pdf()]}),/storage is full/);assert.equal(s.transactions.length,n);
 const malformed=structuredClone(s);malformed.transactions[0].receipts=[pdf()];
 assert.throws(()=>C.validateState(malformed),/storage is full/);
 C.updateTransaction(s,first.id,{receipts:[r]});assert.doesNotThrow(()=>expense(s,{receipts:[pdf()]}));
 assert.equal(C.validateState(s),true);
});
test('backup and CSV record JSON round-trip exact receipt data',()=>{
 const storage=recordMap(),store=createStore({storage});
 store.enterDemo();const state=store.getState();const t=expense(state,{receipts:[pdf()]});store.save(state);
 const parsed=store.parseBackup(store.backup());assert.deepEqual(parsed.state.transactions.find(x=>x.id===t.id).receipts,t.receipts);
 const restore=structuredClone(state);restore.transactions=restore.transactions.filter(x=>x.id!==t.id);
 const csv=previewCSV(exportTransactionsCSV(state),restore);assert.deepEqual(csv.state.transactions.find(x=>x.id===t.id).receipts,t.receipts);
});
test('a full device storage save leaves the old record intact with a readable message',()=>{
 const storage=recordMap(),store=createStore({storage}),state=store.getState();
 const previous=storage.getItem(store.storageKey('real'));const fail=storage.setItem;
 storage.setItem=(k,v)=>{if(k===store.storageKey('real'))throw Object.assign(Error('Quota exceeded'),{name:'QuotaExceededError'});return fail(k,v)};
 assert.throws(()=>store.save(state),/Device storage is full. Nothing was saved/);
 assert.equal(storage.getItem(store.storageKey('real')),previous);
});
test('file picker prepares a local valid PDF and refuses an HTML masquerade',async()=>{
 const good=pdf(),blob=new Blob([Buffer.from(good.data,'base64')],{type:'application/pdf'});
 Object.defineProperty(blob,'name',{value:'medical invoice.pdf'});
 const r=await prepareReceiptFile(blob);assert.equal(r.name,'medical invoice.pdf');assert.equal(r.data,good.data);
 const html=new Blob(['<script>alert(1)</script>'],{type:'application/pdf'});Object.defineProperty(html,'name',{value:'bad.pdf'});
 await assert.rejects(()=>prepareReceiptFile(html),/Choose a JPEG/);
});
