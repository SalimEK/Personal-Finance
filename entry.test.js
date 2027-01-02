import test from 'node:test';
import assert from 'node:assert/strict';
import {renderEntry,renderAccounts,calculatorAmount,incomeEntryContext,refundEntryContext} from './entry.js';
import {demoState,createState,derive,validateState,accountBalances} from './core.js';
// Minimal DOM fixture exercising the render callbacks and state transitions without browser dependencies.
// Browser-native form semantics and visuals are tested separately on the preview.
const unesc=s=>s.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
const attr=(s,k)=>{const r=s.match(new RegExp('(?:^|\\s)'+k+'="([^"]*)"'));return r?unesc(r[1]):'';};
class Node {
 constructor(value='',type=''){this.value=value;this.type=type;this.checked=false;this.hidden=false;this.dataset={};}
 addEventListener(k,fn){this['on'+k]=fn;}
 click(){this.onclick?.({preventDefault(){}});}
 scrollIntoView(){}
 focus(){}
 dispatchEvent(e){this['on'+e.type]?.(e)}
}
class Root {
 set innerHTML(html){this.html=html;this.form=null;this.buttons={};this.controls={};if(html.includes('<form ')){
 const form=new Node(), es=[];form.elements=es;es.namedItem=name=>this.controls[name];form.reportValidity=()=>true;
 for(const m of html.matchAll(/<input\b([^>]+)>/g)){
   const a=m[1],name=attr(a,'name');if(name){const n=new Node(attr(a,'value'),attr(a,'type'));n.name=name;n.checked=/\bchecked\b/.test(a);this.controls[name]=n;es.push(n);form[name]=n;}
 }
 for(const m of html.matchAll(/<select\b([^>]+)>([\s\S]*?)<\/select>/g)){
   const name=attr(m[1],'name');const opts=[...m[2].matchAll(/<option\b([^>]*)>/g)];const chosen=opts.find(x=>/\bselected\b/.test(x[1]))||opts[0];const n=new Node(chosen?attr(chosen[1],'value'):'','select');n.name=name;this.controls[name]=n;es.push(n);form[name]=n;
 }
 for(const m of html.matchAll(/<textarea\b([^>]+)>([\s\S]*?)<\/textarea>/g)){
 const name=attr(m[1],'name'),n=new Node(unesc(m[2]),'textarea');n.name=name;this.controls[name]=n;form[name]=n;es.push(n);}
 if(form.color){form.color=this.controls.color=[...es].reverse().find(x=>x.name==='color'&&x.checked)||form.color;}
 this.form=form;
 }
 this.err=new Node();this.err.hidden=true;
 const dnames=['entry-back','reveal-entry','link-existing','unlink-bill','refund','reimbursement','split-toggle','split-add','split-total','duplicate','favourite-entry','payee-picker','sub-manager','entry-history','calc-currency','entry-recurrence','save-another','delete','create-account','new-account','edit-account','account-expense','account-transfer','account-adjustment','account-verify','verification-preview','verification-count','verify-submit','save-checks','review-add','reimburse-full','reconcile-preview','change-preview','change-calculate','fee-preview','income-category-new','income-subcategory-new','payment-add','payment-total','tag-add','archive-account','restore-account','delete-account','account-fx'];
 for(const name of dnames){if(html.includes('data-'+name))this.buttons['[data-'+name+']']=new Node();}
 for(const m of html.matchAll(/data-(kind|recent|account|tx|calc-key|sub-chip|ledger-group|split-fill|payment-fill|payment-remove|tag-pick|tag-remove)="([^"]+)"/g)){const n=new Node();n.dataset[m[1].replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=unesc(m[2]);(this.buttons['[data-'+m[1]+']']??=[]).push(n);}
 }
 append(d){this.dialog=d;}
 get innerHTML(){return this.html;}
 querySelector(s){if(s==='form')return this.form;if(s==='.pf-entry-error'||s==='[data-transaction-error]')return this.err;if(s.startsWith('[name='))return this.controls[s.slice(6,-1)];const n=this.buttons[s];return Array.isArray(n)?n[0]:n||null;}
 querySelectorAll(s){const n=this.buttons[s];return Array.isArray(n)?n:n?[n]:[];}
 set(name,value){this.controls[name].value=value;}
 submit(submitter){this.form.onsubmit({preventDefault(){},submitter});if(!this.err.hidden)throw Error(this.err.textContent);}
}
function harness(state){const root=new Root();const ctx={state,date:state.settings.demoDate||'2026-12-28',privacy:false,onChange(next){validateState(next);ctx.state=next;},onListChange(next){validateState(next);ctx.state=next;},navigate(){},openEntry(){},closeEntry(){}};return{root,ctx,get state(){return ctx.state;}}}
test('entry callback saves expense and restores correct budget totals',()=>{const h=harness(demoState());renderEntry(h.root,h.ctx,{type:'expense'});h.root.set('amount','25.50');h.root.set('payee','Test shop');h.root.set('categoryId','groceries');h.root.submit();assert.equal(h.state.transactions.at(-1).amount,2550);assert.equal(derive(h.state).expenses,114750);});
test('transfer callback posts principal without changing total expense',()=>{const h=harness(demoState());renderEntry(h.root,h.ctx,{type:'transfer',accountId:'bank'});h.root.set('toAccountId','wallet');h.root.controls.toAccountId.onchange();h.root.set('amount','25');h.root.submit();assert.equal(h.state.transactions.at(-1).type,'transfer');assert.equal(derive(h.state).expenses,112200);assert.equal(accountBalances(h.state).find(a=>a.id==='wallet').balance,15100);});
test('bill payment posts once and removes reservation',()=>{const h=harness(demoState());const before=derive(h.state);renderEntry(h.root,h.ctx,{occurrenceId:'internet@2027-01-02'});assert.match(h.root.innerHTML,/Actual payment date/);h.root.submit();const after=derive(h.state);assert.equal(after.remainingBills,before.remainingBills-4500);assert.equal(after.expenses,before.expenses+4500);assert.equal(after.available,before.available);});
test('actual foreign currency and native debit are independently preserved',()=>{const h=harness(demoState());renderEntry(h.root,h.ctx,{type:'expense'});h.root.set('currency','LBP');h.root.controls.currency.onchange();h.root.set('amount','895000');h.root.set('accountAmount','11');h.root.set('fx','89500');h.root.set('payee','Demo vendor');h.root.set('categoryId','groceries');h.root.submit();const t=h.state.transactions.at(-1);assert.equal(t.amount,895000);assert.equal(t.currency,'LBP');assert.equal(t.usdMinor,1000);assert.equal(t.accountAmount,1100);assert.equal(t.fx,'89500');});
test('linked refund reduces expense and preserves original association',()=>{const h=harness(demoState());renderEntry(h.root,h.ctx,{type:'refund',refundOf:'current-0'});h.root.set('amount','5');h.root.submit();const t=h.state.transactions.at(-1);assert.equal(t.refundOf,'current-0');assert.equal(derive(h.state).expenses,111700);});
test('empty accounts can be created with no initial income',()=>{const h=harness(createState());renderAccounts(h.root,h.ctx);h.root.querySelector('[data-new-account]').click();h.root.set('name','My wallet');h.root.set('opening','100');h.root.submit();assert.equal(h.state.accounts.length,1);assert.equal(h.state.accounts[0].opening,10000);assert.equal(derive(h.state,h.ctx.date).income,0);});
test('internal savings transfer removes savings contribution checkbox even for legacy records',()=>{
 const h=harness(demoState());renderEntry(h.root,h.ctx,{type:'transfer',accountId:'savings'});
 h.root.set('toAccountId','reserve');h.root.controls.toAccountId.onchange();
 assert.equal(h.root.controls.savingsContribution,undefined);h.root.set('amount','100');h.root.submit();
 assert.equal(h.state.transactions.at(-1).savingsContribution,false);
});
test('removed payee no longer appears in autocomplete or recent shortcuts but stays in history',async()=>{
 const {deletePayee}=await import('./settings.js');const h=harness(demoState());const label='Demo supermarket';
 deletePayee(h.state,label);renderEntry(h.root,h.ctx,{type:'expense'});
 assert.doesNotMatch(h.root.innerHTML,/option value="Demo supermarket"|data-recent="Demo supermarket"/);
 assert.ok(h.state.transactions.some(t=>t.payee===label));
});
test('new, edit and delete expense callbacks reconcile the ledger',()=>{
 const h=harness(demoState()),before=derive(h.state).expenses;
 renderEntry(h.root,h.ctx,{type:'expense',accountId:'bank'});h.root.set('amount','11.25');h.root.set('payee','Audit vendor');h.root.set('categoryId','groceries');h.root.submit();
 const id=h.state.transactions.at(-1).id;assert.equal(derive(h.state).expenses,before+1125);
 renderEntry(h.root,h.ctx,{transactionId:id});h.root.set('amount','12.75');h.root.submit();assert.equal(derive(h.state).expenses,before+1275);
 globalThis.window={confirm:()=>true};
 try{renderEntry(h.root,h.ctx,{transactionId:id});h.root.querySelector('[data-delete]').click();assert.equal(derive(h.state).expenses,before);assert.ok(!h.state.transactions.some(t=>t.id===id))}finally{delete globalThis.window}
});

test('verify existing expense via visible selection does not post twice; unlink keeps debit',async()=>{
 const C=await import('./core.js');const s=demoState();
 const e=C.addTransaction(s,{type:'expense',accountId:'bank',currency:'USD',amount:4500,date:'2026-12-28',categoryId:'bills',payee:'Internet'});
 const h=harness(s),before=C.derive(s),n=s.transactions.length;
 globalThis.window={confirm:()=>true};
 try{
  renderEntry(h.root,h.ctx,{occurrenceId:'internet@2027-01-02'});
  assert.match(h.root.innerHTML,/Use existing expense/);h.root.set('existingExpense',e.id);h.root.querySelector('[data-link-existing]').click();
  assert.equal(h.state.transactions.length,n);assert.equal(C.derive(h.state).expenses,before.expenses);
  assert.equal(C.derive(h.state).remainingBills,before.remainingBills-4500);
  assert.equal(h.state.transactions.find(t=>t.id===e.id).occurrenceId,'internet@2027-01-02');
  renderEntry(h.root,h.ctx,{transactionId:e.id});h.root.querySelector('[data-unlink-bill]').click();
  assert.equal(h.state.transactions.length,n);assert.equal(C.derive(h.state).remainingBills,before.remainingBills);
 }finally{delete globalThis.window}
});
test('declined add-to-bill offer leaves it pending and warns on new posting',async()=>{
 const C=await import('./core.js');const s=demoState();const h=harness(s);const n=s.transactions.length;
 globalThis.window={confirm:message=>message.includes('Save anyway?')};
 try{
  renderEntry(h.root,h.ctx,{type:'expense',accountId:'bank'});h.root.set('amount','45');h.root.set('payee','Internet');h.root.set('categoryId','bills');h.root.submit();
  assert.equal(h.state.transactions.length,n+1);
  // Use a due-date/account match with the actual bill details from the fixture.
  const o=C.occurrences(h.state,'2026-12-28','2027-01-05').find(o=>o.id==='internet@2027-01-02');
  const e=h.state.transactions.at(-1);C.updateTransaction(h.state,e.id,{payee:o.payee, accountId:o.accountId,categoryId:o.categoryId,subcategory:o.subcategory||''});
  renderEntry(h.root,h.ctx,{occurrenceId:o.id});assert.match(h.root.innerHTML,/Likely match/);h.root.submit();
  assert.equal(h.state.transactions.length,n+1);
  h.root.set('existingExpense',e.id);globalThis.window.confirm=()=>true;h.root.querySelector('[data-link-existing]').click();assert.equal(h.state.transactions.length,n+1);
 }finally{delete globalThis.window}
});

