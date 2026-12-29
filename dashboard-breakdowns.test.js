import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {dashboardBreakdowns,renderView} from './views.js';

const date='2026-12-28',range={start:'2026-12-27',end:date};
function fixture(){
 const s=C.demoState();s.transactions=[];s.payees=['QA Market','Unused Payee'];
 s.accounts.push({id:'qa-lbp',name:'QA LBP',kind:'cash',currency:'LBP',opening:5000000,fx:'89500'});
 const salary=C.addIncomeCategory(s,'QA Salary'),unused=C.addIncomeCategory(s,'QA Unused Income');
 const expense=(fields={})=>C.addTransaction(s,{type:'expense',date,currency:'USD',amount:10000,accountId:'cash',categoryId:'groceries',payee:'QA Market',...fields});
 const income=(fields={})=>C.addTransaction(s,{type:'income',date,currency:'USD',amount:30000,accountId:'bank',payee:'QA Employer',...fields});
 const original=expense({allocations:[{categoryId:'groceries',amount:7000},{categoryId:'home',subcategory:'Maintenance',amount:3000}],payments:[{accountId:'cash',amount:6000},{accountId:'qa-lbp',amount:3580000,fx:'89500'}]});
 expense({amount:1790000,currency:'LBP',fx:'89500',accountId:'qa-lbp',payee:'qa market'});
 expense({amount:1300,categoryId:'health',payee:''});
 expense({amount:9999,date:'2026-11-27',payee:'Prior vendor'});
 C.addTransaction(s,{type:'refund',date,currency:'USD',amount:1000,accountId:'cash',categoryId:'groceries',payee:'QA Market',refundOf:original.id});
 C.addTransaction(s,{type:'refund',date,currency:'USD',amount:2000,accountId:'bank',categoryId:'groceries',payee:'QA Insurer',refundOf:original.id,reimbursement:true});
 income({incomeCategoryId:salary.id});
 income({accountId:'qa-lbp',currency:'LBP',amount:895000,fx:'89500',incomeCategoryId:salary.id});
 income({amount:5000});
 C.setDefaultExchangeRate(s,'90000');
 return s;
}
const totals=rows=>rows.reduce((n,[,v])=>n+v,0);
const byName=rows=>Object.fromEntries(rows);
test('all spending breakdowns reconcile gross posted expenses and income only, with exact split payments/categories at historical FX',()=>{
 const s=fixture(),report=C.spendingReport(s,range),b=dashboardBreakdowns(s,report);
 assert.equal(report.grossExpenses,13300);assert.equal(report.income,36000);assert.equal(report.expenses,10300);
 for(const group of [b.category,b.subcategory,b.payee])assert.equal(totals(group),13300);
 assert.equal(totals(b.income),36000);
 assert.equal(byName(b.category).Home,3000);
 assert.equal(byName(b.subcategory)['Home · Maintenance'],3000);
 assert.equal(byName(b.payee)['QA Market'],12000);assert.equal(byName(b.payee)['No payee'],1300);
 assert.equal(byName(b.payee)['QA Insurer'],undefined);assert.equal(byName(b.payee)['Unused Payee'],undefined);
 assert.equal(byName(b.income)['QA Salary'],31000);assert.equal(byName(b.income).Uncategorised,5000);assert.equal(byName(b.income)['QA Unused Income'],undefined);
 assert.equal(byName(b.payee)['Prior vendor'],undefined);
 assert.ok(Object.values(b).every(group=>group.every(([,n])=>n>0)));
});
function screen(){
 const events={};
 return {events,classList:{add(){}},querySelectorAll(selector){if(selector==='[data-dashboard-period]')return [{value:'previous',addEventListener(k,fn){events[k]=fn}}];return []},querySelector(){return null},innerHTML:'',prepend(){throw Error('Rendering unexpectedly failed')}};
}
const render=(s,privacy=false)=>{const root=screen();renderView('dashboard',root,{state:s,date,privacy,onChange(){},navigate(){},openEntry(){}});return root};
const section=(html,title)=>html.slice(html.indexOf('<h2>'+title+'</h2>')).split('</section>')[0];
test('four matching charts and lists have nonzero rows, no unused labels; private mode hides gradients, values and monetary ranking',()=>{
 const s=fixture(),html=render(s).innerHTML;
 for(const title of ['Spending by category','Spending by subcategory','Spending by payee','Income by category'])assert.match(section(html,title),/finance-donut/);
 assert.equal((html.match(/conic-gradient\(/g)||[]).length,4);
 assert.doesNotMatch(html,/Unused Payee|QA Unused Income|QA Insurer|Prior vendor/);
 assert.match(section(html,'Spending by payee'),/QA Market[\s\S]*?\$120/);
 const privateHtml=render(s,true).innerHTML;
 assert.doesNotMatch(privateHtml,/conic-gradient|\$120|\$310|\$133/);
 const privatePayees=section(privateHtml,'Spending by payee');assert.ok(privatePayees.indexOf('No payee')<privatePayees.indexOf('QA Market'));
 assert.match(privatePayees,/Chart hidden in Private mode/);
 assert.doesNotMatch(render(C.createState()).innerHTML,/finance-donut/);
});
test('shared period control updates every breakdown together, excluding other-period income and expenses',()=>{
 const s=fixture(),root=render(s);
 root.events.change({}); // fake control chooses previous cycle
 assert.match(section(root.innerHTML,'Spending by payee'),/Prior vendor/);
 assert.doesNotMatch(root.innerHTML,/QA Market|QA Salary/);
 assert.match(section(root.innerHTML,'Income by category'),/No income in this period/);
 // Restore default for future render tests in this process.
});
