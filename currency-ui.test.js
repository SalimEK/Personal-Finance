import test from 'node:test';
import assert from 'node:assert/strict';
import {renderEntry,renderAccounts,calculatorAmount} from './entry.js';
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
 const dnames=['entry-back','reveal-entry','link-existing','unlink-bill','refund','reimbursement','split-toggle','split-add','split-total','duplicate','favourite-entry','payee-picker','sub-manager','entry-history','calc-currency','entry-recurrence','save-another','delete','create-account','new-account','edit-account','account-expense','account-transfer','account-adjustment','account-verify','verification-preview','verification-count','verify-submit','save-checks','reconcile-preview','change-preview','change-calculate','fee-preview','income-category-new','income-subcategory-new','payment-add','payment-total','tag-add','archive-account','restore-account','delete-account','account-fx'];
 for(const name of dnames){if(html.includes('data-'+name))this.buttons['[data-'+name+']']=new Node();}
 for(const m of html.matchAll(/data-(kind|recent|account|tx|calc-key|sub-chip|ledger-group|payment-fill|payment-remove|tag-pick|tag-remove)="([^"]+)"/g)){const n=new Node();n.dataset[m[1].replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=unesc(m[2]);(this.buttons['[data-'+m[1]+']']??=[]).push(n);}
 }
 append(d){this.dialog=d;}
 get innerHTML(){return this.html;}
 querySelector(s){if(s==='form')return this.form;if(s==='.pf-entry-error'||s==='[data-transaction-error]')return this.err;if(s.startsWith('[name='))return this.controls[s.slice(6,-1)];const n=this.buttons[s];return Array.isArray(n)?n[0]:n||null;}
 querySelectorAll(s){const n=this.buttons[s];return Array.isArray(n)?n:n?[n]:[];}
 set(name,value){this.controls[name].value=value;}
 submit(submitter){this.form.onsubmit({preventDefault(){},submitter});if(!this.err.hidden)throw Error(this.err.textContent);}
}
function harness(state){const root=new Root();const ctx={state,date:state.settings.demoDate||'2026-12-28',privacy:false,onChange(next){validateState(next);ctx.state=next;},onListChange(next){validateState(next);ctx.state=next;},navigate(){},openEntry(){},closeEntry(){}};return{root,ctx,get state(){return ctx.state;}}}
import * as C from './core.js';
function fixture(){
 const s=C.createState();s.demo=true;s.settings.demoDate='2026-12-28';C.setDefaultExchangeRate(s,'89500');C.setCurrencyRate(s,'EUR','0.92');
 C.addCurrency(s,'JPY');C.setCurrencyRate(s,'JPY','150');C.addCurrency(s,'KWD');C.setCurrencyRate(s,'KWD','0.307');
 s.accounts=[{id:'usd',name:'Cash USD',currency:'USD',kind:'checking',opening:100000},{id:'lbp',name:'Cash LBP',currency:'LBP',kind:'cash',opening:8950000},{id:'eur',name:'EUR Wallet',currency:'EUR',kind:'digital',opening:100000},{id:'eur2',name:'EUR Card',currency:'EUR',kind:'card',opening:100000},{id:'jpy',name:'JPY Wallet',currency:'JPY',kind:'cash',opening:100000},{id:'kwd',name:'KWD Wallet',currency:'KWD',kind:'cash',opening:100000}];
 return s;
}
const bals=s=>Object.fromEntries(C.accountBalances(s).map(a=>[a.id,a.balance]));
test('currency entry UI selects EUR without a EUR account, and never invents a missing rate',()=>{
 const s=C.createState(),h=harness(s);s.accounts.push({id:'usd',name:'Cash USD',currency:'USD',kind:'cash',opening:10000});
 renderEntry(h.root,h.ctx,{type:'expense',accountId:'usd',categoryId:'home'});
 assert.match(h.root.innerHTML,/value="EUR"/);
 h.root.set('currency','EUR');h.root.controls.currency.onchange();h.root.set('amount','23.50');h.root.set('accountAmount','25.54');h.root.set('payee','EUR vendor');
 assert.equal(h.root.controls.fx.value,'');assert.throws(()=>h.root.submit(),/exchange rate/i);assert.equal(h.state.transactions.length,0);
 h.root.set('fx','0.92');h.root.err.hidden=true;h.root.submit();assert.equal(h.state.transactions[0].usdMinor,2554);assert.equal(bals(h.state).usd,7446);
});
test('entry UI EUR to LBP expense and transfer require two separate actual USD rate fields; editing preserves mapping',()=>{
 const h=harness(fixture()),before=bals(h.state);
 renderEntry(h.root,h.ctx,{type:'expense',accountId:'lbp',categoryId:'groceries'});
 h.root.set('currency','EUR');h.root.controls.currency.onchange();assert.equal(h.root.controls.fxEUR.value,'0.92');assert.equal(h.root.controls.fxLBP.value,'89500');assert.equal(h.root.controls.fx,undefined);
 h.root.set('amount','46.00');h.root.set('accountAmount','4475000');h.root.set('payee','Fictional EUR purchase');h.root.submit();
 const expense=h.state.transactions.at(-1);assert.deepEqual(expense.fx,{EUR:'0.92',LBP:'89500'});assert.equal(expense.usdMinor,5000);assert.equal(bals(h.state).lbp,before.lbp-4475000);
 renderEntry(h.root,h.ctx,{transactionId:expense.id});assert.equal(h.root.controls.fxEUR.value,'0.92');assert.equal(h.root.controls.fxLBP.value,'89500');h.root.set('note','Reviewed');h.root.submit();assert.equal(bals(h.state).lbp,before.lbp-4475000);
 renderEntry(h.root,h.ctx,{type:'transfer',accountId:'eur'});h.root.set('toAccountId','lbp');h.root.controls.toAccountId.onchange();
 assert.equal(h.root.controls.fxEUR.value,'0.92');assert.equal(h.root.controls.fxLBP.value,'89500');
 h.root.set('amount','46');h.root.set('toAmount','4475000');h.root.controls.withTransferFee.checked=true;h.root.controls.withTransferFee.onchange();
 h.root.set('feeAmount','0.92');h.root.set('feeCategoryId','other');h.root.controls.feeCategoryId.onchange();h.root.set('feePayee','Fictional bank');h.root.submit();
 assert.equal(bals(h.state).eur,before.eur-4692);assert.equal(bals(h.state).lbp,before.lbp);
 const fee=h.state.transactions.at(-1);assert.equal(fee.currency,'EUR');assert.equal(fee.fx,'0.92');assert.equal(fee.usdMinor,100);
});
test('split row UI cross EUR/LBP plus same EUR native account use remaining amount without stale FX, exact shared expense',()=>{
 const h=harness(fixture()),before=bals(h.state);
 renderEntry(h.root,h.ctx,{type:'expense',accountId:'eur',categoryId:'home'});
 h.root.set('amount','92');h.root.set('payee','Split fixture');h.root.controls.splitPayment.checked=true;h.root.controls.splitPayment.onchange();
 h.root.set('paymentAccount1','lbp');h.root.controls.paymentAccount1.onchange();h.root.set('paymentAmount0','46');
 assert.equal(h.root.controls.paymentFx1EUR.value,'0.92');assert.equal(h.root.controls.paymentFx1LBP.value,'89500');
 h.root.querySelector('[data-payment-fill]').click();assert.equal(h.root.controls.paymentAmount1.value,'4475000');
 h.root.querySelector('[data-payment-add]').click();h.root.set('paymentAccount2','eur2');h.root.controls.paymentAccount2.onchange();
 h.root.set('paymentAmount1','2237500');h.root.querySelectorAll('[data-payment-fill]').find(b=>b.dataset.paymentFill==='2').click();
 assert.equal(h.root.controls.paymentAmount2.value,'23');h.root.submit();
 const t=h.state.transactions.at(-1);assert.equal(t.amount,9200);assert.equal(t.usdMinor,10000);assert.equal(t.payments.length,3);
 assert.equal(bals(h.state).eur,before.eur-4600);assert.equal(bals(h.state).lbp,before.lbp-2237500);assert.equal(bals(h.state).eur2,before.eur2-2300);
 assert.equal(C.spendingReport(h.state,{accountId:'lbp'}).expenses,2500);
});
test('account UI supports JPY, KWD, EUR with correct minor digits and valuation/adjustment settings',()=>{
 const h=harness(fixture());
 for(const [currency,opening,expected] of [['EUR','12.34',1234],['JPY','1234',1234],['KWD','12.345',12345]]){
  renderAccounts(h.root,h.ctx);h.root.querySelector('[data-new-account]').click();h.root.set('name','Added '+currency);h.root.set('currency',currency);h.root.controls.currency.onchange();h.root.set('opening',opening);h.root.submit();
  const a=h.state.accounts.at(-1);assert.equal(a.currency,currency);assert.equal(a.opening,expected);
  renderAccounts(h.root,h.ctx,a.id);h.root.querySelector('[data-account-adjustment]').click();assert.equal(h.root.controls.adjustFx.value,C.currencyRate(h.state,currency));
  h.root.set('actualBalance','0');h.root.submit();assert.equal(bals(h.state)[a.id],0);
 }
 assert.equal(C.validateState(h.state),true);
});