test('accepting exact bill match on Add posts once and clears the reservation immediately',async()=>{
 const C=await import('./core.js');const h=harness(demoState());const n=h.state.transactions.length;
 const o=C.occurrences(h.state,'2026-12-28','2027-01-05').find(o=>o.id==='internet@2027-01-02');
 const before=C.derive(h.state);
 let confirms=0;globalThis.window={confirm:()=>{confirms++;return true}};
 try{
  renderEntry(h.root,h.ctx,{type:'expense',accountId:o.accountId,categoryId:o.categoryId,subcategory:o.subcategory});
  h.root.set('amount','45');h.root.set('payee',o.payee);h.root.submit();
  assert.equal(confirms,1);assert.equal(h.state.transactions.length,n+1);
  assert.equal(h.state.transactions.at(-1).occurrenceId,o.id);
  assert.equal(C.derive(h.state).available,before.available);
 }finally{delete globalThis.window}
});

test('private entry hides recorded amounts until explicit reveal, without changing records',()=>{
 const h=harness(demoState());h.ctx.privacy=true;const before=JSON.stringify(h.state);
 renderEntry(h.root,h.ctx,{transactionId:'current-0'});
 assert.match(h.root.innerHTML,/Reveal amounts to edit/);assert.equal(h.root.form,null);
 h.root.querySelector('[data-reveal-entry]').click();
 assert.match(h.root.innerHTML,/Edit expense/);assert.ok(h.root.form);
 assert.equal(JSON.stringify(h.state),before);
 renderEntry(h.root,h.ctx,{occurrenceId:'internet@2027-01-02'});
 assert.equal(h.root.form,null);assert.match(h.root.innerHTML,/Reveal amounts to edit/);
 renderEntry(h.root,h.ctx,{type:'expense'});assert.ok(h.root.form);
});

test('first expense entry can mark reimbursable and later credit different account once',async()=>{
 const C=await import('./core.js'),h=harness(demoState()),before=Object.fromEntries(accountBalances(h.state).map(a=>[a.id,a.balance]));
 renderEntry(h.root,h.ctx,{type:'expense',categoryId:'health',accountId:'cash'});
 assert.equal(h.root.controls.categoryId.value,'health');assert.equal(h.root.controls.reimbursementExpected.value,'');
 h.root.set('amount','100');h.root.set('date','2026-11-28');h.root.set('payee','QA doctor');h.root.set('subcategory','Doctor');
 h.root.controls.amount.dispatchEvent({type:'input'});h.root.querySelector('[data-reimburse-full]').click();assert.equal(h.root.controls.reimbursementExpected.value,'100');assert.equal(h.root.controls.amount.value,'100');h.root.set('reimbursementExpected','80');
 h.root.submit();const expense=h.state.transactions.at(-1);assert.equal(expense.reimbursementExpectedUSD,8000);assert.equal(C.reimbursementClaim(h.state,expense.id).outstanding,8000);
 renderEntry(h.root,h.ctx,{type:'refund',refundOf:expense.id,reimbursement:true});assert.match(h.root.innerHTML,/Record reimbursement/);assert.equal(h.root.controls.accountId.value,C.defaultAccount(h.state).id);assert.equal(h.root.controls.payee.value,'');
 h.root.set('accountId','bank');h.root.controls.accountId.onchange();h.root.set('amount','60');h.root.set('payee','QA insurance');h.root.submit();
 const credit=h.state.transactions.at(-1);assert.equal(credit.reimbursement,true);assert.equal(credit.refundOf,expense.id);assert.equal(credit.categoryId,'health');assert.equal(credit.subcategory,'Doctor');
 const after=Object.fromEntries(accountBalances(h.state).map(a=>[a.id,a.balance]));assert.equal(after.cash,before.cash-10000);assert.equal(after.bank,before.bank+6000);assert.equal(C.reimbursementClaim(h.state,expense.id).outstanding,2000);
 renderEntry(h.root,h.ctx,{transactionId:expense.id});assert.match(h.root.innerHTML,/Linked reimbursements/);assert.match(h.root.innerHTML,/Record reimbursement/);
 h.root.set('reimbursementExpected','60');h.root.submit();assert.equal(C.reimbursementClaim(h.state,expense.id).outstanding,0);
});

test('split entry and editing existing expense use one account debit and exact allocation rows',async()=>{
 const C=await import('./core.js'),h=harness(demoState()),before=C.accountBalances(h.state).find(a=>a.id==='cash').balance,n=h.state.transactions.length;
 h.state.settings.defaultAccountId='cash';
 renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries'});assert.equal(h.root.controls.accountId.value,'cash');assert.equal(h.root.controls.categoryId.value,'groceries');
 h.root.set('amount','100');h.root.set('payee','QA shop');h.root.querySelector('[data-split-toggle]').click();assert.match(h.root.innerHTML,/Split allocations/);
 h.root.set('splitAmount0','70');h.root.set('splitCategory1','home');h.root.controls.splitCategory1.onchange();h.root.set('splitSubcategory1','Maintenance');h.root.set('splitAmount1','30');
 h.root.submit();let t=h.state.transactions.at(-1);assert.equal(h.state.transactions.length,n+1);assert.equal(t.allocations[1].amount,3000);assert.equal(C.accountBalances(h.state).find(a=>a.id==='cash').balance,before-10000);
 renderEntry(h.root,h.ctx,{transactionId:t.id});h.root.set('splitAmount0','60');h.root.set('splitAmount1','40');h.root.submit();t=h.state.transactions.at(-1);assert.equal(t.allocations[1].amount,4000);assert.equal(C.accountBalances(h.state).find(a=>a.id==='cash').balance,before-10000);
});
test('remaining category allocation fills exactly the unallocated amount across two or more rows',async()=>{
 const C=await import('./core.js'),h=harness(demoState()),n=h.state.transactions.length;
 renderEntry(h.root,h.ctx,{type:'expense',accountId:'cash',categoryId:'groceries'});
 h.root.set('amount','100');h.root.querySelector('[data-split-toggle]').click();
 h.root.set('splitAmount0','40');h.root.set('splitCategory1','home');h.root.controls.splitCategory1.onchange();
 h.root.querySelector('[data-split-fill]').click();assert.equal(h.root.controls.splitAmount1.value,'60');
 h.root.set('splitAmount1','25');h.root.querySelector('[data-split-add]').click();
 h.root.set('splitCategory2','health');h.root.controls.splitCategory2.onchange();
 assert.deepEqual(h.root.querySelectorAll('[data-split-fill]').map(b=>b.dataset.splitFill),['2']);
 h.root.querySelectorAll('[data-split-fill]').find(b=>b.dataset.splitFill==='2').click();
 assert.equal(h.root.controls.splitAmount2.value,'35');
 h.root.set('splitAmount0','45.17');h.root.querySelectorAll('[data-split-fill]').find(b=>b.dataset.splitFill==='2').click();
 assert.equal(h.root.controls.splitAmount2.value,'29.83');
 h.root.submit();assert.equal(h.state.transactions.length,n+1);assert.deepEqual(h.state.transactions.at(-1).allocations.map(a=>a.amount),[4517,2500,2983]);
});
test('split return form has original categories and receives only actual allocated amount',async()=>{
 const C=await import('./core.js'),h=harness(demoState());
 const t=C.addTransaction(h.state,{type:'expense',date:'2026-12-28',currency:'USD',accountId:'cash',categoryId:'groceries',amount:10000,payee:'QA shop',allocations:[{categoryId:'groceries',amount:7000},{categoryId:'home',subcategory:'Maintenance',amount:3000}]});
 renderEntry(h.root,h.ctx,{type:'refund',refundOf:t.id,reimbursement:true});assert.match(h.root.innerHTML,/Allocate the actual receipt/);
 h.root.set('accountId','bank');h.root.controls.accountId.onchange();h.root.set('payee','QA insurer');h.root.set('amount','30');h.root.set('splitAmount1','30');h.root.submit();
 const r=h.state.transactions.at(-1);assert.equal(r.reimbursement,true);assert.equal(r.categoryId,'home');assert.equal(r.subcategory,'Maintenance');assert.equal(r.amount,3000);assert.equal(r.refundOf,t.id);assert.equal(r.allocations,undefined);assert.equal(C.validateState(h.state),true);
});
test('continuous entry and use as new transaction never duplicate linked status or amount history',async()=>{
 const C=await import('./core.js'),h=harness(demoState());let opened=null;h.ctx.openEntry=opts=>{opened=opts};
 h.state.settings.defaultAccountId='cash';renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries'});h.root.set('amount','25');h.root.set('payee','QA shop');h.root.submit({dataset:{saveAnother:''}});assert.deepEqual(opened,{type:'expense',categoryId:'groceries'});
 const t=h.state.transactions.at(-1);renderEntry(h.root,h.ctx,{transactionId:t.id});h.root.querySelector('[data-duplicate]').click();assert.equal(opened.duplicateFrom,t.id);
 C.updateTransaction(h.state,t.id,{reimbursementExpectedUSD:1000});renderEntry(h.root,h.ctx,{duplicateFrom:t.id,revealPrivate:true});
 assert.equal(h.root.controls.amount.value,'25');assert.equal(h.root.controls.payee.value,'QA shop');assert.equal(h.root.controls.date.value,'2026-12-28');assert.equal(h.root.controls.reimbursementExpected.value,'');
 h.root.set('amount','30');h.root.submit();const r=h.state.transactions.at(-1);assert.notEqual(r.id,t.id);assert.equal(r.amount,3000);assert.equal(r.reimbursementExpectedUSD,undefined);assert.equal(r.accountId,'cash');
});
test('smart payee prioritizes selected category and does not change default account or chosen subcategory',async()=>{
 const C=await import('./core.js'),h=harness(demoState());h.state.settings.defaultAccountId='cash';
 C.addTransaction(h.state,{date:'2026-12-28',type:'expense',accountId:'bank',currency:'USD',amount:1000,categoryId:'home',subcategory:'Maintenance',payee:'QA home payee'});
 renderEntry(h.root,h.ctx,{type:'expense',categoryId:'home'});const recent=h.root.querySelectorAll('[data-recent]').find(b=>b.dataset.recent==='QA home payee');assert.ok(recent);recent.click();assert.equal(h.root.controls.subcategory.value,'Maintenance');assert.equal(h.root.controls.accountId.value,'cash');assert.equal(h.root.controls.categoryId.value,'home');
 h.root.set('subcategory','Rent');h.root.querySelectorAll('[data-recent]').find(b=>b.dataset.recent==='QA home payee').click();assert.equal(h.root.controls.subcategory.value,'Rent');assert.match(h.root.innerHTML,/data-payee-picker/);
});

