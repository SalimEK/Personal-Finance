/** Local data and settings for Stamilevo: Finance. No third parties, no financial data in source. */
import * as Core from './core.js';
// Stable legacy storage and backup identifiers: renaming them would orphan existing records.
const ROOT='personal-finance.v1.', PREF=ROOT+'preferences', REV=1, BACKUP='personal-finance-backup';
const copy=v=>JSON.parse(JSON.stringify(v));
const modeKey=mode=>ROOT+mode;
const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const str=(v,name,max=200)=>{let x=String(v??'').trim();if(!x||x.length>max)throw Error(name+' is required (maximum '+max+' characters).');return x};
const validPrefs=p=>isObject(p)&&['standard','private'].includes(p.privacy)&&['real','demo'].includes(p.activeMode)&&Number.isInteger(p.reminderLeadDays)&&p.reminderLeadDays>=0&&p.reminderLeadDays<=30;
const defaultPrefs=()=>({privacy:'standard',activeMode:'real',reminderLeadDays:3,lastBackup:null,lastBackups:{},licenseAccepted:null});
export function createStore({storage=globalThis.localStorage,makeEmpty=Core.createState,makeDemo=Core.demoState,validate=Core.validateState,now=()=>new Date().toISOString()}={}){
 if(!storage)throw Error('Local storage is unavailable. Do not enter financial records until storage is available.');
 let reads={}, revisions=new WeakMap();
 const check=s=>{if(!isObject(s)||validate(s)!==true)throw Error('Invalid financial record. Nothing was changed.');return s};
 const readPrefs=()=>{let raw=storage.getItem(PREF);if(raw===null)return defaultPrefs();let p;try{p=JSON.parse(raw)}catch{throw Error('Preferences could not be read. Existing financial records were not changed.')}if(!validPrefs(p))throw Error('Invalid preferences. Existing records were not changed.');return {...defaultPrefs(),...p}};
 const writePrefs=p=>{if(!validPrefs(p))throw Error('Invalid preferences.');storage.setItem(PREF,JSON.stringify(p));return copy(p)};
 const envelope=(mode,init=true)=>{
  let raw=storage.getItem(modeKey(mode));
  if(raw===null){if(!init)return null;let state=copy(mode==='demo'?makeDemo():makeEmpty());state.demo=mode==='demo';check(state);let record={schema:REV,revision:0,mode,updatedAt:now(),state};storage.setItem(modeKey(mode),JSON.stringify(record));return record}
  let record;try{record=JSON.parse(raw)}catch{throw Error('Saved data could not be read. It has not been overwritten. Restore a verified backup to recover.')}
  if(!isObject(record)||record.schema!==REV||record.mode!==mode||!Number.isSafeInteger(record.revision)||record.revision<0||record.state?.demo!==(mode==='demo'))throw Error('Saved data has an unsupported format. It has not been overwritten.');
  check(record.state);return record;
 };
 const mode=()=>readPrefs().activeMode;
 const getState=()=>{let m=mode(),r=envelope(m),s=copy(r.state);reads[m]=r.revision;revisions.set(s,{mode:m,revision:r.revision});return s};
 const save=state=>{
  let m=mode(),record=envelope(m),snapshot=revisions.get(state),expected=snapshot?.revision??reads[m];
  if(snapshot&&snapshot.mode!==m)throw Error('You switched between demo and your records. Reopen this screen before saving.');
  if(expected!==undefined&&record.revision!==expected)throw Error('Records changed in another window. Reopen the screen to review them and try again.');
  if(state.demo!==(m==='demo'))throw Error('Demo and personal records cannot be mixed.');
  let next=copy(state);check(next);let replacement={schema:REV,revision:record.revision+1,mode:m,updatedAt:now(),state:next};
  // One write per financial operation. Quota/security errors propagate; existing record remains.
  storage.setItem(modeKey(m),JSON.stringify(replacement));reads[m]=replacement.revision;
  revisions.set(state,{mode:m,revision:replacement.revision});return copy(next);
 };
 const update=mutator=>{let draft=getState(),result=mutator(draft);return save(isObject(result)&&Array.isArray(result.transactions)?result:draft)};
 const parseBackup=text=>{
  if(typeof text!=='string'||text.length>50_000_000)throw Error('Backup is too large or unreadable.');
  let obj;try{obj=JSON.parse(text)}catch{throw Error('This is not a valid JSON backup.')}
  if(!isObject(obj)||obj.format!==BACKUP||obj.schema!==REV||!['real','demo'].includes(obj.mode)||obj.state?.demo!==(obj.mode==='demo'))throw Error('This is not a supported Stamilevo: Finance backup.');
  check(obj.state);return {mode:obj.mode,createdAt:obj.createdAt,state:copy(obj.state),transactions:obj.state.transactions.length,accounts:obj.state.accounts.length,bills:obj.state.bills.length};
 };
 const restoreBackup=text=>{
  let parsed=parseBackup(text),m=mode();if(parsed.mode!==m)throw Error('This backup belongs to '+(parsed.mode==='demo'?'demo data':'personal records')+'. Switch to the matching mode first.');
  // Explicit restore replaces a complete validated dataset. Allow recovery from corrupt storage,
  // while preserving the old raw data if possible, and never clear it prematurely.
  let old=storage.getItem(modeKey(m)),r=0;try{r=envelope(m,false)?.revision??0}catch{}
  if(old!==null)storage.setItem(ROOT+'before-restore.'+m,old);
  let replacement={schema:REV,revision:r+1,mode:m,updatedAt:now(),state:copy(parsed.state)};
  storage.setItem(modeKey(m),JSON.stringify(replacement));reads[m]=replacement.revision;return copy(replacement.state);
 };
 return {
  getState,save,update,getMode:mode,getPreferences:()=>copy(readPrefs()),
  setPreferences:patch=>{if(!isObject(patch)||'activeMode'in patch)throw Error('Use the explicit demo controls to change datasets.');return writePrefs({...readPrefs(),...patch})},
  enterDemo(){envelope('demo');return writePrefs({...readPrefs(),activeMode:'demo'})},
  exitDemo(){envelope('real');return writePrefs({...readPrefs(),activeMode:'real'})},
  resetDemo(){if(mode()!=='demo')throw Error('Switch to demo first.');let state=copy(makeDemo());state.demo=true;check(state);getState();return save(state)},
  backup(){let state=getState();return JSON.stringify({format:BACKUP,schema:REV,mode:mode(),createdAt:now(),state},null,2)},
  parseBackup,restoreBackup,
  recordBackupVerified(){let p=readPrefs(),m=mode(),record={mode:m,verifiedAt:now()};return writePrefs({...p,lastBackup:record,lastBackups:{...(p.lastBackups??{}),[m]:record}})},
  storageKey:modeKey
 };
}

