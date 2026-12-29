import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore,backupReminderStatus,renderSettings} from './settings.js';
const memory=()=>{const data=new Map();return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)}};
const at=(y,m,d,h=12)=>new Date(y,m-1,d,h).toISOString();

test('backup reminder is off by default, enabled due immediately, and export alone never verifies',()=>{
 const storage=memory(),store=createStore({storage,now:()=>at(2026,12,29)});store.getState();
 const original=storage.getItem(store.storageKey('real'));
 assert.deepEqual(store.getBackupReminder(),{interval:'off',days:0,due:false,verifiedAt:null});
 store.setBackupReminder('weekly');assert.equal(store.getBackupReminder().due,true);
 store.backup();assert.equal(store.getBackupReminder().due,true);
 store.recordBackupVerified();assert.equal(store.getBackupReminder().due,false);
 assert.equal(storage.getItem(store.storageKey('real')),original);
 assert.throws(()=>store.setBackupReminder('daily'),/Off, Weekly or Monthly/);
 store.setBackupReminder('off');assert.equal(store.getBackupReminder().due,false);
});

test('weekly and monthly intervals become due at the intended local calendar day across month, DST, and year boundaries',()=>{
 let now=at(2026,12,26,23);const store=createStore({storage:memory(),now:()=>now});store.setBackupReminder('weekly');store.recordBackupVerified();
 now=at(2027,1,1,8);assert.equal(store.getBackupReminder().due,false);
 now=at(2027,1,2,0);assert.equal(store.getBackupReminder().due,true);
 store.setBackupReminder('monthly');assert.equal(store.getBackupReminder().due,false);
 now=at(2027,1,24);assert.equal(store.getBackupReminder().due,false);
 now=at(2027,1,25,0);assert.equal(store.getBackupReminder().due,true);
 now=at(2027,3,7,23);store.setBackupReminder('weekly');store.recordBackupVerified();
 now=at(2027,3,13);assert.equal(store.getBackupReminder().due,false);
 now=at(2027,3,14,0);assert.equal(store.getBackupReminder().due,true);
});

test('demo verification, reminder preference, and restore never affect the personal reminder',()=>{
 let now=at(2026,12,1);const storage=memory(),store=createStore({storage,now:()=>now});
 store.setBackupReminder('weekly');store.recordBackupVerified();const real=store.getPreferences().lastBackups.real;
 store.enterDemo();assert.equal(store.getBackupReminder().due,false);assert.equal(store.getBackupReminder().interval,'off');
 store.setBackupReminder('monthly');assert.equal(store.getBackupReminder().due,true);
 store.recordBackupVerified();const backup=store.backup();assert.equal(store.getBackupReminder().due,false);
 now=at(2026,12,8);assert.equal(store.getBackupReminder().due,false);
 store.restoreBackup(backup);assert.equal(store.getBackupReminder().due,true);
 store.exitDemo();assert.equal(store.getBackupReminder().interval,'weekly');assert.equal(store.getBackupReminder().due,true);assert.deepEqual(store.getPreferences().lastBackups.real,real);
 assert.equal(store.getPreferences().backupReminderByMode.demo,'monthly');
});

test('backup includes active interval but never carries a verification claim; legacy backup retains destination reminder',()=>{
 const source=createStore({storage:memory(),now:()=>at(2026,12,28)});source.setBackupReminder('monthly');source.recordBackupVerified();
 const file=JSON.parse(source.backup());assert.equal(file.preferences.backupReminderInterval,'monthly');assert.equal(file.preferences.lastBackups,undefined);
 const dest=createStore({storage:memory(),now:()=>at(2026,12,29)});dest.setBackupReminder('weekly');dest.recordBackupVerified();
 dest.restoreBackup(JSON.stringify(file));assert.equal(dest.getBackupReminder().interval,'monthly');assert.equal(dest.getBackupReminder().due,true);
 delete file.preferences.backupReminderInterval;dest.setBackupReminder('weekly');dest.restoreBackup(JSON.stringify(file));assert.equal(dest.getBackupReminder().interval,'weekly');
 file.preferences.backupReminderInterval='never';assert.throws(()=>dest.restoreBackup(JSON.stringify(file)),/invalid preferences/);
 assert.equal(dest.getBackupReminder().interval,'weekly');
});