test('calculator evaluates only arithmetic, exact rounded currency values, rejects bad input',()=>{
 assert.equal(calculatorAmount('12.35+7.65','USD'),'20');
 assert.equal(calculatorAmount('10÷3','USD'),'3.33');
 assert.equal(calculatorAmount('7÷2','LBP'),'4');
 assert.equal(calculatorAmount('2+3×4','USD'),'14');
 assert.throws(()=>calculatorAmount('2−3','USD'),/negative/);
 assert.throws(()=>calculatorAmount('1÷0','USD'),/zero/);
 assert.throws(()=>calculatorAmount('5+','USD'),/Complete/);
 assert.throws(()=>calculatorAmount('2;alert(1)','USD'));
 assert.throws(()=>calculatorAmount('999999999999999999×9','USD'),/large/);
});
test('calculator-first category click offers actual keys and selects small subcategory without resetting amount, saves computed amount',()=>{
 const h=harness(demoState());renderEntry(h.root,h.ctx,{type:'expense',categoryId:'home'});
 const key=k=>h.root.querySelectorAll('[data-calc-key]').find(n=>n.dataset.calcKey===k).click();
 for(const k of ['2','0','+','4','.','5','='])key(k);
 assert.equal(h.root.controls.amount.value,'24.50');
 const chip=h.root.querySelectorAll('[data-sub-chip]').find(n=>n.dataset.subChip==='Maintenance');
 assert.ok(chip);chip.click();
 assert.equal(h.root.controls.amount.value,'24.50');assert.equal(h.root.controls.subcategory.value,'Maintenance');
 h.root.set('payee','Test calc');h.root.submit();assert.equal(h.state.transactions.at(-1).amount,2450);assert.equal(h.state.transactions.at(-1).subcategory,'Maintenance');
});
class DialogFixture extends Node {
 constructor(){super();this.nodes=new Map();this.open=false}
 setAttribute(){}
 set innerHTML(s){this.html=s;this.nodes.clear()}
 get innerHTML(){return this.html}
 querySelector(q){if(!this.nodes.has(q))this.nodes.set(q,new Node());return this.nodes.get(q)}
 showModal(){this.open=true}
 close(){this.open=false}
 remove(){this.removed=true}
 selectList(name){this.querySelector('[data-list-items]').onclick({target:{closest:()=>({dataset:{listItem:name}})}})}
}
test('inline custom subcategory add, edit, delete persist list without losing expense draft or deleting historical records',async()=>{
 const C=await import('./core.js');const h=harness(demoState()),before=h.state.transactions.length;
 globalThis.document={createElement:()=>new DialogFixture()};globalThis.window={confirm:()=>true};
 try{
  renderEntry(h.root,h.ctx,{type:'expense',categoryId:'home'});h.root.set('amount','53.75');h.root.set('payee','Draft shop');
  h.root.querySelector('[data-sub-manager]').click();let d=h.root.dialog;d.querySelector('[data-list-name]').value='QA Garden';d.querySelector('[data-list-save]').click();
  assert.ok(h.state.categories.find(x=>x.id==='home').subcategories.includes('QA Garden'));
  assert.equal(h.root.controls.subcategory.value,'QA Garden');assert.equal(h.root.controls.amount.value,'53.75');assert.equal(h.root.controls.payee.value,'Draft shop');assert.equal(h.state.transactions.length,before);
  h.root.submit();const tx=h.state.transactions.at(-1);
  renderEntry(h.root,h.ctx,{transactionId:tx.id});h.root.set('amount','54.75');
  h.root.querySelector('[data-sub-manager]').click();d=h.root.dialog;d.selectList('QA Garden');d.querySelector('[data-list-name]').value='QA Garden renamed';d.querySelector('[data-list-save]').click();
  assert.equal(h.state.transactions.find(t=>t.id===tx.id).subcategory,'QA Garden renamed');assert.equal(h.root.controls.subcategory.value,'QA Garden renamed');assert.equal(h.root.controls.amount.value,'54.75');assert.equal(h.state.transactions.find(t=>t.id===tx.id).amount,5375);
  h.root.querySelector('[data-sub-manager]').click();d=h.root.dialog;d.selectList('Rent');assert.equal(d.querySelector('[data-list-remove]').hidden,true);d.selectList('QA Garden renamed');d.querySelector('[data-list-remove]').click();
  assert.equal(h.state.transactions.length,before+1);assert.equal(h.state.transactions.find(t=>t.id===tx.id).categoryId,'home');assert.equal(h.state.transactions.find(t=>t.id===tx.id).subcategory,undefined);assert.equal(h.root.controls.amount.value,'54.75');
  assert.equal(C.validateState(h.state),true);
 }finally{delete globalThis.document;delete globalThis.window}
});
test('dedicated payee manager renames and removes suggestions, preserves historical name and draft amount',()=>{
 const h=harness(demoState());
 globalThis.document={createElement:()=>new DialogFixture()};globalThis.window={confirm:()=>true};
 try{
  const before=h.state.transactions.length;renderEntry(h.root,h.ctx,{categoryId:'home'});h.root.set('amount','33');
  const open=()=>{h.root.querySelector('[data-payee-picker]').click();h.root.dialog.querySelector('[data-payee-manage]').click();return h.root.dialog};
  let d=open();d.querySelector('[data-list-name]').value='QA Payee';d.querySelector('[data-list-save]').click();assert.ok(h.state.payees.includes('QA Payee'));assert.equal(h.root.controls.payee.value,'QA Payee');assert.equal(h.root.controls.amount.value,'33');h.root.submit();
  const tx=h.state.transactions.at(-1);renderEntry(h.root,h.ctx,{transactionId:tx.id});h.root.set('amount','34');d=open();d.selectList('QA Payee');d.querySelector('[data-list-name]').value='QA Payee renamed';d.querySelector('[data-list-save]').click();assert.equal(h.root.controls.payee.value,'QA Payee renamed');assert.equal(h.state.transactions.find(t=>t.id===tx.id).payee,'QA Payee renamed');assert.equal(h.root.controls.amount.value,'34');assert.equal(h.state.transactions.length,before+1);
  d=open();d.selectList('QA Payee renamed');d.querySelector('[data-list-remove]').click();assert.ok(!h.state.payees.includes('QA Payee renamed'));assert.equal(h.state.transactions.find(t=>t.id===tx.id).payee,'QA Payee renamed');assert.equal(h.state.transactions.length,before+1);
 }finally{delete globalThis.document;delete globalThis.window}
});

test('closing account requires zero actual balance and preserves history',async()=>{
 const C=await import('./core.js'),s=createState();
 const a={id:'oldcash',name:'Old cash',kind:'cash',currency:'USD',opening:10000,icon:'cash',color:'#426590',includeInSpendable:true},b={...a,id:'othercash',name:'Other cash',opening:0};
 s.accounts.push(a,b);
 const h=harness(s);globalThis.window={confirm:()=>true};
 try{
  renderAccounts(h.root,h.ctx,a.id);h.root.querySelector('[data-edit-account]').click();assert.match(h.root.innerHTML,/Close account/);
  h.root.querySelector('[data-archive-account]').click();assert.match(h.root.err.textContent,/Settle the remaining/);assert.equal(h.state.accounts[0].archived,undefined);
  C.addTransaction(s,{type:'transfer',date:h.ctx.date,amount:10000,currency:'USD',fx:1,accountId:a.id,toAccountId:b.id,toAmount:10000});
  renderAccounts(h.root,h.ctx,a.id);h.root.querySelector('[data-edit-account]').click();h.root.querySelector('[data-archive-account]').click();
  assert.equal(h.state.accounts[0].archived,true);assert.equal(h.state.transactions.length,1);
  renderAccounts(h.root,h.ctx);assert.match(h.root.innerHTML,/Closed accounts/);
  renderAccounts(h.root,h.ctx,a.id);assert.equal(h.root.querySelector('[data-account-expense]'),null);
  h.root.querySelector('[data-edit-account]').click();assert.match(h.root.innerHTML,/Reopen account/);h.root.querySelector('[data-restore-account]').click();assert.equal(h.state.accounts[0].archived,false);
 }finally{delete globalThis.window}
});
test('exclude from available to spend uses unchecked by default and inverse durable setting',()=>{
 const h=harness(createState());renderAccounts(h.root,h.ctx);h.root.querySelector('[data-new-account]').click();
 assert.match(h.root.innerHTML,/Exclude from Available to spend/);assert.equal(h.root.controls.excludeFromSpendable.checked,false);
 h.root.set('name','Spare money');h.root.set('opening','100');h.root.controls.excludeFromSpendable.checked=true;h.root.submit();
 const a=h.state.accounts[0];assert.equal(a.includeInSpendable,false);assert.equal(accountBalances(h.state,h.ctx.date)[0].balance,10000);
 renderAccounts(h.root,h.ctx,a.id);h.root.querySelector('[data-edit-account]').click();assert.equal(h.root.controls.excludeFromSpendable.checked,true);h.root.controls.excludeFromSpendable.checked=false;h.root.submit();assert.equal(h.state.accounts[0].includeInSpendable,true);
});

test('net worth includes excluded balances and liabilities, flags missing FX',async()=>{
 const C=await import('./core.js'),s=createState();s.accounts.push(
  {id:'a',name:'Bank USD',currency:'USD',opening:10000},
  {id:'b',name:'Saved USD',currency:'USD',opening:40000,kind:'savings',includeInSpendable:false},
  {id:'c',name:'Credit',currency:'USD',opening:-5000},
  {id:'d',name:'Cash LBP',currency:'LBP',opening:895000,fx:'89500'});
 let n=C.accountNetWorth(s,'2026-12-28');assert.deepEqual(n,{assets:51000,liabilities:5000,netWorth:46000,unvalued:[],complete:true});
 delete s.accounts[3].fx;n=C.accountNetWorth(s,'2026-12-28');assert.equal(n.complete,false);assert.deepEqual(n.unvalued,['d']);
});
test('running balance follows transaction dates, preserves transfer directions and same-day order',async()=>{
 const C=await import('./core.js'),s=createState();s.accounts.push({id:'a',name:'Bank',currency:'USD',opening:10000},{id:'b',name:'Cash',currency:'USD',opening:0});
 C.addTransaction(s,{type:'transfer',id:'t1',date:'2026-12-28',accountId:'a',toAccountId:'b',amount:2000,toAmount:2000,currency:'USD'});
 C.addTransaction(s,{type:'income',id:'t2',date:'2026-12-27',accountId:'a',amount:5000,currency:'USD',payee:'Employer'});
 C.addTransaction(s,{type:'expense',id:'t3',date:'2026-12-28',accountId:'a',amount:1000,currency:'USD',categoryId:'home',payee:'Test'});
 assert.deepEqual(C.accountLedger(s,'a','2026-12-28').map(r=>[r.transaction.id,r.delta,r.balance]),[['t2',5000,15000],['t1',-2000,13000],['t3',-1000,12000]]);
 assert.deepEqual(C.accountLedger(s,'b','2026-12-28').map(r=>r.delta),[2000]);
 const h=harness(s);renderAccounts(h.root,h.ctx,'a');assert.match(h.root.innerHTML,/Balance \$120.00/);assert.match(h.root.innerHTML,/To Cash/);
 h.root.querySelectorAll('[data-ledger-group]').find(b=>b.dataset.ledgerGroup==='month').click();assert.match(h.root.innerHTML,/December 2026/);
});
test('reconcile actual target posts difference only, allows negative balances, and is excluded from income and spending',async()=>{
 const C=await import('./core.js'),s=createState();s.accounts.push({id:'a',name:'Bank',kind:'checking',currency:'USD',opening:10000,includeInSpendable:true});
 const h=harness(s);renderAccounts(h.root,h.ctx,'a');h.root.querySelector('[data-account-adjustment]').click();assert.match(h.root.innerHTML,/Actual current balance/);h.root.set('actualBalance','85.50');h.root.set('adjustNote','Counted actual balance');h.root.submit();
 assert.equal(h.state.transactions.length,1);assert.equal(h.state.transactions[0].amount,1450);assert.equal(h.state.transactions[0].direction,'decrease');assert.equal(C.accountBalances(h.state,h.ctx.date)[0].balance,8550);assert.equal(C.derive(h.state,h.ctx.date).expenses,0);assert.equal(C.derive(h.state,h.ctx.date).income,0);
 renderAccounts(h.root,h.ctx,'a');h.root.querySelector('[data-account-adjustment]').click();h.root.set('actualBalance','85.50');h.root.submit();assert.equal(h.state.transactions.length,1);
 renderAccounts(h.root,h.ctx,'a');h.root.querySelector('[data-account-adjustment]').click();h.root.set('actualBalance','-10');h.root.submit();assert.equal(C.accountBalances(h.state,h.ctx.date)[0].balance,-1000);
});
test('Cash LBP reconciliation uses native balance difference and saved rate, not income',async()=>{
 const C=await import('./core.js'),s=createState();s.accounts.push({id:'lbp',name:'Cash LBP',kind:'cash',currency:'LBP',opening:4000000,fx:'89500'});
 const h=harness(s);renderAccounts(h.root,h.ctx,'lbp');h.root.querySelector('[data-account-adjustment]').click();
 assert.equal(h.root.controls.adjustFx.value,'89500');h.root.set('actualBalance','4,235,000');h.root.set('adjustNote','Change received in LBP');h.root.submit();
 assert.equal(h.state.transactions[0].amount,235000);assert.equal(h.state.transactions[0].direction,'increase');assert.equal(C.accountBalances(h.state,h.ctx.date)[0].balance,4235000);
 assert.equal(C.derive(h.state,h.ctx.date).income,0);assert.equal(C.derive(h.state,h.ctx.date).expenses,0);
});
test('digital wallet type and account notes persist, without changing balances',()=>{
 const h=harness(createState());renderAccounts(h.root,h.ctx);h.root.querySelector('[data-new-account]').click();h.root.set('name','Digital wallet');h.root.set('accountNote','Optional reference');h.root.set('kind','digital');h.root.set('opening','5.30');h.root.submit();
 assert.equal(h.state.accounts[0].kind,'digital');assert.equal(h.state.accounts[0].note,'Optional reference');renderAccounts(h.root,h.ctx,h.state.accounts[0].id);assert.match(h.root.innerHTML,/Digital wallet · USD/);assert.match(h.root.innerHTML,/Optional reference/);
});

