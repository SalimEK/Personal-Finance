import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {renderView} from './views.js';
const date='2026-12-28';
function fixture(){
 const state=C.demoState();state.transactions=[];state.payees=['Market','Unused'];
 state.accounts.push({id:'lb-test',name:'QA LBP',kind:'cash',currency:'LBP',opening:5000000,fx:'89500'});
 const exp=(fields={})=>C.addTransaction(state,{type:'expense',date,amount:10000,currency:'USD',categoryId:'groceries',accountId:'cash',payee:'Market',...fields});
 exp({allocations:[{categoryId:'groceries',amount:7000},{categoryId:'home',subcategory:'Maintenance',amount:3000}],payments:[{accountId:'cash',amount:6000},{accountId:'lb-test',amount:3580000,fx:'89500'}]});
 exp({amount:1790000,currency:'LBP',fx:'89500',accountId:'lb-test',payee:'market'});
 const original=exp({date:'2026-11-28',amount:5000,categoryId:'health',payee:'Old doctor'});
 C.addTransaction(state,{type:'refund',date,amount:3000,currency:'USD',categoryId:'health',accountId:'bank',refundOf:original.id,reimbursement:true});
 return state;
}
function harness(state,privacy=false){
 const events={};
 const root={classList:{add(){}},querySelector(){return null},querySelectorAll(selector){
  if(selector==='[data-report-filter]')return ['category','account','payee','subcategory','group'].map(key=>({dataset:{reportFilter:key},value:'',addEventListener(_,fn){events[key]=value=>{this.value=value;fn({})}}}));
  return [];
 },innerHTML:'',prepend(){throw Error('Unexpected render error')}};
 const ctx={state,date,privacy,onChange(){},navigate(){},openEntry(){}};
 const render=()=>renderView('reports',root,ctx);render();
 const change=(k,v)=>events[k](v);
 const section=()=>root.innerHTML.split('<h2>Breakdown by ')[1]?.split('</section>')[0]||'';
 return {root,ctx,render,change,section};
}
test('each breakdown selector renders a chart and signed list that update with filters',()=>{
 const s=fixture(),h=harness(s);
 for(const group of ['category','subcategory','payee','account']){
  h.change('group',group);const section=h.section();assert.match(section,new RegExp('data-report-pie="'+group+'"'));assert.match(section,/conic-gradient\(/);if(group==='subcategory'){assert.match(section,/Net spending/);assert.match(section,/\$90/);assert.doesNotMatch(section,/Net credit/)}else{assert.match(section,/Positive net spending/);assert.match(section,/\$120/);assert.match(section,/Net credit/);assert.match(section,/Negative amounts/)}assert.doesNotMatch(section,/Unused/);
 }
 h.change('group','category');h.change('category','groceries');
 assert.match(h.section(),/\$90/);assert.doesNotMatch(h.section(),/Maintenance|Net credit|Health/);
 h.change('category','');h.change('account','lb-test');h.change('group','account');
 assert.match(h.section(),/QA LBP/);assert.match(h.section(),/\$60/);assert.doesNotMatch(h.section(),/Net credit/);
 h.change('account','');h.change('group','payee');h.change('payee','market');
 assert.match(h.section(),/Market/);assert.match(h.section(),/\$120/);assert.doesNotMatch(h.section(),/Old doctor/);
 h.change('payee','');h.change('group','category');
});
test('empty, credit-only and private report charts never invent or disclose slices',()=>{
 const h=harness(fixture());
 h.change('category','health');assert.doesNotMatch(h.section(),/conic-gradient/);assert.match(h.section(),/No positive net spending/);assert.match(h.section(),/Net credit/);
 h.change('category','');h.ctx.privacy=true;h.render();assert.match(h.section(),/Chart hidden in Private mode/);assert.doesNotMatch(h.section(),/conic-gradient|Net credit|\$120|\$30|background:/);
 h.change('category','clothing');assert.match(h.section(),/No matching spending/);assert.doesNotMatch(h.section(),/finance-donut/);h.change('category','');
});