test('legacy preference data remains readable; mismatched, malformed and future receipts never incorrectly dismiss reminders',()=>{
 const storage=memory(),mode='real',now=at(2026,12,29),store=createStore({storage,now:()=>now});
 storage.setItem('personal-finance.v1.preferences',JSON.stringify({activeMode:'real',privacy:'standard',reminderLeadDays:3,lastBackup:{mode:'real',verifiedAt:at(2026,12,27)}}));
 assert.equal(store.getBackupReminder().interval,'off');store.setBackupReminder('weekly');assert.equal(store.getBackupReminder().due,false);
 for(const last of [{mode:'demo',verifiedAt:now},{mode:'real',verifiedAt:'invalid'},{mode:'real',verifiedAt:at(2027,2,1)},null]){
  assert.equal(backupReminderStatus({backupReminderByMode:{real:'weekly'},lastBackup:last},mode,now).due,true);
 }
});

class El{
 constructor(tag){this.tagName=tag;this.children=[];this.listeners={};this.textContent='';this.hidden=false;this.attrs={};this.style={};this.dataset={};this.classList={toggle(){},add(){}};this.isConnected=true;}
 append(...n){this.children.push(...n)}replaceChildren(...n){this.children=n}setAttribute(k,v){this.attrs[k]=v}addEventListener(k,fn){this.listeners[k]=fn}
 click(){this.listeners.click?.({preventDefault(){}})}remove(){}scrollIntoView(){this.scrolled=true;}
 find(fn){if(fn(this))return this;for(const n of this.children){const x=n.find?.(fn);if(x)return x}}
 querySelectorAll(){return []}querySelector(s){if(s==='.pf-setting-notice')return this.find(e=>e.className==='pf-setting-notice');return null}
}
test('Settings backup section offers frequency and explicit confirmation, with no automatic verification',()=>{
 const store=createStore({storage:memory(),now:()=>at(2026,12,29)}),root=new El('root');
 globalThis.document={createElement:tag=>new El(tag),body:new El('body')};globalThis.window={scrollY:0,scrollTo(){}};globalThis.requestAnimationFrame=fn=>fn();
 try{
  renderSettings(root,{store,focusSection:'backup'});
  let section=()=>root.find(x=>x.id==='backup-settings');assert.ok(section().scrolled);
  const button=text=>section().find(x=>x.tagName==='button'&&x.textContent===text);
  assert.equal(button('Off').attrs['aria-pressed'],'true');button('Weekly').click();
  assert.equal(store.getBackupReminder().due,true);assert.equal(button('Weekly').attrs['aria-pressed'],'true');
  assert.ok(section().find(x=>x.textContent==='Backup reminder: external copy due.'));
  button('Confirm external copy verified').click();assert.equal(store.getBackupReminder().due,false);
  assert.ok(!section().find(x=>x.textContent==='Backup reminder: external copy due.'));
 }finally{for(const k of ['document','window','requestAnimationFrame'])delete globalThis[k]}
});

test('actual Home shows only a due reminder and tapping it opens the backup settings section',async()=>{
 const storage=memory(),store=createStore({storage});store.getState();store.setBackupReminder('weekly');
 const clickHandlers={},routes=[];
 class Root extends El{
  constructor(){super('root');}
  querySelectorAll(sel){return sel==='[data-backup-reminder]'&&this.innerHTML?.includes('data-backup-reminder')?[{addEventListener(_,fn){clickHandlers.backup=fn}}]:[]}
 }
 const app=new Root(),nav=new Root(),toast=new Root(),body=new El('body');let back;
 globalThis.localStorage=storage;globalThis.document={querySelector:s=>({'#app':app,'#nav':nav,'#toast':toast})[s],createElement:tag=>new El(tag),body,addEventListener(){}};
 globalThis.window={addEventListener(name,fn){if(name==='popstate')back=fn},scrollY:0,scrollTo(){}};globalThis.history={replaceState:s=>routes.push(s),pushState:s=>routes.push(s)};
 globalThis.location={protocol:'file:',pathname:'/',search:''};globalThis.requestAnimationFrame=fn=>fn();
 try{
  await import('./app.js?backup-reminder-test');
  assert.match(app.innerHTML,/Backup reminder · No verified copy/);assert.ok(clickHandlers.backup);
  clickHandlers.backup();assert.equal(routes.at(-1).name,'settings');assert.equal(routes.at(-1).focusSection,'backup');
  assert.ok(app.find(x=>x.id==='backup-settings')?.scrolled);
  store.recordBackupVerified();back({state:{name:'home'}});assert.doesNotMatch(app.innerHTML,/data-backup-reminder/);
  store.enterDemo();back({state:{name:'home'}});assert.doesNotMatch(app.innerHTML,/data-backup-reminder/);
 }finally{for(const k of ['localStorage','document','window','history','location','requestAnimationFrame'])delete globalThis[k]}
});