test('USD tender with LBP change posts one expense and both actual balances; edits and deletes atomically',async()=>{
 const C=await import('./core.js'),s=createState();s.accounts.push({id:'usd',name:'Cash USD',kind:'cash',currency:'USD',opening:10000},{id:'lbp',name:'Cash LBP',kind:'cash',currency:'LBP',opening:0,fx:'89500'});
 const h=harness(s);renderEntry(h.root,h.ctx,{type:'expense',accountId:'usd',categoryId:'home'});h.root.set('amount','14');h.root.set('payee','Test shop');
 h.root.controls.cashChange.checked=true;h.root.controls.cashChange.onchange();
 assert.equal(h.root.controls.changeAccountId.value,'lbp');h.root.set('changeTender','20');h.root.set('changeReceived','537000');h.root.submit();
 assert.equal(h.state.transactions.length,1);
 let t=h.state.transactions[0];assert.equal(t.amount,1400);assert.equal(t.accountAmount,2000);assert.equal(t.cashChange.fx,'89500');
 assert.equal(C.derive(h.state,h.ctx.date).expenses,1400);assert.equal(C.derive(h.state,h.ctx.date).income,0);
 assert.deepEqual(C.accountBalances(h.state,h.ctx.date).map(a=>a.balance),[8000,537000]);
 assert.deepEqual(C.accountLedger(h.state,'lbp',h.ctx.date).map(r=>r.delta),[537000]);
 renderEntry(h.root,h.ctx,{transactionId:t.id});h.root.set('amount','16');h.root.set('changeTender','20');h.root.set('changeReceived','358000');h.root.submit();
 t=h.state.transactions[0];assert.equal(t.amount,1600);assert.equal(t.cashChange.fx,'89500');assert.deepEqual(C.accountBalances(h.state,h.ctx.date).map(a=>a.balance),[8000,358000]);
 renderEntry(h.root,h.ctx,{transactionId:t.id});h.root.controls.cashChange.checked=false;h.root.controls.cashChange.onchange();h.root.submit();assert.equal(h.state.transactions[0].cashChange,undefined);assert.deepEqual(C.accountBalances(h.state,h.ctx.date).map(a=>a.balance),[8400,0]);
 C.deleteTransaction(h.state,t.id);assert.deepEqual(C.accountBalances(h.state,h.ctx.date).map(a=>a.balance),[10000,0]);
});
test('cash change rejects nonpositive change and invalid tender; historical receipt cannot orphan a target account',async()=>{
 const C=await import('./core.js'),s=createState();s.accounts.push({id:'usd',name:'Cash USD',currency:'USD',opening:10000},{id:'lbp',name:'Cash LBP',currency:'LBP',opening:0,fx:'89500'});
 assert.throws(()=>C.cashChangeDetails(1400,1200,537000));assert.throws(()=>C.cashChangeDetails(1400,2000,0));
 const t=C.addTransaction(s,{type:'expense',date:'2026-12-28',accountId:'usd',amount:1400,currency:'USD',payee:'Test',categoryId:'home',cashChange:{accountId:'lbp',tenderedAmount:2000,receivedAmount:537000}});
 assert.equal(C.validateState(s),true);
 const bad=structuredClone(s);bad.accounts.pop();assert.throws(()=>C.validateState(bad));
 const mod=structuredClone(s);mod.transactions[0].cashChange.fx='100';assert.throws(()=>C.validateState(mod));
 const {exportTransactionsCSV,previewCSV}=await import('./settings.js');const empty=structuredClone(s);empty.transactions=[];
 const result=previewCSV(exportTransactionsCSV(s),empty);assert.equal(result.state.transactions[0].cashChange.fx,'89500');assert.deepEqual(C.accountBalances(result.state,'2026-12-28').map(a=>a.balance),[8000,537000]);
});
test('change received supports USD, EUR and LBP account pairs, actual rates, search, favourites and CSV',async()=>{
 const C=await import('./core.js'),s=createState();
 s.accounts.push({id:'usd',name:'Cash USD',kind:'cash',currency:'USD',opening:10000},{id:'eur',name:'Cash EUR',kind:'cash',currency:'EUR',opening:10000},{id:'lbp',name:'Cash LBP',kind:'cash',currency:'LBP',opening:8950000},{id:'usd2',name:'Second USD',kind:'bank',currency:'USD',opening:0});
 C.setDefaultExchangeRate(s,'89500');C.setCurrencyRate(s,'EUR','0.9');
 const h=harness(s);renderEntry(h.root,h.ctx,{type:'expense',accountId:'usd',categoryId:'home'});h.root.set('amount','14');h.root.controls.cashChange.checked=true;h.root.controls.cashChange.onchange();
 assert.match(h.root.innerHTML,/> Change received/);
 h.root.set('changeAccountId','eur');h.root.controls.changeAccountId.onchange();
 assert.equal(h.root.controls.changeRate.value,'0.9');h.root.set('changeTender','20');h.root.querySelector('[data-change-calculate]').click();assert.equal(h.root.controls.changeReceived.value,'5.4');h.root.submit();
 const usd=h.state.transactions[0];assert.equal(usd.cashChange.receivingCurrency,'EUR');assert.equal(usd.cashChange.receivedAmount,540);assert.equal(usd.cashChange.fx,'0.9');
 renderEntry(h.root,h.ctx,{type:'expense',accountId:'lbp',categoryId:'groceries'});h.root.set('amount','1253000');h.root.controls.cashChange.checked=true;h.root.controls.cashChange.onchange();
 h.root.set('changeAccountId','usd');h.root.controls.changeAccountId.onchange();h.root.set('changeTender','1790000');h.root.querySelector('[data-change-calculate]').click();assert.equal(h.root.controls.changeReceived.value,'6');h.root.submit();
 const lbp=h.state.transactions[1];assert.equal(lbp.cashChange.receivingCurrency,'USD');assert.equal(lbp.cashChange.receivedAmount,600);assert.equal(lbp.usdMinor,1400);
 renderEntry(h.root,h.ctx,{type:'expense',accountId:'eur',categoryId:'personal'});h.root.set('amount','9');h.root.controls.cashChange.checked=true;h.root.controls.cashChange.onchange();h.root.set('changeAccountId','lbp');h.root.controls.changeAccountId.onchange();h.root.set('changeTender','18');h.root.querySelector('[data-change-calculate]').click();assert.equal(h.root.controls.changeReceived.value,'895000');h.root.submit();
 const eur=h.state.transactions[2];assert.equal(eur.cashChange.receivingCurrency,'LBP');assert.equal(eur.usdMinor,1000);
 assert.deepEqual(Object.fromEntries(C.accountBalances(h.state,h.ctx.date).map(a=>[a.id,a.balance])),{usd:8600,eur:8740,lbp:8055000,usd2:0});assert.equal(C.derive(h.state,h.ctx.date).expenses,3800);assert.equal(C.derive(h.state,h.ctx.date).income,0);
 assert.equal(C.validateState(h.state),true);C.toggleFavourite(h.state,usd.id);C.toggleFavourite(h.state,lbp.id);C.toggleFavourite(h.state,eur.id);assert.equal(C.validateState(h.state),true);
 const {searchTransactions}=await import('./views.js');assert.ok(searchTransactions(h.state,{query:'EUR 5.4'}).some(x=>x.id===usd.id));
 const {exportTransactionsCSV,previewCSV}=await import('./settings.js');const blank=structuredClone(h.state);blank.transactions=[];
 assert.deepEqual(previewCSV(exportTransactionsCSV(h.state),blank).state.transactions,JSON.parse(JSON.stringify(h.state.transactions)));
 assert.throws(()=>C.addTransaction(h.state,{type:'expense',date:h.ctx.date,amount:100,currency:'USD',accountId:'usd',categoryId:'home',cashChange:{accountId:'usd2',tenderedAmount:200,receivedAmount:100}}),/different currency/);
 renderEntry(h.root,h.ctx,{transactionId:eur.id});assert.equal(h.root.controls.changeTender.value,'18');assert.equal(h.root.controls.changeReceived.value,'895000');C.deleteTransaction(h.state,eur.id);assert.equal(C.derive(h.state,h.ctx.date).expenses,2800);
});
test('included tip is optional, never increases total, and last payee tip is a non-prefilled reminder',async()=>{
 const C=await import('./core.js'),s=createState();s.accounts.push({id:'cash',name:'Cash',kind:'cash',currency:'USD',opening:10000});
 const h=harness(s);renderEntry(h.root,h.ctx,{type:'expense',accountId:'cash',categoryId:'personal'});h.root.set('payee','Test barber');h.root.set('amount','20');h.root.set('tipAmount','3');h.root.submit();
 let t=h.state.transactions[0];assert.equal(t.tipAmount,300);assert.equal(t.amount,2000);assert.equal(C.accountBalances(h.state,h.ctx.date)[0].balance,8000);assert.equal(C.derive(h.state,h.ctx.date).expenses,2000);
 renderEntry(h.root,h.ctx,{type:'expense',accountId:'cash',categoryId:'personal'});h.root.querySelectorAll('[data-recent]').find(b=>b.dataset.recent==='Test barber').click();
 assert.match(h.root.innerHTML,/Last tip: \$3/);assert.equal(h.root.controls.tipAmount.value,'');
 renderEntry(h.root,h.ctx,{transactionId:t.id});h.root.set('tipAmount','25');assert.throws(()=>h.root.submit(),/cannot exceed/);assert.equal(h.state.transactions[0].tipAmount,300);
 renderEntry(h.root,h.ctx,{transactionId:t.id});h.root.set('tipAmount','');h.root.submit();assert.equal(h.state.transactions[0].tipAmount,undefined);
});
test('tip reporting and CSV retain native currency and do not increase payee spending',async()=>{
 const C=await import('./core.js'),s=createState();s.accounts.push({id:'cash',name:'Cash',currency:'LBP',opening:5000000,fx:'89500'});
 C.addTransaction(s,{type:'expense',date:'2026-12-28',accountId:'cash',amount:895000,tipAmount:89500,currency:'LBP',fx:'89500',categoryId:'personal',payee:'Barber'});
 const {payeeTotals}=await import('./payees.js');const p=payeeTotals(s,'2026-12-28')[0];assert.equal(p.gross,1000);assert.equal(p.net,1000);assert.equal(p.tips,100);
 const {exportTransactionsCSV,previewCSV}=await import('./settings.js');const empty=structuredClone(s);empty.transactions=[];
 assert.equal(previewCSV(exportTransactionsCSV(s),empty).state.transactions[0].tipAmount,89500);
});
test('default rate prefills new expenses, preserved actual historical rates, and updates only valuations',async()=>{
 const C=await import('./core.js'),s=createState();s.accounts.push({id:'lbp',name:'Cash LBP',kind:'cash',currency:'LBP',opening:8950000});
 C.setDefaultExchangeRate(s,'89,500');assert.equal(s.settings.fx,'89500');assert.throws(()=>C.setDefaultExchangeRate(s,'0'));
 const h=harness(s);renderEntry(h.root,h.ctx,{type:'expense',accountId:'lbp',categoryId:'home'});assert.equal(h.root.controls.fx.value,'89500');
 h.root.set('payee','Shop');h.root.set('amount','895000');h.root.submit();const saved=h.state.transactions[0];assert.equal(saved.fx,'89500');assert.equal(saved.usdMinor,1000);
 const before=C.accountNetWorth(h.state,h.ctx.date).netWorth;C.setDefaultExchangeRate(h.state,'100000');assert.ok(C.accountNetWorth(h.state,h.ctx.date).netWorth<before);assert.equal(C.derive(h.state,h.ctx.date).expenses,1000);
 renderEntry(h.root,h.ctx,{transactionId:saved.id});assert.equal(h.root.controls.fx.value,'89500');renderEntry(h.root,h.ctx,{type:'expense',accountId:'lbp',categoryId:'home'});assert.equal(h.root.controls.fx.value,'100000');
 C.setDefaultExchangeRate(h.state,'');assert.equal(h.state.settings.fx,undefined);assert.equal(h.state.transactions[0].fx,'89500');
});
test('cash change rate starts with default, calculates expected LBP, and actual change overrides only transaction rate',async()=>{
 const C=await import('./core.js'),s=createState();s.accounts.push({id:'usd',name:'Cash USD',kind:'cash',currency:'USD',opening:10000},{id:'lbp',name:'Cash LBP',kind:'cash',currency:'LBP',opening:0});C.setDefaultExchangeRate(s,'89500');
 const h=harness(s);renderEntry(h.root,h.ctx,{type:'expense',accountId:'usd',categoryId:'home'});h.root.set('amount','14');h.root.set('payee','Demo');h.root.controls.cashChange.checked=true;h.root.controls.cashChange.onchange();
 assert.equal(h.root.controls.changeRate.value,'89500');h.root.set('changeTender','20');h.root.querySelector('[data-change-calculate]').click();assert.equal(h.root.controls.changeReceived.value,'537000');
 h.root.set('changeReceived','540000');h.root.controls.changeReceived.oninput();assert.equal(h.root.controls.changeRate.value,'90000');h.root.submit();
 assert.equal(h.state.transactions[0].cashChange.fx,'90000');assert.equal(h.state.settings.fx,'89500');assert.equal(C.derive(h.state,h.ctx.date).expenses,1400);
});