const FIELDS=['id','type','date','amount','currency','fx','accountId','accountAmount','toAccountId','toAmount','usdMinor','categoryId','subcategory','payee','note','occurrenceId','refundOf','direction','savingsContribution','fixed','createdAt','updatedAt'];
const NUMBERS=new Set(['amount','accountAmount','toAmount','usdMinor']);
const BOOLS=new Set(['savingsContribution','fixed']);
const FORMULA=/^[\s]*[=+\-@]|^['\t\r\n]/;
function excelSafe(value){let s=String(value??'');return FORMULA.test(s)?"'"+s:s}
function excelDecode(s){return s.startsWith("'")&&FORMULA.test(s.slice(1))?s.slice(1):s}
const csvCell=s=>'"'+String(s).replaceAll('"','""')+'"';
const ordered=v=>Array.isArray(v)?v.map(ordered):isObject(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])])):v;
const same=(a,b)=>JSON.stringify(ordered(a))===JSON.stringify(ordered(b));
/** CSV includes readable columns and exact transaction JSON; JSON backup is still required for all state. */
export function exportTransactionsCSV(state){
 let rows=[['dataset',...FIELDS,'accountName','categoryName','toAccountName','recordJSON']];
 for(let t of state.transactions){
  let account=state.accounts.find(a=>a.id===t.accountId)?.name??'',category=state.categories.find(c=>c.id===t.categoryId)?.name??'',dest=state.accounts.find(a=>a.id===t.toAccountId)?.name??'';
  rows.push([state.demo?'demo':'real',...FIELDS.map(k=>NUMBERS.has(k)||BOOLS.has(k)?String(t[k]??''):excelSafe(t[k])),excelSafe(account),excelSafe(category),excelSafe(dest),JSON.stringify(t)]);
 }
 return '\uFEFF'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
export function parseCSV(text){
 if(typeof text!=='string'||text.length>20_000_000)throw Error('CSV is too large or unreadable.');
 text=text.replace(/^\uFEFF/,'');let rows=[],row=[],field='',quoted=false,closed=false;
 const fieldEnd=()=>{row.push(field);field='';closed=false};
 const rowEnd=()=>{fieldEnd();if(row.some(x=>x!==''))rows.push(row);row=[];if(rows.length>100001)throw Error('Too many rows in one CSV import.')};
 for(let i=0;i<text.length;i++){
  let c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}else field+=c;continue}
  if(c===','){fieldEnd();continue}
  if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;rowEnd();continue}
  if(closed)throw Error('Unexpected character after quoted CSV field.');
  if(c==='"'){if(field!=='')throw Error('Unexpected CSV quote.');quoted=true;continue}
  field+=c;
 }
 if(quoted)throw Error('Unclosed quoted CSV field.');
 if(row.length||field||closed)rowEnd();
 return rows;
}
export function previewCSV(text,state,validate=Core.validateState){
 let [headers,...rows]=parseCSV(text);if(!headers)throw Error('CSV is empty.');
 const required=['dataset','id','type','date','amount','currency','accountId'];
 if(new Set(headers).size!==headers.length||required.some(k=>!headers.includes(k)))throw Error('Use the app’s transaction CSV format. Required header fields are missing or duplicated.');
 let draft=copy(state),ids=new Map(draft.transactions.map(t=>[t.id,t])),added=0,duplicates=0;
 for(let i=0;i<rows.length;i++){
  let row=rows[i];if(row.length!==headers.length)throw Error('CSV row '+(i+2)+' has the wrong number of columns.');
  let at=k=>headers.includes(k)?row[headers.indexOf(k)]:'';
  if(at('dataset')!==(state.demo?'demo':'real'))throw Error('CSV dataset does not match the current personal/demo mode.');
  let t={},record=at('recordJSON');
  if(record){
   try{t=JSON.parse(record)}catch{throw Error('Invalid transaction record JSON on row '+(i+2)+'.')}
   if(!isObject(t))throw Error('Invalid transaction record on row '+(i+2)+'.');
   for(let k of FIELDS)if(headers.includes(k)&&String(t[k]??'')!==(NUMBERS.has(k)||BOOLS.has(k)?at(k):excelDecode(at(k))))throw Error('Transaction columns and record JSON disagree on row '+(i+2)+'. Remove the recordJSON cell only for a deliberately edited new row.');
  }else{
   for(let k of FIELDS){let v=at(k);if(v==='')continue;if(NUMBERS.has(k)){if(!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v)))throw Error('Invalid '+k+' on CSV row '+(i+2)+'.');t[k]=Number(v)}else if(BOOLS.has(k)){if(v!=='true'&&v!=='false')throw Error('Invalid '+k+' on CSV row '+(i+2)+'.');t[k]=v==='true'}else t[k]=excelDecode(v)}
  }
  if(!t.id)throw Error('Missing transaction ID on CSV row '+(i+2)+'.');
  if(ids.has(t.id)){let old=ids.get(t.id);if(record?same(old,t):FIELDS.every(k=>!headers.includes(k)||String(old[k]??'')===String(t[k]??''))){duplicates++;continue}throw Error('Transaction ID conflict on row '+(i+2)+'. No records were imported.')}
  if(record){
   if(t.occurrenceId&&draft.billStatuses[t.occurrenceId])throw Error('A linked occurrence already has an incompatible saved status. Resolve it before importing.');
   draft.transactions.push(t);
  }else{
   let before=draft.transactions.length;
   t=Core.addTransaction(draft,t);
   if(draft.transactions.length===before)throw Error('A different payment already settles this bill occurrence.');
  }
  ids.set(t.id,t);added++;
  if(t.payee&&!draft.payees.some(p=>Core.payeeKey(p)===Core.payeeKey(t.payee)))draft.payees.push(t.payee);
 }
 if(validate(draft)!==true)throw Error('Invalid imported transactions.');
 return {state:draft,added,duplicates};
}

