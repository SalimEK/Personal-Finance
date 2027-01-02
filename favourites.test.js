import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.js';
import {createStore,renamePayee,renameSubcategory} from './settings.js';
import {renderFavourites,favouriteStar,toggleFavouriteFromView} from './favourites.js';
import {renderView} from './views.js';
const fixture=()=>{
 const s=C.createState();s.accounts.push({id:'cash',name:'Cash USD',currency:'USD',opening:10000,kind:'cash'},{id:'bank',name:'Bank',currency:'USD',opening:0,kind:'checking'});
 let t=C.addTransaction(s,{type:'expense',amount:2000,accountId:'cash',currency:'USD',categoryId:'groceries',subcategory:'Supermarket',payee:'Barber',note:'Haircut',tipAmount:200,date:'2026-12-01'});
 return {s,t};
};
test('favourite never adds to ledger and remains after original edited or deleted',()=>{
 const {s,t}=fixture(),before=JSON.stringify(s.transactions),balances=C.accountBalances(s),f=C.toggleFavourite(s,t.id);
 assert.equal(JSON.stringify(s.transactions),before);assert.deepEqual(C.accountBalances(s),balances);
 const template=C.favouriteTemplate(s,f.id);assert.equal(template.tipAmount,200);assert.equal(template.note,'Haircut');assert.equal(template.date,undefined);assert.equal(template.id,undefined);assert.equal(template.occurrenceId,undefined);
 template.amount=123;assert.equal(C.favouriteTemplate(s,f.id).amount,2000);
 C.updateTransaction(s,t.id,{amount:2100});C.deleteTransaction(s,t.id);assert.ok(C.validateState(s));assert.equal(C.favouriteTemplate(s,f.id).amount,2000);
 C.removeFavourite(s,f.id);assert.equal(s.favouriteTransactions.length,0);
});
test('star toggles saved transactions, but cannot create favourite for transfer fee, refund or adjustment',()=>{
 const {s,t}=fixture(),f=C.toggleFavourite(s,t.id);assert.ok(f.id);assert.equal(C.toggleFavourite(s,t.id),null);assert.equal(s.favouriteTransactions.length,0);
 for(const type of ['refund','adjustment'])assert.equal(C.canFavourite({type}),false);
 assert.equal(C.canFavourite({type:'expense',transferFeeOf:'t'}),false);
 const x=C.saveTransferWithFee(s,{type:'transfer',accountId:'cash',toAccountId:'bank',amount:1000,currency:'USD',date:'2026-12-01'},{amount:50,categoryId:'other',payee:'Bank'});
 const transfer=s.transactions.find(t=>t.type==='transfer');
 const fav=C.toggleFavourite(s,transfer.id);assert.equal(fav.template.transferFee.amount,50);assert.equal(fav.template.toAccountId,'bank');assert.ok(C.validateState(s));
});
test('rename and delete favourite leave ledger unchanged; list renames update saved template',()=>{
 const {s,t}=fixture(),f=C.toggleFavourite(s,t.id);C.renameFavourite(s,f.id,'Hair cut shortcut');
 renamePayee(s,'Barber','Hair stylist');renameSubcategory(s,'groceries','Supermarket','Market shop');
 assert.equal(C.favouriteTemplate(s,f.id).payee,'Hair stylist');assert.equal(C.favouriteTemplate(s,f.id).subcategory,'Market shop');
 assert.equal(s.favouriteTransactions[0].name,'Hair cut shortcut');
 assert.throws(()=>C.renameFavourite(s,f.id,'  '),/required/);assert.ok(C.validateState(s));
});
test('old backups and JSON round trip support favourites; malformed snapshots rejected',()=>{
 const {s,t}=fixture();delete s.favouriteTransactions;assert.ok(C.validateState(s));const f=C.toggleFavourite(s,t.id);
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)},store=createStore({storage,makeEmpty:()=>s});
 store.getState();const backup=store.backup();assert.deepEqual(store.parseBackup(backup).state.favouriteTransactions,s.favouriteTransactions);
 const invalid=JSON.parse(backup);invalid.state.favouriteTransactions[0].template.amount=-1;assert.throws(()=>store.parseBackup(JSON.stringify(invalid)));
 assert.ok(C.validateState(store.getState()));assert.equal(store.getState().favouriteTransactions[0].id,f.id);
});
test('favourites Add transaction page renders shortcut and click opens draft; private mode hides amount',()=>{
 const {s,t}=fixture(),f=C.toggleFavourite(s,t.id),listeners={},opened=[];
 const root={classList:{add(){}},querySelector(){return null},querySelectorAll(q){if(q==='[data-use-favourite]')return [{dataset:{useFavourite:f.id},addEventListener(event,fn){listeners[event]=fn}}];return []}};
 const ctx={state:s,privacy:false,openEntry(o){opened.push(o)},navigate(){},onChange(){}};
 renderFavourites(root,ctx);assert.match(root.innerHTML,/Favourites/);assert.match(root.innerHTML,/Barber/);assert.match(root.innerHTML,/\$20/);
 listeners.click();assert.deepEqual(opened,[{favoriteId:f.id}]);assert.equal(s.transactions.length,1);
 renderFavourites(root,{...ctx,privacy:true});assert.doesNotMatch(root.innerHTML,/\$20/);
 assert.match(favouriteStar(s,t),/aria-pressed="true"/);
});
test('activity transaction star uses state mutation and never posts money',()=>{
 const {s,t}=fixture();let changed;
 const root={classList:{add(){}},querySelector(){return null},querySelectorAll(){return []},innerHTML:''};
 renderView('activity',root,{state:s,date:'2026-12-01',selectedDate:'2026-12-01',privacy:false,onChange(){},openEntry(){},navigate(){}});
 assert.match(root.innerHTML,/data-favourite-transaction/);assert.match(root.innerHTML,/aria-label="Add to favourites"/);
 toggleFavouriteFromView({state:s,onChange(v){changed=v}},t.id);
 assert.deepEqual(changed.transactions,s.transactions);assert.equal(changed.favouriteTransactions.length,1);
 assert.equal(s.favouriteTransactions.length,0);
});