test('transfer with bank fee produces two linked entries, exact account debits and fee-only spending',async()=>{
 const C=await import('./core.js'),s=createState();s.accounts.push({id:'bank',name:'Bank USD',currency:'USD',kind:'checking',opening:1000000},{id:'cash',name:'Cash USD',currency:'USD',kind:'cash',opening:0});
 s.categories.push({id:'bankfees',name:'Bank',subcategories:['Withdrawal fee'],color:'#426590',icon:'bank'});
 const h=harness(s);renderEntry(h.root,h.ctx,{type:'transfer',accountId:'bank'});
 h.root.set('toAccountId','cash');h.root.controls.toAccountId.onchange();h.root.set('amount','5000');h.root.controls.withTransferFee.checked=true;h.root.controls.withTransferFee.onchange();
 assert.equal(h.root.controls.feeCategoryId.value,'bankfees');assert.equal(h.root.controls.feeSubcategory.value,'Withdrawal fee');h.root.set('feeAmount','62.50');h.root.submit();
 const transfer=h.state.transactions[0],fee=h.state.transactions[1];assert.equal(h.state.transactions.length,2);assert.equal(transfer.type,'transfer');assert.equal(fee.transferFeeOf,transfer.id);assert.equal(fee.amount,6250);assert.deepEqual(C.accountBalances(h.state,h.ctx.date).map(a=>a.balance),[493750,500000]);assert.equal(C.derive(h.state,h.ctx.date).expenses,6250);assert.equal(C.derive(h.state,h.ctx.date).income,0);
 renderEntry(h.root,h.ctx,{transactionId:fee.id});assert.match(h.root.innerHTML,/Edit transfer/);assert.equal(h.root.controls.feeAmount.value,'62.5');h.root.set('feeAmount','70');h.root.submit();
 assert.deepEqual(C.accountBalances(h.state,h.ctx.date).map(a=>a.balance),[493000,500000]);assert.equal(h.state.transactions[1].id,fee.id);assert.equal(C.derive(h.state,h.ctx.date).expenses,7000);
 renderEntry(h.root,h.ctx,{transactionId:transfer.id});h.root.controls.withTransferFee.checked=false;h.root.controls.withTransferFee.onchange();h.root.submit();assert.equal(h.state.transactions.length,1);assert.equal(C.derive(h.state,h.ctx.date).expenses,0);
});
test('transfer fee deletion, invalid fee rollback and CSV pairing are atomic',async()=>{
 const C=await import('./core.js'),s=createState();s.accounts.push({id:'bank',name:'Bank',currency:'USD',opening:1000000},{id:'cash',name:'Cash',currency:'USD',opening:0});
 const input={type:'transfer',date:'2026-12-28',accountId:'bank',toAccountId:'cash',amount:500000,toAmount:500000,currency:'USD',fx:1};
 assert.throws(()=>C.saveTransferWithFee(s,input,{amount:6250,categoryId:'missing'}));assert.equal(s.transactions.length,0);
 const t=C.saveTransferWithFee(s,input,{amount:6250,categoryId:'bills',payee:'Bank'}),fee=s.transactions[1];
 assert.throws(()=>C.deleteTransaction(s,fee.id));assert.throws(()=>C.updateTransaction(s,t.id,{amount:100}));
 const orphan=structuredClone(s);orphan.transactions.shift();assert.throws(()=>C.validateState(orphan));
 const {previewCSV,exportTransactionsCSV}=await import('./settings.js');let empty=structuredClone(s);empty.transactions=[];const imported=previewCSV(exportTransactionsCSV(s),empty).state;assert.equal(imported.transactions[1].transferFeeOf,t.id);assert.equal(C.validateState(imported),true);
 C.deleteTransaction(s,t.id);assert.equal(s.transactions.length,0);assert.deepEqual(C.accountBalances(s,'2026-12-28').map(a=>a.balance),[1000000,0]);
});

test('split payment entry and editing from the receiving account preserve one expense',async()=>{
 const C=await import('./core.js'),s=C.demoState();s.accounts.push({id:'lbp',name:'Cash LBP',currency:'LBP',kind:'cash',opening:5000000});C.setDefaultExchangeRate(s,'89500');
 const h=harness(s),n=s.transactions.length,before=Object.fromEntries(C.accountBalances(s).map(a=>[a.id,a.balance]));
 renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries',accountId:'cash'});
 h.root.set('amount','100');h.root.set('payee','Split shop');h.root.controls.splitPayment.checked=true;h.root.controls.splitPayment.onchange();
 h.root.set('paymentAccount1','lbp');h.root.controls.paymentAccount1.onchange();
 h.root.set('paymentAmount0','60');assert.equal(h.root.controls.paymentFx1.value,'89500');h.root.querySelector('[data-payment-fill]').click();assert.equal(h.root.controls.paymentAmount1.value,'3580000');h.root.submit();
 const t=h.state.transactions.at(-1);assert.equal(t.payments.length,2);assert.equal(h.state.transactions.length,n+1);assert.equal(C.accountBalances(h.state).find(a=>a.id==='lbp').balance,before.lbp-3580000);
 renderEntry(h.root,h.ctx,{transactionId:t.id});assert.match(h.root.innerHTML,/Split payment across accounts/);assert.equal(h.root.controls.paymentAmount0.value,'60');assert.equal(h.root.controls.paymentAmount1.value,'3580000');h.root.submit();assert.equal(h.state.transactions.length,n+1);
});
test('split account summary posts against the editable primary payment account',async()=>{
 const C=await import('./core.js'),h=harness(demoState()),before=Object.fromEntries(C.accountBalances(h.state).map(a=>[a.id,a.balance]));
 renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries',accountId:'bank'});
 h.root.set('amount','100');h.root.controls.splitPayment.checked=true;h.root.controls.splitPayment.onchange();
 const second=h.root.controls.paymentAccount1.value;
 const replacement=h.state.accounts.find(a=>a.currency==='USD'&&a.active!==false&&!a.archived&&a.id!=='bank'&&a.id!==second).id;
 h.root.set('paymentAccount0',replacement);h.root.controls.paymentAccount0.onchange();
 h.root.set('paymentAmount0','60');h.root.set('paymentAmount1','40');h.root.submit();
 const t=h.state.transactions.at(-1);assert.equal(t.accountId,replacement);assert.equal(t.payments[0].accountId,replacement);
 const after=Object.fromEntries(C.accountBalances(h.state).map(a=>[a.id,a.balance]));assert.equal(after.bank,before.bank);assert.equal(after[replacement],before[replacement]-6000);assert.equal(after[second],before[second]-4000);
 renderEntry(h.root,h.ctx,{transactionId:t.id});assert.match(h.root.innerHTML,/data-split-account-summary>Split accounts/);assert.equal(h.root.controls.paymentAccount0.value,replacement);
});
test('remaining payment shortcut moves to last of three payment rows',async()=>{
 const C=await import('./core.js'),h=harness(demoState());
 renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries',accountId:'bank'});
 h.root.set('amount','100');h.root.controls.splitPayment.checked=true;h.root.controls.splitPayment.onchange();
 assert.deepEqual(h.root.querySelectorAll('[data-payment-fill]').map(b=>b.dataset.paymentFill),['1']);
 h.root.set('paymentAmount0','40');h.root.set('paymentAmount1','25');h.root.querySelector('[data-payment-add]').click();
 assert.deepEqual(h.root.querySelectorAll('[data-payment-fill]').map(b=>b.dataset.paymentFill),['2']);
 h.root.querySelector('[data-payment-fill]').click();assert.equal(h.root.controls.paymentAmount2.value,'35');
 h.root.querySelectorAll('[data-payment-remove]').find(b=>b.dataset.paymentRemove==='2').click();
 assert.deepEqual(h.root.querySelectorAll('[data-payment-fill]').map(b=>b.dataset.paymentFill),['1']);
 h.root.querySelector('[data-payment-fill]').click();assert.equal(h.root.controls.paymentAmount1.value,'60');
});
test('star saved expense, open favourite, change amount and save as a new entry',async()=>{
 const C=await import('./core.js'),h=harness(demoState()),source=h.state.transactions.find(t=>t.type==='expense'&&!t.occurrenceId),before=structuredClone(source),count=h.state.transactions.length;
 renderEntry(h.root,h.ctx,{transactionId:source.id});assert.match(h.root.innerHTML,/aria-label="Add to favourites"/);
 h.root.querySelector('[data-favourite-entry]').click();
 assert.equal(h.state.transactions.length,count);assert.match(h.root.innerHTML,/aria-label="Remove from favourites"/);
 const favourite=h.state.favouriteTransactions[0];renderEntry(h.root,h.ctx,{favoriteId:favourite.id});
 assert.match(h.root.innerHTML,/Favourite · New transaction/);
 assert.equal(h.root.controls.date.value,h.ctx.date);assert.equal(h.root.controls.payee.value,source.payee);
 assert.equal(h.root.controls.accountId.value,source.accountId);
 h.root.set('amount','25.50');h.root.submit();
 assert.equal(h.state.transactions.length,count+1);assert.deepEqual(h.state.transactions.find(t=>t.id===source.id),before);
 assert.equal(h.state.transactions.at(-1).amount,2550);assert.notEqual(h.state.transactions.at(-1).id,source.id);
 assert.equal(h.state.favouriteTransactions[0].template.amount,source.amount);
});
test('favourite template observes privacy and requires deliberate reveal',async()=>{
 const C=await import('./core.js'),h=harness(demoState()),source=h.state.transactions.find(t=>t.type==='expense');
 const f=C.toggleFavourite(h.state,source.id);h.ctx.privacy=true;
 renderEntry(h.root,h.ctx,{favoriteId:f.id});
 assert.match(h.root.innerHTML,/Private mode/);assert.doesNotMatch(h.root.innerHTML,/name="amount"/);
});
test('favourite with removed source account defaults to an active account for review',async()=>{
 const C=await import('./core.js'),h=harness(demoState()),source=h.state.transactions.find(t=>t.type==='expense'&&!t.occurrenceId);
 const f=C.toggleFavourite(h.state,source.id);h.state.accounts.find(a=>a.id===source.accountId).archived=true;
 renderEntry(h.root,h.ctx,{favoriteId:f.id,revealPrivate:true});assert.equal(h.root.controls.accountId.value,C.defaultAccount(h.state).id);
});

