import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createState,demoState,favoriteCategories,setFavoriteCategories,validateState} from './core.js';
import {createStore,addCategory} from './settings.js';
const unesc=s=>s.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
const attr=(s,k)=>{const r=s.match(new RegExp('(?:^|\\s)'+k+'="([^"]*)"'));return r?unesc(r[1]):'';};
class Node {
 constructor(value='',type=''){this.value=value;this.type=type;this.checked=false;this.hidden=false;this.dataset={};this.style={};}
 addEventListener(k,fn){this['on'+k]=fn;}
 click(){this.onclick?.({preventDefault(){}});}
 scrollIntoView(){}
 focus(){}
}
class Root {
 constructor(){this.dataset={};this.style={};this.handlers={};this.classList={add(){}};}
 addEventListener(k,fn){this.handlers[k]=fn;}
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
 const dnames=['entry-back','reveal-entry','link-existing','unlink-bill','refund','delete','create-account','new-account','edit-account','account-expense','account-transfer','account-adjustment','archive-account','restore-account','delete-account','account-fx'];
 
 for(const m of html.matchAll(/<button\b([^>]*)>/g)){
   const n=new Node(); const attrs=[...m[1].matchAll(/\bdata-([\w-]+)(?:="([^"]*)")?/g)];
   for(const [,name,value] of attrs){const key=name.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());n.dataset[key]=unesc(value||''); (this.buttons['[data-'+name+']']??=[]).push(n)}
   n.disabled=/\bdisabled\b/.test(m[1]);
 }
 }
 get innerHTML(){return this.html;}
 querySelector(s){if(s==='form')return this.form;if(s==='.quick-add-scroll')return this.scroll??={scrollTop:0};if(s==='.quick-add-error')return this.err;if(s==='.pf-entry-error'||s==='[data-transaction-error]')return this.err;if(s.startsWith('[name='))return this.controls[s.slice(6,-1)];const n=this.buttons[s];return Array.isArray(n)?n[0]:n||null;}
 querySelectorAll(s){const n=this.buttons[s];return Array.isArray(n)?n:n?[n]:[];}
 set(name,value){this.controls[name].value=value;}
 submit(){this.form.onsubmit({preventDefault(){}});if(!this.err.hidden)throw Error(this.err.textContent);}
}

