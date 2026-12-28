import test from 'node:test';
import assert from 'node:assert/strict';
import {renderEntry,renderAccounts} from './entry.js';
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
 const dnames=['entry-back','refund','delete','create-account','new-account','edit-account','account-expense','account-transfer','account-adjustment','archive-account','restore-account','delete-account','account-fx'];
 for(const name of dnames){if(html.includes('data-'+name))this.buttons['[data-'+name+']']=new Node();}
 for(const m of html.matchAll(/data-(kind|recent|account|tx)="([^"]+)"/g)){const n=new Node();n.dataset[m[1]]=unesc(m[2]);(this.buttons['[data-'+m[1]+']']??=[]).push(n);}
 }
 get innerHTML(){return this.html;}
 querySelector(s){if(s==='form')return this.form;if(s==='.pf-entry-error')return this.err;if(s.startsWith('[name='))return this.controls[s.slice(6,-1)];const n=this.buttons[s];return Array.isArray(n)?n[0]:n||null;}
 querySelectorAll(s){const n=this.buttons[s];return Array.isArray(n)?n:n?[n]:[];}
 set(name,value){this.controls[name].value=value;}
 submit(){this.form.onsubmit({preventDefault(){}});if(!this.err.hidden)throw Error(this.err.textContent);}
}
function harness(state){const root=new Root();const ctx={state,date:state.settings.demoDate||'2026-12-28',privacy:false,onChange(next){validateState(next);ctx.state=next;},navigate(){},openEntry(){},closeEntry(){}};return{root,ctx,get state(){return ctx.state;}}}
test('entry callback saves expense and restores correct budget totals',()=>{const h=harness(demoState());renderEntry(h.root,h.ctx,{type:'expense'});h.root.set('amount','25.50');h.root.set('payee','Test shop');h.root.set('categoryId','groceries');h.root.submit();assert.equal(h.state.transactions.at(-1).amount,2550);assert.equal(derive(h.state).expenses,99950);});
test('transfer callback posts principal without changing total expense',()=>{const h=harness(demoState());renderEntry(h.root,h.ctx,{type:'transfer',accountId:'bank'});h.root.set('toAccountId','wallet');h.root.controls.toAccountId.onchange();h.root.set('amount','25');h.root.submit();assert.equal(h.state.transactions.at(-1).type,'transfer');assert.equal(derive(h.state).expenses,97400);assert.equal(accountBalances(h.state).find(a=>a.id==='wallet').balance,15100);});
test('bill payment posts once and removes reservation',()=>{const h=harness(demoState());const before=derive(h.state);renderEntry(h.root,h.ctx,{occurrenceId:'internet@2027-01-02'});assert.match(h.root.innerHTML,/Actual payment date/);h.root.submit();const after=derive(h.state);assert.equal(after.remainingBills,before.remainingBills-4500);assert.equal(after.expenses,before.expenses+4500);assert.equal(after.available,before.available);});
test('actual foreign currency and native debit are independently preserved',()=>{const h=harness(demoState());renderEntry(h.root,h.ctx,{type:'expense'});h.root.set('currency','LBP');h.root.controls.currency.onchange();h.root.set('amount','895000');h.root.set('accountAmount','11');h.root.set('fx','89500');h.root.set('payee','Demo vendor');h.root.set('categoryId','groceries');h.root.submit();const t=h.state.transactions.at(-1);assert.equal(t.amount,895000);assert.equal(t.currency,'LBP');assert.equal(t.usdMinor,1000);assert.equal(t.accountAmount,1100);assert.equal(t.fx,'89500');});
test('linked refund reduces expense and preserves original association',()=>{const h=harness(demoState());renderEntry(h.root,h.ctx,{type:'refund',refundOf:'current-0'});h.root.set('amount','5');h.root.submit();const t=h.state.transactions.at(-1);assert.equal(t.refundOf,'current-0');assert.equal(derive(h.state).expenses,96900);});
test('empty accounts can be created with no initial income',()=>{const h=harness(createState());renderAccounts(h.root,h.ctx);h.root.querySelector('[data-new-account]').click();h.root.set('name','My wallet');h.root.set('opening','100');h.root.submit();assert.equal(h.state.accounts.length,1);assert.equal(h.state.accounts[0].opening,10000);assert.equal(derive(h.state,h.ctx.date).income,0);});