test('favourite split payment opens a new expense, never silently charges the full amount to one account',async()=>{
 const C=await import('./core.js'),s=C.demoState();s.accounts.push({id:'lbp',name:'Cash LBP',currency:'LBP',kind:'cash',opening:5000000});C.setDefaultExchangeRate(s,'89500');
 const t=C.addTransaction(s,{type:'expense',date:'2026-12-28',amount:10000,currency:'USD',accountId:'cash',categoryId:'groceries',payee:'QA split favourite',payments:[{accountId:'cash',amount:6000},{accountId:'lbp',amount:3580000,fx:'89500'}]});
 const f=C.toggleFavourite(s,t.id),h=harness(s),n=s.transactions.length;renderEntry(h.root,h.ctx,{favoriteId:f.id,revealPrivate:true});
 assert.equal(h.root.controls.paymentAmount0.value,'60');assert.equal(h.root.controls.paymentAmount1.value,'3580000');
 globalThis.window={confirm:msg=>{assert.match(msg,/Possible duplicate/);return true;}};try{h.root.submit()}finally{delete globalThis.window}
 assert.equal(h.state.transactions.length,n+1);assert.notEqual(h.state.transactions.at(-1).id,t.id);assert.deepEqual(h.state.transactions.at(-1).payments,t.payments);
});
test('personal balance review opens existing or missing entries, preserves comparison, and confirms only an exact balance',async()=>{
 const C=await import('./core.js'),h=harness(demoState()),id='bank',date='2026-12-28',v=C.accountVerificationReview(h.state,id,date);
 const calls=[];h.ctx.openEntry=(opts,resume)=>calls.push({opts,resume});
 renderAccounts(h.root,h.ctx,id);
 assert.match(h.root.innerHTML,/pf-card-verification unverified[^>]*><strong>○ Not yet verified/);
 h.root.querySelector('[data-account-verify]').click();
 assert.equal(h.root.controls.statementDate.value,date);
 h.root.set('statementBalance',String(v.balance/100-2));h.root.controls.statementBalance.oninput();
 assert.match(h.root.querySelector('[data-verification-preview]').textContent,/Discrepancy.*lower/);
 assert.equal(h.root.querySelector('[data-verify-submit]').disabled,true);
 assert.doesNotMatch(h.root.innerHTML,/checkedMovement|Save checked transactions|type="checkbox"/);
 h.root.querySelectorAll('[data-tx]')[0].click();
 assert.deepEqual(calls[0].opts,{transactionId:v.rows.at(-1).transaction.id});
 h.root.querySelector('[data-review-add]').click();
 assert.deepEqual(calls[1].opts,{type:'expense',accountId:id,date});
 assert.equal(calls[1].resume.verifyActual,String(v.balance/100-2));
 renderAccounts(h.root,h.ctx,id,calls[1].resume);
 assert.equal(h.root.controls.statementBalance.value,String(v.balance/100-2));
 assert.equal(C.accountVerificationStatus(h.state,id),null);
 h.root.set('statementBalance',String(v.balance/100));h.root.controls.statementBalance.oninput();
 assert.equal(h.root.querySelector('[data-verify-submit]').disabled,false);
 assert.match(h.root.querySelector('[data-verification-preview]').textContent,/Balances match/);
 const old=JSON.stringify(h.state.transactions);h.root.submit();
 assert.equal(JSON.stringify(h.state.transactions),old);
 assert.equal(C.accountVerificationStatus(h.state,id).stale,false);
 renderAccounts(h.root,h.ctx,id);
 assert.match(h.root.innerHTML,/pf-card-verification verified[^>]*><strong>✓ Verified/);assert.match(h.root.innerHTML,/Last verified 2026-12-28/);
 assert.doesNotMatch(h.root.innerHTML,/✓ Checked/);
 h.ctx.privacy=true;renderAccounts(h.root,h.ctx,id);
 assert.match(h.root.innerHTML,/Reveal &amp; verify balance/);
 assert.ok(!h.root.innerHTML.includes(C.formatMoney(v.balance,'USD',{compact:false})));
});
test('verification screen accepts an earlier statement date and recalculates its recorded balance',async()=>{
 const C=await import('./core.js'),h=harness(demoState()),id='bank',past='2026-12-20',v=C.accountVerificationReview(h.state,id,past);
 renderAccounts(h.root,h.ctx,id);h.root.querySelector('[data-account-verify]').click();
 h.root.set('statementDate',past);h.root.controls.statementDate.onchange();
 assert.match(h.root.innerHTML,/Recorded balance on<time datetime="2026-12-20">20 Dec 2026<\/time>/);
 h.root.set('statementBalance',String(v.balance/100));h.root.controls.statementBalance.oninput();
 h.root.submit();assert.equal(C.accountVerificationStatus(h.state,id).date,past);
});
test('transaction entry selects preset tags, creates a custom tag, and removes a tag without affecting the amount',async()=>{
 const C=await import('./core.js'),h=harness(demoState());renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries',accountId:'cash'});
 assert.match(h.root.innerHTML,/Christmas/);assert.doesNotMatch(h.root.innerHTML,/Mother’s Day/);
 h.root.set('amount','24.50');h.root.set('payee','Tagged vendor');
 h.root.querySelectorAll('[data-tag-pick]').find(b=>b.dataset.tagPick==='Christmas').click();
 h.root.set('tagSearch','Christmas Market');h.root.querySelector('[data-tag-add]').click();
 assert.equal(h.root.controls.amount.value,'24.50');h.root.submit();
 const t=h.state.transactions.at(-1);assert.deepEqual(t.tags,['Christmas','Christmas Market']);assert.equal(t.amount,2450);
 renderEntry(h.root,h.ctx,{transactionId:t.id});h.root.querySelectorAll('[data-tag-remove]').find(b=>b.dataset.tagRemove==='Christmas').click();h.root.submit();
 assert.deepEqual(h.state.transactions.at(-1).tags,['Christmas Market']);assert.equal(h.state.transactions.at(-1).amount,2450);
});

test('last paid reference matches exact category/subcategory, does not prefill, and stays private',async()=>{
 const C=await import('./core.js'),s=C.createState();s.demo=true;s.settings.demoDate='2026-12-28';s.accounts.push({id:'cash',name:'Cash',currency:'USD',opening:100000});
 C.addTransaction(s,{type:'expense',date:'2026-12-12',amount:2000,currency:'USD',accountId:'cash',categoryId:'home',subcategory:'Maintenance',payee:'QA provider'});
 C.addTransaction(s,{type:'expense',date:'2026-12-20',amount:5000,currency:'USD',accountId:'cash',categoryId:'home',subcategory:'Rent',payee:'QA provider'});
 assert.equal(C.lastPaidExpense(s,{payee:'qa PROVIDER',categoryId:'home',subcategory:'Maintenance'}).amount,2000);
 const h=harness(s);renderEntry(h.root,h.ctx,{type:'expense',categoryId:'home',subcategory:'Maintenance',accountId:'cash'});
 h.root.querySelectorAll('[data-recent]').find(b=>b.dataset.recent==='QA provider').click();
 assert.match(h.root.innerHTML,/Last paid \$20 · 12 Dec/);assert.equal(h.root.controls.amount.value,'');
 h.root.set('categoryId','health');h.root.controls.categoryId.onchange();assert.doesNotMatch(h.root.innerHTML,/Last paid/);
 h.ctx.privacy=true;renderEntry(h.root,h.ctx,{type:'expense',categoryId:'home',subcategory:'Maintenance',accountId:'cash'});
 h.root.querySelectorAll('[data-recent]').find(b=>b.dataset.recent==='QA provider').click();assert.doesNotMatch(h.root.innerHTML,/Last paid/);
});

test('possible duplicate warning lets user decline without saving and intentionally continue',async()=>{
 const C=await import('./core.js'),s=demoState(),h=harness(s);
 const source=C.addTransaction(s,{type:'expense',date:'2026-12-28',currency:'USD',amount:2400,accountId:'cash',payee:'QA barber',categoryId:'personal'}),n=s.transactions.length;
 let allow=false,prompts=[];globalThis.window={confirm:msg=>{prompts.push(msg);return allow}};
 try{
  renderEntry(h.root,h.ctx,{type:'expense',accountId:'cash',categoryId:'personal'});h.root.set('amount','24');h.root.set('payee','qa BARBER');
  h.root.submit();assert.equal(h.state.transactions.length,n);assert.equal(h.root.controls.amount.value,'24');assert.match(prompts[0],/Possible duplicate/);
  allow=true;h.root.submit();assert.equal(h.state.transactions.length,n+1);assert.notEqual(h.state.transactions.at(-1).id,source.id);assert.equal(prompts.length,2);
  renderEntry(h.root,h.ctx,{transactionId:source.id});h.root.submit();assert.equal(prompts.length,2);assert.equal(h.state.transactions.length,n+1);
 }finally{delete globalThis.window}
});

test('same amount and account on the same date but different category saves without duplicate warning',async()=>{
 const C=await import('./core.js'),s=demoState();C.addTransaction(s,{type:'expense',date:'2026-12-28',currency:'USD',amount:5177,accountId:'cash',categoryId:'groceries'});
 const h=harness(s),n=s.transactions.length;let prompts=[];
 globalThis.window={confirm:msg=>{prompts.push(msg);return false}};
 try{
  renderEntry(h.root,h.ctx,{type:'expense',accountId:'cash',categoryId:'personal'});h.root.set('amount','51.77');h.root.submit();
  assert.equal(h.state.transactions.length,n+1);assert.equal(prompts.length,0);
  renderEntry(h.root,h.ctx,{type:'expense',accountId:'cash',categoryId:'groceries'});h.root.set('amount','51.77');h.root.submit();
  assert.equal(h.state.transactions.length,n+1);assert.equal(prompts.length,1);assert.match(prompts[0],/same date, amount, currency, account and category/);
 }finally{delete globalThis.window}
});

test('income entry supports inline category/subcategory creation, history prefill, edit and favourite',async()=>{
 const C=await import('./core.js'),h=harness(demoState()),prior=C.derive(h.state).income;
 globalThis.window={prompt:()=> 'QA income category',confirm:()=>true};
 try{
  renderEntry(h.root,h.ctx,{type:'income',accountId:'bank'});
  assert.equal(h.root.controls.incomeCategoryId.value,'');assert.equal(h.root.controls.categoryId,undefined);
  h.root.set('amount','123.45');h.root.set('payee','QA payer independent');h.root.querySelector('[data-income-category-new]').click();
  const cat=C.incomeCategories(h.state).at(-1);assert.equal(cat.name,'QA income category');assert.equal(h.root.controls.incomeCategoryId.value,cat.id);
  assert.equal(h.root.controls.amount.value,'123.45');assert.equal(h.root.controls.payee.value,'QA payer independent');
  window.prompt=()=> 'QA income subcategory';h.root.querySelector('[data-income-subcategory-new]').click();assert.equal(h.root.controls.incomeSubcategory.value,'QA income subcategory');
  h.root.submit();const saved=h.state.transactions.at(-1);assert.equal(saved.incomeCategoryId,cat.id);assert.equal(saved.incomeSubcategory,'QA income subcategory');assert.equal(saved.accountId,'bank');assert.equal(C.derive(h.state).income,prior+12345);
  renderEntry(h.root,h.ctx,{transactionId:saved.id});assert.equal(h.root.controls.incomeCategoryId.value,cat.id);assert.equal(h.root.controls.incomeSubcategory.value,'QA income subcategory');
  h.root.set('amount','124.45');h.root.submit();assert.equal(C.derive(h.state).income,prior+12445);
  const f=C.toggleFavourite(h.state,saved.id);renderEntry(h.root,h.ctx,{favoriteId:f.id});assert.equal(h.root.controls.incomeCategoryId.value,cat.id);assert.equal(h.root.controls.incomeSubcategory.value,'QA income subcategory');
  renderEntry(h.root,h.ctx,{type:'income',incomeCategoryId:cat.id,incomeSubcategory:'QA income subcategory'});assert.equal(h.root.controls.incomeCategoryId.value,cat.id);assert.equal(h.root.controls.incomeSubcategory.value,'QA income subcategory');
 }finally{delete globalThis.window;}
});