const uuid=()=>globalThis.crypto?.randomUUID?.()??'custom-'+Date.now()+'-'+Math.random().toString(36).slice(2);
const caseSame=(a,b)=>String(a).trim().toLocaleLowerCase()===String(b).trim().toLocaleLowerCase();
export function addCategory(state,name){name=str(name,'Category');if(state.categories.some(c=>caseSame(c.name,name)))throw Error('Category already exists.');state.categories.push({id:uuid(),name,icon:'wallet',color:'#5b7da9',subcategories:[]});return state}
export function renameCategory(state,id,name){name=str(name,'Category');let c=state.categories.find(x=>x.id===id);if(!c)throw Error('Category not found.');if(state.categories.some(x=>x.id!==id&&caseSame(x.name,name)))throw Error('Category already exists.');c.name=name;return state}
export function deleteCategory(state,id,presetIds=Core.createState().categories.map(x=>x.id)){
 if(presetIds.includes(id))throw Error('Preset categories cannot be deleted.');
 let c=state.categories.find(x=>x.id===id);if(!c)throw Error('Category not found.');
 if(state.transactions.some(t=>t.categoryId===id||t.occurrence?.categoryId===id)||state.bills.some(t=>t.categoryId===id)||Object.values(state.occurrenceSnapshots??{}).some(o=>o.categoryId===id)||Object.hasOwn(state.budgets,id)||Object.values(state.budgetPeriods??{}).some(p=>Object.hasOwn(p.budgets??{},id)))c.archived=true;
 else state.categories=state.categories.filter(x=>x.id!==id);
 return state;
}
export function addSubcategory(state,id,name){name=str(name,'Subcategory');let c=state.categories.find(x=>x.id===id);if(!c)throw Error('Category not found.');if(c.subcategories.some(x=>caseSame(x,name)))throw Error('Subcategory already exists.');c.subcategories.push(name);return state}
export function renameSubcategory(state,id,old,name){name=str(name,'Subcategory');let c=state.categories.find(x=>x.id===id);if(!c?.subcategories.includes(old))throw Error('Subcategory not found.');if(c.subcategories.some(x=>x!==old&&caseSame(x,name)))throw Error('Subcategory already exists.');c.subcategories=c.subcategories.map(x=>x===old?name:x);for(let r of [...state.transactions,...state.bills,...Object.values(state.occurrenceSnapshots??{}),...state.transactions.map(t=>t.occurrence).filter(Boolean)])if(r.categoryId===id&&r.subcategory===old)r.subcategory=name;return state}
export function deleteSubcategory(state,id,name){let c=state.categories.find(x=>x.id===id);if(!c?.subcategories.includes(name))throw Error('Subcategory not found.');if(Core.createState().categories.find(x=>x.id===id)?.subcategories?.includes(name))throw Error('Preset subcategories cannot be deleted.');for(let r of [...state.transactions,...state.bills,...Object.values(state.occurrenceSnapshots??{}),...state.transactions.map(t=>t.occurrence).filter(Boolean)])if(r.categoryId===id&&r.subcategory===name)delete r.subcategory;c.subcategories=c.subcategories.filter(x=>x!==name);return state}
export function addPayee(state,name){name=str(name,'Payee');if(state.payees.some(x=>Core.payeeKey(x)===Core.payeeKey(name)))throw Error('Payee already exists.');state.payees.push(name);return state}
export function renamePayee(state,old,name){name=str(name,'Payee');const key=Core.payeeKey(old);if(!state.payees.some(x=>Core.payeeKey(x)===key))throw Error('Payee not found.');if(state.payees.some(x=>Core.payeeKey(x)!==key&&Core.payeeKey(x)===Core.payeeKey(name)))throw Error('Payee already exists.');state.payees=Core.uniquePayees(state.payees.map(x=>Core.payeeKey(x)===key?name:x));for(let r of [...state.transactions,...state.bills,...Object.values(state.occurrenceSnapshots??{}),...state.transactions.map(t=>t.occurrence).filter(Boolean)])if(Core.payeeKey(r.payee)===key)r.payee=name;return state}
export function deletePayee(state,name){state.payees=state.payees.filter(x=>Core.payeeKey(x)!==Core.payeeKey(name));return state}