test('favourites are stable, capped, unique, persisted with backups and separate from demo',()=>{
 const s=createState(),defaults=favoriteCategories(s).map(x=>x.id);assert.equal(defaults.length,6);assert.equal(s.settings.favoriteCategoryIds,undefined);
 addCategory(s,'Pets');const id=s.categories.at(-1).id;
 setFavoriteCategories(s,[id,...defaults.slice(0,5)]);assert.equal(favoriteCategories(s)[0].id,id);assert.equal(validateState(s),true);
 assert.throws(()=>setFavoriteCategories(s,[id,id,...defaults.slice(0,4)]));
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const store=createStore({storage});store.getState();store.save(s);const backup=store.backup();assert.deepEqual(JSON.parse(backup).state.settings.favoriteCategoryIds,[id,...defaults.slice(0,5)]);
 store.enterDemo();assert.notEqual(favoriteCategories(store.getState())[0].id,id);store.exitDemo();assert.equal(favoriteCategories(store.getState())[0].id,id);
 const state=store.getState();state.categories.find(c=>c.id===id).archived=true;assert.equal(favoriteCategories(state).length,6);assert.ok(!favoriteCategories(state).some(c=>c.id===id));
 state.categories=state.categories.filter(c=>c.id!==id);assert.deepEqual(favoriteCategories(state).map(c=>c.id),defaults);
});
test('actual app buttons open category history, selected expense, all categories, income and transfer',async()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const store=createStore({storage});const real=store.getState();store.enterDemo();const sample=store.getState();
 for(let i=1;i<=25;i++)addCategory(sample,'Test category '+i);store.save(sample);const last=sample.categories.at(-1).id,initial=JSON.stringify([...map]);let dialog=null,route,scroll=0;
 class Dialog extends Root{setAttribute(){}showModal(){this.open=true}close(){this.open=false;this.handlers.close?.()}remove(){if(dialog===this)dialog=null}tap(data){this.handlers.click({target:{closest:()=>({dataset:data})}})}}
 const app=new Root(),nav=new Root(),toast=new Root(),body={dataset:{},append(d){dialog=d}};
 Object.assign(globalThis,{localStorage:storage,document:{querySelector:s=>({'#app':app,'#nav':nav,'#toast':toast})[s],createElement:()=>new Dialog(),body,addEventListener(){}},window:{addEventListener(){},scrollTo(_,y){scroll=y},scrollY:0,confirm:()=>true},history:{pushState:s=>{route=s},replaceState:s=>{route=s}},location:{protocol:'file:',pathname:'/',search:''},requestAnimationFrame:fn=>fn()});
 const tapNav=key=>nav.querySelectorAll('[data-route]').find(b=>b.dataset.route===key).click();
 try{
  await import('./app.js');
  assert.equal(app.querySelectorAll('[data-category]').length,6);assert.equal(app.querySelectorAll('[data-category-add]').length,6);
  app.querySelectorAll('[data-category]').find(b=>b.dataset.category==='home').click();assert.equal(route.name,'categories');assert.equal(route.categoryId,'home');assert.match(app.innerHTML,/Transactions/);
  assert.match(app.innerHTML,/<header><button[^>]+data-category-home>‹ Home<\/button>/);
  app.querySelector('[data-category-home]').click();assert.equal(route.name,'home');
  app.querySelectorAll('[data-category]').find(b=>b.dataset.category==='home').click();
  app.querySelector('[data-category-back]').click();assert.equal(route.name,'categories');assert.equal(route.categoryId,undefined);
  assert.match(app.innerHTML,/<header><button[^>]+data-category-home>‹ Home<\/button>/);
  app.querySelector('[data-category-home]').click();assert.equal(route.name,'home');
  assert.equal(JSON.stringify([...map]),initial);
  app.querySelectorAll('[data-category-add]').find(b=>b.dataset.categoryAdd==='home').click();assert.deepEqual(route.options,{type:'expense',categoryId:'home'});assert.equal(app.controls.categoryId.value,'home');
  app.querySelector('[data-entry-back]').click();assert.equal(route.name,'home');
  tapNav('entry');assert.ok(dialog.open);assert.equal(dialog.querySelectorAll('[data-quick-category]').length,sample.categories.length);assert.match(dialog.innerHTML,/Other expense categories/);assert.match(dialog.innerHTML,/<footer class="quick-add-footer">/);assert.equal(JSON.stringify([...map]),initial);
  assert.match(dialog.innerHTML,/data-quick-favourites/);dialog.tap({quickFavourites:''});assert.equal(route.name,'favourites');
  assert.match(app.innerHTML,/‹ Add transaction/);app.querySelector('[data-favourites-back]').click();assert.equal(route.name,'home');assert.ok(dialog.open);
  dialog.tap({quickCategory:last});assert.equal(route.options.categoryId,last);assert.equal(app.controls.categoryId.value,last);app.querySelector('[data-entry-back]').click();
  tapNav('entry');dialog.tap({quickKind:'income'});assert.equal(route.options.type,'income');assert.match(app.innerHTML,/Save income/);app.querySelector('[data-entry-back]').click();
  tapNav('entry');dialog.tap({quickKind:'transfer'});assert.equal(route.options.type,'transfer');assert.match(app.innerHTML,/To account/);app.querySelector('[data-entry-back]').click();
  assert.equal(JSON.stringify([...map]),initial);
  tapNav('entry');dialog.tap({quickEdit:''});dialog.tap({quickCategory:'groceries'});dialog.tap({quickCategory:last});dialog.tap({quickSave:''});
  assert.ok(dialog.open);assert.equal(favoriteCategories(store.getState()).at(-1).id,last);assert.equal(store.getState().transactions.length,sample.transactions.length);assert.ok(app.querySelectorAll('[data-category-add]').some(b=>b.dataset.categoryAdd===last));
  dialog.tap({quickClose:''});assert.equal(dialog,null);
  store.exitDemo();assert.deepEqual(store.getState(),real);store.enterDemo();
 }finally{for(const k of ['localStorage','document','window','history','location','requestAnimationFrame'])delete globalThis[k]}
});
test('flat category plus has no frame and picker footer is outside scroll region',()=>{
 const css=readFileSync(new URL('./styles.css',import.meta.url),'utf8');
 assert.match(css,/\.category-add\{[^}]*background:transparent[^}]*border-radius:0/);
 assert.match(css,/\.quick-add-scroll\{[^}]*min-height:0;overflow-y:auto/);
 assert.match(css,/\.quick-add-footer\{flex:none/);
 assert.match(css,/\.quick-add-dialog\[open\]\{display:flex;flex-direction:column/);
});