test('closed accounts cannot be made nonzero by editing old transfers or opening balance, and legacy imbalance invites reopening',async()=>{
 const C=await import('./core.js'),s=createState();
 s.accounts.push({id:'old',name:'Old cash',currency:'USD',kind:'cash',opening:10000},{id:'new',name:'New cash',currency:'USD',kind:'cash',opening:0});
 const h=harness(s),t=C.addTransaction(s,{type:'transfer',currency:'USD',amount:10000,date:h.ctx.date,accountId:'old',toAccountId:'new',toAmount:10000});
 globalThis.window={confirm:()=>true};
 try{
  renderAccounts(h.root,h.ctx,'old');h.root.querySelector('[data-edit-account]').click();h.root.querySelector('[data-archive-account]').click();
  renderEntry(h.root,h.ctx,{transactionId:t.id});h.root.set('amount','90');assert.throws(()=>h.root.submit(),/Reopen Old cash/);assert.equal(C.accountBalances(h.state,h.ctx.date)[0].balance,0);
  renderAccounts(h.root,h.ctx,'old');h.root.querySelector('[data-edit-account]').click();h.root.set('opening','110');assert.throws(()=>h.root.submit(),/Reopen Old cash/);
  h.state.accounts[0].opening=11000;renderAccounts(h.root,h.ctx,'old');assert.match(h.root.innerHTML,/This closed account has a nonzero balance/);
  h.root.querySelector('[data-edit-account]').click();h.root.querySelector('[data-restore-account]').click();assert.equal(h.state.accounts[0].archived,false);
  renderEntry(h.root,h.ctx,{transactionId:t.id});h.root.set('amount','90');h.root.submit();assert.equal(C.accountBalances(h.state,h.ctx.date)[0].balance,2000);
 }finally{delete globalThis.window;}
});
test('never offer Delete empty account for a positive or negative opening balance, and protect zero-balance verified account',async()=>{
 const C=await import('./core.js'),s=createState();
 s.accounts.push({id:'positive',name:'Cash',currency:'USD',kind:'cash',opening:500},{id:'negative',name:'Card',currency:'USD',kind:'card',opening:-1000},{id:'zero',name:'Empty',currency:'USD',kind:'cash',opening:0});
 const h=harness(s);
 for(const id of ['positive','negative']){renderAccounts(h.root,h.ctx,id);h.root.querySelector('[data-edit-account]').click();assert.equal(h.root.querySelector('[data-delete-account]'),null);assert.match(h.root.innerHTML,/Permanent deletion is only available for unused zero-balance accounts/);}
 renderAccounts(h.root,h.ctx,'zero');h.root.querySelector('[data-edit-account]').click();assert.ok(h.root.querySelector('[data-delete-account]'));
 C.verifyAccountBalance(h.state,'zero',h.ctx.date,0,[]);renderAccounts(h.root,h.ctx,'zero');h.root.querySelector('[data-edit-account]').click();assert.equal(h.root.querySelector('[data-delete-account]'),null);
});

test('currency warning prevents a mistaken USD amount from changing any records and allows explicit confirmation',()=>{
 const h=harness(demoState()),before=structuredClone(h.state),prompts=[];let allow=false;
 globalThis.window={confirm:message=>{prompts.push(message);return allow}};
 try{
  renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries',accountId:'cash'});
  h.root.set('amount','100000');h.root.set('payee','Currency QA vendor');
  h.root.submit();
  assert.deepEqual(h.state,before);
  assert.equal(h.root.controls.amount.value,'100000');
  assert.equal(h.root.controls.currency.value,'USD');
  assert.match(prompts[0],/USD 100,000\.00.*Did you mean LBP\?/);
  allow=true;h.root.submit();
  const tx=h.state.transactions.at(-1);
  assert.equal(tx.amount,10000000);assert.equal(tx.currency,'USD');
  assert.equal(h.state.transactions.length,before.transactions.length+1);
  assert.equal(prompts.filter(x=>x.includes('Currency check')).length,2);
 }finally{delete globalThis.window}
});
test('ordinary USD and actual LBP amounts do not trigger currency confirmation',()=>{
 const h=harness(demoState());let prompts=0;
 globalThis.window={confirm:message=>{if(message.includes('Currency check'))prompts++;return true}};
 try{
  renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries',accountId:'cash'});
  h.root.set('amount','9999.99');h.root.set('payee','USD QA vendor');h.root.submit();
  assert.equal(h.state.transactions.at(-1).amount,999999);
  renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries',accountId:'cash'});
  h.root.set('currency','LBP');h.root.controls.currency.onchange();
  h.root.set('amount','100000');h.root.set('accountAmount','1.12');h.root.set('fx','89500');h.root.set('payee','LBP QA vendor');h.root.submit();
  assert.equal(h.state.transactions.at(-1).currency,'LBP');
  assert.equal(h.state.transactions.at(-1).amount,100000);assert.equal(prompts,0);
 }finally{delete globalThis.window}
});
test('currency confirmation checks calculator result and edited amount, not unchanged large transactions',()=>{
 const h=harness(demoState());let prompts=0,allow=false;
 globalThis.window={confirm:message=>{if(!message.includes('Currency check'))return true;prompts++;return allow}};
 try{
  renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries',accountId:'cash'});
  h.root.set('amount','5000+5000');h.root.set('payee','Calculator QA vendor');h.root.submit();
  assert.equal(prompts,1);allow=true;h.root.submit();const tx=h.state.transactions.at(-1);
  assert.equal(tx.amount,1000000);
  renderEntry(h.root,h.ctx,{transactionId:tx.id});h.root.set('note','Updated note');h.root.submit();
  assert.equal(prompts,2);
  renderEntry(h.root,h.ctx,{transactionId:tx.id});h.root.set('amount','20000');allow=false;h.root.submit();
  assert.equal(prompts,3);assert.equal(h.state.transactions.at(-1).amount,1000000);
 }finally{delete globalThis.window}
});

test('master and category defaults preselect new entry, without overriding explicit account',async()=>{
 const C=await import('./core.js'),h=harness(demoState());
 h.state.settings.defaultAccountId='cash';
 C.setCategoryDefaultAccount(h.state,'groceries','bank');
 renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries'});
 assert.equal(h.root.controls.accountId.value,'bank');
 renderEntry(h.root,h.ctx,{type:'expense',categoryId:'home'});
 assert.equal(h.root.controls.accountId.value,'cash');
 renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries',accountId:'wallet'});
 assert.equal(h.root.controls.accountId.value,'wallet');
 h.root.set('categoryId','home');h.root.controls.categoryId.onchange();
 assert.equal(h.root.controls.accountId.value,'wallet');
 renderEntry(h.root,h.ctx,{type:'expense'});
 h.root.set('categoryId','groceries');h.root.controls.categoryId.onchange();
 assert.equal(h.root.controls.accountId.value,'bank');
 h.root.set('accountId','wallet');h.root.controls.accountId.onchange();
 h.root.set('categoryId','home');h.root.controls.categoryId.onchange();
 assert.equal(h.root.controls.accountId.value,'wallet');
 h.root.set('amount','15');h.root.set('payee','Default account QA');h.root.submit();
 assert.equal(h.state.transactions.at(-1).accountId,'wallet');
 assert.equal(h.state.settings.defaultAccountId,'cash');
 assert.equal(h.state.categories.find(x=>x.id==='groceries').defaultAccountId,'bank');
});
test('category currency default changes only before amount or currency selection; no typed amount is silently reinterpreted',async()=>{
 const C=await import('./core.js'),h=harness(demoState());
 h.state.settings.defaultAccountId='cash';h.state.accounts.push({id:'lbp-qa',name:'LBP cash',currency:'LBP',opening:10000000});
 C.setDefaultExchangeRate(h.state,'89500');C.setCategoryDefaultAccount(h.state,'groceries','lbp-qa');
 renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries'});
 assert.equal(h.root.controls.currency.value,'LBP');
 renderEntry(h.root,h.ctx,{type:'expense'});
 h.root.set('categoryId','groceries');h.root.controls.categoryId.onchange();
 assert.equal(h.root.controls.currency.value,'LBP');
 renderEntry(h.root,h.ctx,{type:'expense'});h.root.set('amount','20');
 h.root.set('categoryId','groceries');h.root.controls.categoryId.onchange();
 assert.equal(h.root.controls.accountId.value,'lbp-qa');assert.equal(h.root.controls.currency.value,'USD');
 assert.equal(h.root.controls.amount.value,'20');assert.equal(h.root.controls.accountAmount.value,'');
});
test('income category override applies to new income; existing expense and recurring bill retain saved accounts',async()=>{
 const C=await import('./core.js'),h=harness(demoState());
 h.state.settings.defaultAccountId='cash';
 const income=C.addIncomeCategory(h.state,'Salary QA').id;
 C.setCategoryDefaultAccount(h.state,income,'bank');
 C.setCategoryDefaultAccount(h.state,'bills','wallet');
 renderEntry(h.root,h.ctx,{type:'income',incomeCategoryId:income});
 assert.equal(h.root.controls.accountId.value,'bank');
 renderEntry(h.root,h.ctx,{type:'income'});h.root.set('incomeCategoryId',income);h.root.controls.incomeCategoryId.onchange();
 assert.equal(h.root.controls.accountId.value,'bank');
 const existing=h.state.transactions.find(t=>t.type==='expense'&&!t.occurrenceId);
 renderEntry(h.root,h.ctx,{transactionId:existing.id});assert.equal(h.root.controls.accountId.value,existing.accountId);
 const bills=structuredClone(h.state.bills);
 renderEntry(h.root,h.ctx,{occurrenceId:'internet@2027-01-02'});
 assert.equal(h.root.controls.accountId.value,bills.find(b=>b.id==='internet').accountId);
 assert.deepEqual(h.state.bills,bills);
});

test('redesigned account history preserves ledger directions, payee, category, note and clickable actions',async()=>{
 const C=await import('./core.js'),s=createState(),date='2026-12-28';
 s.accounts.push({id:'bank',name:'Bank USD',currency:'USD',opening:50000,kind:'checking'},{id:'cash',name:'Cash USD',currency:'USD',opening:0,kind:'cash'});
 const salary=C.addIncomeCategory(s,'Salary QA').id;
 C.addTransaction(s,{id:'test-income',type:'income',date,accountId:'bank',amount:20000,currency:'USD',incomeCategoryId:salary,payee:'Employer'});
 C.addTransaction(s,{id:'test-exp',type:'expense',date,accountId:'bank',amount:3000,currency:'USD',categoryId:'home',subcategory:'Maintenance',payee:'A & B',note:'Paid the repair'});
 C.addTransaction(s,{id:'test-transfer',type:'transfer',date,accountId:'bank',toAccountId:'cash',amount:5000,currency:'USD'});
 const before=structuredClone(s),h=harness(s),opened=[];h.ctx.openEntry=opts=>opened.push(opts);
 renderAccounts(h.root,h.ctx,'bank');
 assert.match(h.root.innerHTML,/Add transaction/);
 assert.doesNotMatch(h.root.innerHTML,/\+ Transaction/);
 assert.match(h.root.innerHTML,/pf-ledger-icon/);
 assert.match(h.root.innerHTML,/<strong>Home<\/strong>/);
 assert.match(h.root.innerHTML,/Maintenance · <span class="pf-ledger-payee">A &amp; B/);
 assert.match(h.root.innerHTML,/Paid the repair/);
 assert.match(h.root.innerHTML,/<strong>Salary QA<\/strong>/);
 assert.match(h.root.innerHTML,/To Cash USD/);
 assert.match(h.root.innerHTML,/IN <b>\$200.00/);
 assert.match(h.root.innerHTML,/OUT <b>\$80.00/);
 h.root.querySelector('[data-account-expense]').click();assert.deepEqual(opened.pop(),{type:'expense',accountId:'bank'});
 h.root.querySelector('[data-account-transfer]').click();assert.deepEqual(opened.pop(),{type:'transfer',accountId:'bank'});
 h.root.querySelectorAll('[data-tx]').find(b=>b.dataset.tx==='test-exp').click();assert.deepEqual(opened.pop(),{transactionId:'test-exp'});
 assert.deepEqual(h.state,before);
 h.ctx.privacy=true;renderAccounts(h.root,h.ctx,'bank');assert.doesNotMatch(h.root.innerHTML,/\$200.00|\$80.00|\$620.00/);
});