const LEGAL=[
 ['Ownership and license','Stamilevo: Finance is proprietary software. Copyright © 2026 Salim El Khoury. All rights reserved. A limited, revocable, non-exclusive, non-transferable license is granted for personal, non-commercial use. You retain ownership of your financial records. No right is granted to reproduce, redistribute, sell, sublicense, rebrand or commercially exploit this application. Restrictions on reverse engineering and unauthorized training of AI systems apply to the extent permitted by applicable law and do not override mandatory legal rights.'],
 ['Privacy and storage','Stamilevo: Finance stores financial records inside your browser on your device. It has no bank connection, no account registration, no analytics or external financial-data service. Your app host may receive ordinary webpage request metadata. Demo records are kept separate from your records. Private mode conceals amounts in the app display; it is not encryption or a device lock. Protect your device and choose a private location for backups. Deleting browser data, uninstalling, or browser storage eviction may remove records. A verified external backup is essential.'],
 ['No financial advice','Stamilevo: Finance is an organizational tool, not accounting, tax, legal, investment or financial advice. Scheduled charges are unverified until you confirm them. Always reconcile accounts and check important totals against your own statements. The app is offered as is, subject to mandatory law; no guarantee of uninterrupted service, accuracy, data preservation or fitness for a particular purpose is made. Liability is limited only as applicable law permits.'],
 ['Applicable law and updates','Lebanese law applies, subject to mandatory laws and rights that cannot be waived in the place of use. The owner reserves future commercialization and changes to terms. New versions may include revised terms. Terms version 1.0. Copyright notices and any third-party notices supplied with the app remain intact.']
];
const el=(tag,cls,text)=>{let n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const btn=(text,fn,kind='secondary')=>{let b=el('button','pf-setting-button '+kind,text);b.type='button';b.addEventListener('click',fn);return b};
const para=(text,cls='pf-setting-help')=>el('p',cls,text);
const node=(parent,...children)=>{parent.append(...children);return parent};
const card=(root,title,desc)=>{let c=el('section','pf-setting-card');c.append(el('h2',null,title));if(desc)c.append(para(desc));root.append(c);return c};
const field=(label,type='text',value='')=>{let wrap=el('label','pf-setting-field');let inp=el('input');inp.type=type;inp.value=value;wrap.append(el('span',null,label),inp);return {wrap,inp}};
const dollar=n=>(Number(n||0)/100).toFixed(2);
function usdMinor(v){return Core.parseMoney(v,'USD')}
function saveDownload(name,text,type){
 const url=URL.createObjectURL(new Blob([text],{type}));let a=document.createElement('a');a.href=url;a.download=name;a.style.display='none';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function filePicker(accept,onPick){let f=el('input');f.type='file';f.accept=accept;f.hidden=true;f.addEventListener('change',async()=>{let file=f.files?.[0];if(file)await onPick(file);f.value=''});return f}
function confirmLine(container,message,action,notify){container.replaceChildren(para(message));let yes=btn('Confirm',()=>{try{action();container.replaceChildren()}catch(e){notify(e,true)}},'primary'),no=btn('Cancel',()=>container.replaceChildren());container.append(node(el('div','pf-setting-actions'),yes,no))}
function validAmountInput(input,min,max,step='1'){input.min=String(min);if(max!==undefined)input.max=String(max);input.step=step;input.inputMode=step==='1'?'numeric':'decimal';return input}

export async function checkAppUpdate(version,url='./version.json'){
 if(globalThis.navigator?.onLine===false)throw Error('You are offline. Try again when online.');
 let fresh=new URL(url,globalThis.location?.href??'https://localhost/');fresh.searchParams.set('_check',String(Date.now()));let r=await fetch(fresh,{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw Error('Could not check for a newer version. Try again when online.');let j=await r.json();let latest=j.version??j.build;
 if(!['string','number'].includes(typeof latest))throw Error('The update version could not be verified.');
 const a=String(latest).split('.').map(Number),b=String(version).split('.').map(Number);let newer=String(latest)!==String(version);if(a.every(Number.isFinite)&&b.every(Number.isFinite)){newer=false;for(let i=0;i<Math.max(a.length,b.length);i++){let d=(a[i]??0)-(b[i]??0);if(d){newer=d>0;break;}}}return {latest:String(latest),available:newer};
}

// Wait for a complete installation before permitting activation. Never clear user storage.
export async function waitForUpdate(registration, timeoutMs=20000){
 if(!registration)throw Error('Offline updater is unavailable. Close and reopen the app, then retry.');
 if(registration.waiting)return registration.waiting;
 return new Promise((resolve,reject)=>{
  let worker, timer, done=false;
  const finish=(err,result)=>{if(done)return;done=true;clearTimeout(timer);registration.removeEventListener('updatefound',inspect);worker?.removeEventListener('statechange',inspect);err?reject(err):resolve(result)};
  const inspect=()=>{
   if(registration.waiting)return finish(null,registration.waiting);
   if(registration.installing!==worker&&registration.installing){worker?.removeEventListener('statechange',inspect);worker=registration.installing;worker.addEventListener('statechange',inspect)}
   if(worker?.state==='redundant')return finish(Error('Update could not be installed. Please try again later.'));
   if(worker?.state==='installed'&&registration.waiting)return finish(null,registration.waiting);
  };
  timer=setTimeout(()=>finish(Error('The new files are not ready yet. Please try again in a few minutes.')),timeoutMs);
  registration.addEventListener('updatefound',inspect);inspect();
  Promise.resolve().then(()=>registration.update()).then(inspect).catch(e=>finish(e));
 });
}
export async function activateUpdate(registration, serviceWorker, timeoutMs=20000){
 const waiting=await waitForUpdate(registration,timeoutMs);
 return new Promise((resolve,reject)=>{
  let timer;
  const finish=err=>{clearTimeout(timer);serviceWorker.removeEventListener('controllerchange',changed);err?reject(err):resolve()};
  const changed=()=>finish();
  serviceWorker.addEventListener('controllerchange',changed,{once:true});timer=setTimeout(()=>finish(Error('Update is still activating. Close and reopen Stamilevo: Finance to finish.')),timeoutMs);
  try{waiting.postMessage({type:'SKIP_WAITING'})}catch(e){finish(e)}
 });
}

export function renderSettings(root,{store,onChange=()=>{},version='1.0.0',onNavigate=()=>{},listsOnly=false}={}){
 let host=el('div','pf-settings');root.replaceChildren(host);
 let heading=node(el('header','pf-settings-heading'),btn('‹ Back',()=>onNavigate(listsOnly?'more':'home')),el('h1',null,listsOnly?'Categories & Payees':'Settings'));
 host.append(heading);
 let notice=el('p','pf-setting-notice');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');notice.hidden=true;host.append(notice);
 function notify(message,error=false){notice.textContent=message?.message??String(message);notice.hidden=false;notice.classList.toggle('error',error)}
 const run=fn=>{try{return fn()}catch(e){notify(e,true)}};
 const refresh=(message)=>{let expanded=[...host.querySelectorAll('details[open]')].map(d=>d.dataset.detail).filter(Boolean),top=window.scrollY;onChange();if(host.isConnected)renderSettings(root,{store,onChange,version,onNavigate,listsOnly});for(let d of root.querySelectorAll('details'))if(expanded.includes(d.dataset.detail))d.open=true;requestAnimationFrame(()=>window.scrollTo(0,top));if(message){let n=root.querySelector('.pf-setting-notice');if(n){n.textContent=message;n.hidden=false;}}};
 const edit=(fn,message='Saved.')=>run(()=>{store.update(fn);refresh(message)});
 let state,prefs,mode;
 try{prefs=store.getPreferences();mode=store.getMode();state=store.getState()}catch(e){notify(e,true);state=null;mode=store.getMode();prefs=store.getPreferences()}
 const isDemo=mode==='demo';

 if(listsOnly){
 let lists=card(host,'Transaction lists','Manage categories, subcategories and payees centrally. Renaming keeps existing records connected. Presets are retained. Removing a referenced category archives it rather than changing financial history.');
 if(state){
  let catNew=field('New category');lists.append(catNew.wrap,btn('Add category',()=>edit(s=>addCategory(s,catNew.inp.value))));
  let presets=Core.createState().categories;
  for(let c of state.categories){
   let details=el('details','pf-setting-details');details.dataset.detail='category:'+c.id;details.append(el('summary',null,c.name+(c.archived?' (Archived)':'')));let body=el('div','pf-setting-detail-body');details.append(body);lists.append(details);
   let preset=presets.find(x=>x.id===c.id);
   if(preset)body.append(para('Preset category'));
   else{
    let name=field('Category name','text',c.name);body.append(name.wrap,btn('Rename category',()=>edit(s=>renameCategory(s,c.id,name.inp.value))));
    let confirm=el('div','pf-setting-confirm');body.append(btn(c.archived?'Restore category':'Remove category',()=>{if(c.archived)edit(s=>{s.categories.find(x=>x.id===c.id).archived=false;return s});else confirmLine(confirm,'Remove this custom category? Linked records are preserved and the category is archived when referenced.',()=>{store.update(s=>deleteCategory(s,c.id));refresh('Category removed or archived.')},notify)},'danger'),confirm);
   }
   let subNew=field('New subcategory');body.append(subNew.wrap,btn('Add subcategory',()=>edit(s=>addSubcategory(s,c.id,subNew.inp.value))));
   for(let sub of c.subcategories){
    let row=el('div','pf-setting-list-row');if(preset?.subcategories?.includes(sub))row.append(el('span',null,sub+' · Preset'));else{
     let name=field('Subcategory','text',sub);let confirmation=el('div','pf-setting-confirm');row.append(name.wrap,node(el('div','pf-setting-actions'),btn('Rename',()=>edit(s=>renameSubcategory(s,c.id,sub,name.inp.value))),btn('Remove',()=>confirmLine(confirmation,'Remove this custom subcategory? Existing records keep the parent category but will no longer have this subcategory. No transactions will be deleted.',()=>{store.update(s=>deleteSubcategory(s,c.id,sub));refresh('Subcategory removed.')},notify),'danger')),confirmation);
    }body.append(row)
   }
  }
  let payees=el('details','pf-setting-details');payees.dataset.detail='payees';payees.append(el('summary',null,'Payees'));let body=el('div','pf-setting-detail-body');payees.append(body);lists.append(payees);
  let pNew=field('New payee');body.append(pNew.wrap,btn('Add payee',()=>edit(s=>addPayee(s,pNew.inp.value))));
  for(let payee of Core.uniquePayees(state.payees)){let p=field('Payee','text',payee),confirm=el('div','pf-setting-confirm');body.append(node(el('div','pf-setting-list-row'),p.wrap,node(el('div','pf-setting-actions'),btn('Rename',()=>edit(s=>renamePayee(s,payee,p.inp.value))),btn('Remove',()=>confirmLine(confirm,'Remove this payee from suggestions? Historical transactions keep their original payee.',()=>{store.update(s=>deletePayee(s,payee));refresh('Payee removed from suggestions.')},notify),'danger')),confirm))}
 }

  return host;
 }

 let plan=card(host,'Pay cycle','Set your payday and monthly targets. Expected salary is a plan, not money received.');
 if(state){
  let payday=field('Payday (day of month)','number',state.settings.payday),income=field('Expected monthly income (USD)','number',dollar(state.settings.expectedIncome)),savings=field('Monthly savings target (USD)','number',dollar(state.settings.savingsTarget));
  validAmountInput(payday.inp,1,31);validAmountInput(income.inp,0,undefined,'.01');validAmountInput(savings.inp,0,undefined,'.01');
  let form=el('form','pf-setting-form');form.append(payday.wrap,income.wrap,savings.wrap);if(prefs.privacy==='private'){income.wrap.hidden=savings.wrap.hidden=true;let reveal=btn('Show planned amounts',()=>{let shown=!income.wrap.hidden;income.wrap.hidden=savings.wrap.hidden=shown;reveal.textContent=shown?'Show planned amounts':'Hide planned amounts'});form.append(reveal)}let save=btn('Save pay cycle',()=>{},'primary');save.type='submit';form.append(save);
  form.addEventListener('submit',e=>{e.preventDefault();edit(s=>{let p=Number(payday.inp.value);if(!Number.isInteger(p)||p<1||p>31)throw Error('Payday must be between 1 and 31.');s.settings.payday=p;s.settings.expectedIncome=usdMinor(income.inp.value);s.settings.savingsTarget=usdMinor(savings.inp.value);return s})});plan.append(form);
 }

 let privacy=card(host,'Privacy','Choose how amounts appear while using the app. Private mode is display privacy only; it does not encrypt data or lock the device.');
 let choice=el('div','pf-setting-segments');for(let [value,label] of [['standard','Standard'],['private','Private']]){let b=btn(label,()=>run(()=>{store.setPreferences({privacy:value});refresh('Privacy preference saved.')}),prefs.privacy===value?'primary':'secondary');b.setAttribute('aria-pressed',String(prefs.privacy===value));choice.append(b)}privacy.append(choice);

 let reminders=card(host,'Reminders','Upcoming or overdue bills can be shown inside the app. No bank confirmation or background delivery is assumed; web notifications are not guaranteed.');
 let lead=field('Show reminders this many days before due date','number',prefs.reminderLeadDays);validAmountInput(lead.inp,0,30);
 reminders.append(lead.wrap,btn('Save reminder preferences',()=>run(()=>{let n=Number(lead.inp.value);if(!Number.isInteger(n)||n<0||n>30)throw Error('Choose between 0 and 30 days.');store.setPreferences({reminderLeadDays:n});refresh('Reminder preference saved.')}),'primary'));

 let backup=card(host,'Backup & restore','Export a JSON backup, then open it in Files to verify that it was saved. Keep it in a private folder such as iCloud Drive. Backups are not encrypted. The app cannot verify an external copy for you.');
 let last=prefs.lastBackups?.[mode]??prefs.lastBackup;backup.append(para(last&&last.mode===mode?'You confirmed a safe copy on '+new Date(last.verifiedAt).toLocaleDateString()+'.':'No safe copy confirmed yet.','pf-setting-state'));
 let restorePreview=el('div','pf-setting-confirm'),restoreFile=filePicker('.json,application/json',async f=>{
  try{if(f.size>50_000_000)throw Error('Backup is too large.');let raw=await f.text(),p=store.parseBackup(raw);if(p.mode!==mode)throw Error('Switch to '+(p.mode==='demo'?'Demo':'Personal')+' mode to restore this backup.');
   confirmLine(restorePreview,'Restore '+p.accounts+' accounts, '+p.transactions+' transactions and '+p.bills+' bills from '+(p.mode==='demo'?'demo':'personal')+' backup? This replaces only the current dataset. Export your current records first.',()=>{store.restoreBackup(raw);refresh('Backup restored.')},notify);
  }catch(e){notify(e,true)}
 });
 backup.append(btn(isDemo?'Export demo JSON backup':'Export JSON backup',()=>run(()=>{saveDownload('stamilevo-finance-'+mode+'-'+new Date().toISOString().slice(0,10)+'.json',store.backup(),'application/json');notify('Export requested. Open the file in Files to verify it was saved.')}),'primary'),btn('Confirm external copy verified',()=>run(()=>{store.recordBackupVerified();refresh('External backup confirmation recorded.')})),btn('Restore backup',()=>restoreFile.click()),restoreFile,restorePreview,para('Restoring replaces records on this device only after you confirm. A local pre-restore copy is retained if storage allows. Demo and personal backups cannot be mixed.'));

 let csv=card(host,'CSV transactions','Export transactions for analysis in a spreadsheet. Import transaction CSVs in this app’s own format; use matching account/category IDs. JSON is required for complete backups.');
 let csvPreview=el('div','pf-setting-confirm'),csvFile=filePicker('.csv,text/csv',async f=>{
  try{let raw=await f.text(),p=previewCSV(raw,store.getState());confirmLine(csvPreview,'Import '+p.added+' new transactions? '+p.duplicates+' identical IDs will be skipped. Existing records will not be replaced.',()=>{store.update(s=>previewCSV(raw,s).state);refresh('CSV import completed.')},notify)}catch(e){notify(e,true)}
 });
 csv.append(btn('Export transaction CSV',()=>run(()=>saveDownload('stamilevo-finance-'+mode+'-transactions.csv',exportTransactionsCSV(store.getState()),'text/csv;charset=utf-8')),'primary'),btn('Import transaction CSV',()=>csvFile.click()),csvFile,csvPreview,para('Amounts use integer minor units (USD cents, LBP pounds). The recordJSON column preserves actual FX, account debits, bill links and timestamps. Imported rows must pass financial and reference validation.'));

 let storage=card(host,'Storage protection','Records are kept locally in this browser. Browser data deletion or eviction can remove them.');
 let storageStatus=para('Checking browser storage protection…','pf-setting-state');storage.append(storageStatus);
 async function storageCheck(request=false){try{if(!navigator.storage?.persisted){storageStatus.textContent='Persistent storage status is not available on this browser.';return}let ok=request&&navigator.storage.persist?await navigator.storage.persist():await navigator.storage.persisted();storageStatus.textContent=ok?'Persistent storage granted by browser.':'Persistent storage has not been granted. Keep verified external backups.'}catch{storageStatus.textContent='Storage protection status could not be checked.'}}
 storageCheck();storage.append(btn('Request persistent storage',()=>storageCheck(true)));

 let demo=card(host,'Demo data',isDemo?'You are using fictional demo records. Your personal data is separate and unchanged.':'Explore a complete fictional dataset without entering personal financial information. Personal records will not be modified.');
 if(isDemo){
  demo.append(btn('Exit demo · return to my records',()=>run(()=>{store.exitDemo();onChange();onNavigate('home')}),'primary'));
  let dConfirm=el('div','pf-setting-confirm');demo.append(btn('Reset demo data',()=>confirmLine(dConfirm,'Replace only your demo data with the original sample records?',()=>{store.resetDemo();refresh('Demo reset.')},notify),'danger'),dConfirm);
 }else demo.append(btn('Explore demo',()=>run(()=>{store.enterDemo();onChange();onNavigate('home')}),'primary'));

 let updates=card(host,'Application updates','Version '+version);
 let updateStatus=para('Updates are applied only when you choose.','pf-setting-state'),apply=btn('Apply update',async()=>{apply.disabled=true;updateStatus.textContent='Applying update…';try{let registration=await navigator.serviceWorker?.getRegistration();await activateUpdate(registration,navigator.serviceWorker);location.reload()}catch(e){apply.disabled=false;updateStatus.textContent=e.message}},'primary');apply.hidden=true;
 updates.append(btn('Check for updates',async()=>{updateStatus.textContent='Checking…';apply.hidden=true;try{let info=await checkAppUpdate(version);if(info.available){updateStatus.textContent='Preparing version '+info.latest+'…';let registration=await navigator.serviceWorker?.getRegistration();await waitForUpdate(registration);updateStatus.textContent='Version '+info.latest+' is ready to apply.';apply.hidden=false}else{updateStatus.textContent='You have the latest available version.'}}catch(e){updateStatus.textContent=e.message}}),updateStatus,apply);
 
 let legal=card(host,'License & privacy','Stamilevo: Finance · Copyright © 2026 Salim El Khoury · Terms version 1.0');
 let doc=el('details','pf-setting-details');doc.dataset.detail='legal';doc.append(el('summary',null,'Read license, privacy & safety terms'));for(let [t,p] of LEGAL){doc.append(el('h3',null,t),para(p))}legal.append(doc);
 let accepted=prefs.licenseAccepted;legal.append(para(accepted?.version==='1.0'?'Terms accepted on '+new Date(accepted.date).toLocaleDateString()+'.':'Terms have not yet been acknowledged.'),btn('Acknowledge terms v1.0',()=>run(()=>{store.setPreferences({licenseAccepted:{version:'1.0',date:new Date().toISOString()}});refresh('License acknowledgement recorded.')})));
 host.append(para('Stamilevo: Finance · Local records · No default password','pf-setting-footer'));
 return host;
}