test('account palette maps stored blue and every saved colour to the identical account card and picker swatch',async()=>{
 const C=await import('./core.js'),h=harness(demoState());
 assert.deepEqual(C.accountColors({color:'#3274b3'}),['#83b4e5','#3274b3','Blue']);
 assert.deepEqual(C.accountColors({color:'#bdd7f6'}),C.accountColors({color:'blue'}));
 for(const [bg,fg] of C.ACCOUNT_PALETTE){
  h.state.accounts.find(a=>a.id==='bank').color=fg;
  renderAccounts(h.root,h.ctx,'bank');assert.ok(h.root.innerHTML.includes('data-account-color="'+bg+'"'));
  h.root.querySelector('[data-edit-account]').click();assert.ok(h.root.innerHTML.includes('--orb-bg:'+bg+';--orb-fg:'+fg));
  assert.equal(h.root.controls.color.value,fg);
 }
});

test('unified transaction tabs omit transfer; each normal kind keeps shared fields and popup actions',()=>{
 const h=harness(demoState());
 for(const type of ['expense','income','refund']){
  renderEntry(h.root,h.ctx,{type,...(type==='income'?{incomeCategoryId:'demo-salary'}:{categoryId:'groceries',subcategory:'Market'})});
  assert.deepEqual(h.root.querySelectorAll('[data-kind]').map(b=>b.dataset.kind),['expense','income','refund']);
  assert.match(h.root.innerHTML,/pf-unified-category/);
  assert.match(h.root.innerHTML,/data-open-entry-popup="receipt"/);
  assert.match(h.root.innerHTML,/data-entry-popup="note"/);
  assert.match(h.root.innerHTML,/data-entry-popup="tags"/);
  assert.doesNotMatch(h.root.innerHTML,/More options/);
  if(type!=='income')assert.equal(h.root.querySelectorAll('[data-sub-chip]')[0].dataset.subChip,'Market');
 }
 renderEntry(h.root,h.ctx,{type:'transfer',accountId:'bank'});
 assert.equal(h.root.querySelectorAll('[data-kind]').length,0);
 assert.ok(h.root.controls.toAccountId);
});

test('income context uses selected pay cycle, actual booked income, and last matching source',async()=>{
 const C=await import('./core.js'),s=C.createState();s.demo=true;s.settings.demoDate='2027-01-10';s.settings.expectedIncome=100000;s.accounts.push({id:'bank',name:'Bank',currency:'USD',opening:0});
 for(const [date,amount,payee] of [['2026-12-20',10000,'Employer'],['2026-12-27',40000,'Employer'],['2027-01-05',5000,'Other']])C.addTransaction(s,{type:'income',date,amount,currency:'USD',accountId:'bank',payee});
 const c=incomeEntryContext(s,{date:'2027-01-10',payee:'employer'});assert.equal(c.received,45000);assert.equal(c.outstanding,55000);assert.equal(c.last.amount,40000);
 assert.equal(incomeEntryContext(s,{date:'2026-12-26',payee:'Employer'}).received,10000);
 const h=harness(s);renderEntry(h.root,h.ctx,{type:'income',accountId:'bank'});assert.match(h.root.innerHTML,/Income this cycle/);assert.match(h.root.innerHTML,/Still expected/);
 h.ctx.privacy=true;renderEntry(h.root,h.ctx,{type:'income',accountId:'bank'});assert.doesNotMatch(h.root.innerHTML,/\$450|\$550/);
});
test('refund context counts previous linked merchant returns and reimbursements, not the edited refund',async()=>{
 const C=await import('./core.js'),s=C.createState();s.demo=true;s.settings.demoDate='2026-12-28';s.accounts.push({id:'bank',name:'Bank',currency:'USD',opening:100000});
 const expense=C.addTransaction(s,{type:'expense',date:'2026-12-20',amount:10000,currency:'USD',accountId:'bank',payee:'Shop',categoryId:'groceries'});
 const r=C.addTransaction(s,{type:'refund',date:'2026-12-21',amount:2000,currency:'USD',accountId:'bank',payee:'Shop',categoryId:'groceries',refundOf:expense.id});
 C.addTransaction(s,{type:'refund',date:'2026-12-22',amount:1000,currency:'USD',accountId:'bank',payee:'Insurance',categoryId:'groceries',refundOf:expense.id,reimbursement:true});
 assert.deepEqual(refundEntryContext(s,expense),{original:10000,prior:3000,remaining:7000});
 assert.deepEqual(refundEntryContext(s,expense,r.id),{original:10000,prior:1000,remaining:9000});
 const h=harness(s);renderEntry(h.root,h.ctx,{type:'refund',accountId:'bank'});assert.match(h.root.innerHTML,/Link original expense/);
 renderEntry(h.root,h.ctx,{type:'refund',refundOf:expense.id});assert.match(h.root.innerHTML,/Refundable · USD/);assert.match(h.root.innerHTML,/\$70/);
});

test('reimbursement autofill calculates the complete USD expense and blank cancels reimbursement',async()=>{
 const C=await import('./core.js'),s=demoState();s.accounts.push({id:'cash-lbp',name:'Cash LBP',currency:'LBP',opening:10000000,kind:'cash',fx:'89500'});
 const h=harness(s);renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries',accountId:'cash-lbp'});
 assert.equal(h.root.querySelector('[data-reimburse-full]').disabled,true);assert.equal(h.root.controls.reimbursementExpected.disabled,true);h.root.querySelector('[data-reimburse-full]').click();assert.equal(h.root.controls.reimbursementExpected.value,'');
 h.root.set('amount','895000');h.root.controls.amount.dispatchEvent({type:'input'});assert.equal(h.root.querySelector('[data-reimburse-full]').disabled,false);assert.equal(h.root.controls.reimbursementExpected.disabled,false);h.root.set('fx','89500');h.root.set('payee','QA shop');
 h.root.querySelector('[data-reimburse-full]').click();assert.equal(h.root.controls.reimbursementExpected.value,'10');
 h.root.querySelector('[data-reimburse-full]').click();assert.equal(h.root.controls.reimbursementExpected.value,'');h.root.submit();assert.equal(h.state.transactions.at(-1).reimbursementExpectedUSD,undefined);
});

 test('expense, income and refund require amount and category but permit no payee or subcategory',()=>{
  const h=harness(demoState());
  for(const type of ['expense','income','refund']){
   renderEntry(h.root,h.ctx,{type,accountId:'bank'});h.root.set('amount','4.32');
   assert.equal(h.root.querySelector('[data-save-another]').disabled,true);
   const cat=type==='income'?'incomeCategoryId':'categoryId';
   h.root.set(cat,type==='income'?'demo-salary':'groceries');h.root.controls[cat].onchange();
   assert.equal(h.root.querySelector('[data-save-another]').disabled,false);
   h.root.set('date','');h.root.controls.date.onchange();assert.equal(h.root.controls.date.value,h.ctx.date);
   h.root.set('accountId','');h.root.controls.accountId.onchange();assert.equal(h.root.controls.accountId.value,'bank');
   h.root.submit();const tx=h.state.transactions.at(-1);assert.equal(tx.type,type);assert.equal(tx.payee,'');assert.equal(tx.amount,432);assert.equal(tx.accountId,'bank');assert.equal(tx.date,h.ctx.date);
   assert.equal(tx.subcategory,undefined);assert.equal(tx.incomeSubcategory,undefined);
   renderEntry(h.root,h.ctx,{transactionId:tx.id});assert.equal(h.root.controls.payee.value,'');
  }
 });

test('tip field is disabled until expense entry and rejects a tip greater than total',()=>{
 const h=harness(demoState());renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries'});const tip=h.root.controls.tipAmount,amount=h.root.controls.amount;
 assert.equal(tip.disabled,true);h.root.set('amount','20');amount.dispatchEvent({type:'input'});assert.equal(tip.disabled,false);
 tip.value='25';tip.dispatchEvent({type:'input'});assert.equal(tip.value,'');
 tip.value='5';tip.dispatchEvent({type:'input'});assert.equal(tip.value,'5');
 tip.value='50';tip.dispatchEvent({type:'input'});assert.equal(tip.value,'5');
 h.root.set('amount','2');amount.dispatchEvent({type:'input'});assert.throws(()=>h.root.submit(),/cannot exceed/);
 tip.value='2';tip.dispatchEvent({type:'input'});h.root.submit();assert.equal(h.state.transactions.at(-1).tipAmount,200);
});

test('amount dashboard uses actual category budget without including the draft or leaking private values',()=>{
 const h=harness(demoState());
 renderEntry(h.root,h.ctx,{type:'expense',categoryId:'dining-out'});
 assert.match(h.root.innerHTML,/pf-amount-budget/);
 assert.match(h.root.innerHTML,/\$41 \/ \$200/);
 assert.match(h.root.innerHTML,/21% used/);
 assert.match(h.root.innerHTML,/data-amount-preview aria-hidden="true">0\.<span class="pf-amount-cents">00/);
 renderEntry(h.root,h.ctx,{type:'expense'});
 assert.doesNotMatch(h.root.innerHTML,/class="pf-amount-budget"/);
 renderEntry(h.root,h.ctx,{type:'income'});
 assert.doesNotMatch(h.root.innerHTML,/class="pf-amount-budget"/);
 h.ctx.privacy=true;
 renderEntry(h.root,h.ctx,{type:'expense',categoryId:'dining-out'});
 assert.doesNotMatch(h.root.innerHTML,/class="pf-amount-budget"/);
});

test('split category choices exclude every selection in other allocations; duplicate submission is rejected',()=>{
 const h=harness(demoState());renderEntry(h.root,h.ctx,{type:'expense',categoryId:'groceries',accountId:'cash'});
 const optionsFor=i=>h.root.innerHTML.match(new RegExp('<select name="splitCategory'+i+'"[^>]*>([\\s\\S]*?)</select>'))?.[1]||'';
 h.root.set('amount','100');h.root.querySelector('[data-split-toggle]').click();
 assert.doesNotMatch(optionsFor(1),/value="groceries"/);
 h.root.set('splitAmount0','40');h.root.set('splitCategory1','home');h.root.controls.splitCategory1.onchange();
 assert.doesNotMatch(optionsFor(0),/value="home"/);h.root.set('splitAmount1','25');h.root.querySelector('[data-split-add]').click();
 assert.doesNotMatch(optionsFor(2),/value="(?:groceries|home)"/);
 h.root.set('splitCategory2','health');h.root.controls.splitCategory2.onchange();
 assert.doesNotMatch(optionsFor(0),/value="health"/);assert.doesNotMatch(optionsFor(1),/value="health"/);
 h.root.set('splitAmount2','35');h.root.set('splitCategory2','home');
 assert.throws(()=>h.root.submit(),/different category/);
});
