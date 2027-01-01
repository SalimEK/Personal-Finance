import { mountExternalImport } from './external-import.js';
import {SPENDING_TYPES,setCategorySpendingType} from './report-lookback.js';
/** Local data and settings for Stamilevo: Finance. No third parties, no financial data in source. */
import * as Core from './core.js';
// Stable legacy storage and backup identifiers: renaming them would orphan existing records.
const ROOT='personal-finance.v1.', PREF=ROOT+'preferences', REV=1, BACKUP='personal-finance-backup';
const copy=v=>JSON.parse(JSON.stringify(v));
const modeKey=mode=>ROOT+mode;
const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const str=(v,name,max=200)=>{let x=String(v??'').trim();if(!x||x.length>max)throw Error(name+' is required (maximum '+max+' characters).');return x};
const BACKUP_INTERVALS={off:0,weekly:7,monthly:30};
const validBackupInterval=v=>typeof v==='string'&&Object.hasOwn(BACKUP_INTERVALS,v);
const validBackupReminderModes=v=>v===undefined||(isObject(v)&&Object.keys(v).every(k=>['real','demo'].includes(k)&&validBackupInterval(v[k])));
const reminderForMode=(p,mode)=>p.backupReminderByMode?.[mode]??'off';
// Count local calendar days, not elapsed hours (DST must not change the due date).
const calendarDay=t=>Date.UTC(t.getFullYear(),t.getMonth(),t.getDate())/86400000;
export function backupReminderStatus(p,mode,now=new Date().toISOString()){
 const interval=reminderForMode(p,mode),days=BACKUP_INTERVALS[interval]??0;
 if(!days)return {interval:'off',days:0,due:false,verifiedAt:null};
 const last=p.lastBackups?.[mode]??(p.lastBackup?.mode===mode?p.lastBackup:null);
 const current=new Date(now),verified=new Date(last?.verifiedAt??NaN);
 const valid=last?.mode===mode&&typeof last.verifiedAt==='string'&&Number.isFinite(verified.getTime())&&Number.isFinite(current.getTime())&&calendarDay(verified)<=calendarDay(current);
 if(!valid)return {interval,days,due:true,verifiedAt:null};
 return {interval,days,due:calendarDay(current)-calendarDay(verified)>=days,verifiedAt:last.verifiedAt};
}
const validPrefs=p=>isObject(p)&&validBackupReminderModes(p.backupReminderByMode)&&['standard','private'].includes(p.privacy)&&['real','demo'].includes(p.activeMode)&&Number.isInteger(p.reminderLeadDays)&&p.reminderLeadDays>=0&&p.reminderLeadDays<=30;
const defaultPrefs=()=>({privacy:'standard',activeMode:'real',reminderLeadDays:3,backupReminderByMode:{},lastBackup:null,lastBackups:{},licenseAccepted:null,licenseAcceptanceHistory:[],importedLegalReceipts:[]});
function safeLegalReceipt(r){
 if(!isObject(r)||r.version!=='1.0'||typeof r.date!=='string'||!Number.isFinite(Date.parse(r.date)))return null;
 const receipt={version:r.version,date:r.date};
 if('fingerprint'in r||'accepted'in r){if(r.accepted!==true||typeof r.fingerprint!=='string'||!/^([a-f0-9]{64})$/i.test(r.fingerprint)||r.application!=='Stamilevo: Finance')return null;Object.assign(receipt,{accepted:true,fingerprint:r.fingerprint,application:r.application})}
 return receipt
}
const validReceipts=rows=>Array.isArray(rows)?rows.map(safeLegalReceipt).filter(Boolean):[];
const uniqueReceipts=rows=>[...new Map(rows.map(r=>[JSON.stringify(r),r])).values()];
function exportedPreferences(p,mode){
 return {privacy:p.privacy,reminderLeadDays:p.reminderLeadDays,...(mode?{backupReminderInterval:reminderForMode(p,mode)}:p.backupReminderInterval!==undefined?{backupReminderInterval:p.backupReminderInterval}:{}),licenseAccepted:safeLegalReceipt(p.licenseAccepted),licenseAcceptanceHistory:validReceipts(p.licenseAcceptanceHistory),importedLegalReceipts:validReceipts(p.importedLegalReceipts)}
}
function parsePreferences(p){
 if(p===undefined)return null; // Version 1 backups before the preferences extension remain supported.
 if(!isObject(p)||(p.backupReminderInterval!==undefined&&!validBackupInterval(p.backupReminderInterval))||!['standard','private'].includes(p.privacy)||!Number.isInteger(p.reminderLeadDays)||p.reminderLeadDays<0||p.reminderLeadDays>30)throw Error('Backup contains invalid preferences. No records were changed.');
 return exportedPreferences(p); // Invalid or foreign legal receipts never become acknowledgements.
}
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
 const saveState=(state,guardAccounts=true)=>{
  let m=mode(),record=envelope(m),snapshot=revisions.get(state),expected=snapshot?.revision??reads[m];
  if(snapshot&&snapshot.mode!==m)throw Error('You switched between demo and your records. Reopen this screen before saving.');
  if(expected!==undefined&&record.revision!==expected)throw Error('Records changed in another window. Reopen the screen to review them and try again.');
  if(state.demo!==(m==='demo'))throw Error('Demo and personal records cannot be mixed.');
  let next=copy(state);check(next);if(guardAccounts)Core.assertAccountChangesAllowed(record.state,next);let replacement={schema:REV,revision:record.revision+1,mode:m,updatedAt:now(),state:next};
  // One write per financial operation. Quota/security errors propagate; existing record remains.
  try{storage.setItem(modeKey(m),JSON.stringify(replacement))}catch(error){if(error?.name==='QuotaExceededError'||error?.code===22)throw Error('Device storage is full. Nothing was saved. Export a backup, remove unneeded receipts or free device storage, then try again.');throw error;}reads[m]=replacement.revision;
  revisions.set(state,{mode:m,revision:replacement.revision});return copy(next);
 };
 const save=state=>saveState(state);
 const update=mutator=>{let draft=getState(),result=mutator(draft);return save(isObject(result)&&Array.isArray(result.transactions)?result:draft)};
 const parseBackup=text=>{
  if(typeof text!=='string'||text.length>50_000_000)throw Error('Backup is too large or unreadable.');
  let obj;try{obj=JSON.parse(text)}catch{throw Error('This is not a valid JSON backup.')}
  if(!isObject(obj)||obj.format!==BACKUP||obj.schema!==REV||!['real','demo'].includes(obj.mode)||obj.state?.demo!==(obj.mode==='demo'))throw Error('This is not a supported Stamilevo: Finance backup.');
  check(obj.state);const preferences=parsePreferences(obj.preferences);return {mode:obj.mode,createdAt:obj.createdAt,state:copy(obj.state),preferences,transactions:obj.state.transactions.length,accounts:obj.state.accounts.length,bills:obj.state.bills.length};
 };
 const restoreBackup=text=>{
  let parsed=parseBackup(text),prefs=readPrefs(),m=prefs.activeMode;if(parsed.mode!==m)throw Error('This backup belongs to '+(parsed.mode==='demo'?'demo data':'personal records')+'. Switch to the matching mode first.');
  // Explicit restore replaces a complete validated dataset. Allow recovery from corrupt storage,
  // while preserving the old raw data if possible, and never clear it prematurely.
  let old=storage.getItem(modeKey(m)),oldPrefs=storage.getItem(PREF),r=0;try{r=envelope(m,false)?.revision??0}catch{}
  try{
   if(old!==null)storage.setItem(ROOT+'before-restore.'+m,old);
   if(oldPrefs!==null)storage.setItem(ROOT+'before-restore.preferences',oldPrefs);
  }catch(error){
   if(error?.name==='QuotaExceededError'||error?.code===22||/quota/i.test(error?.message||''))throw Error('Storage quota prevents keeping a recovery copy. Existing records are unchanged. Export and verify your current backup, then free device storage or remove unneeded attachments before restoring.');
   throw error;
  }
  const lastBackups={...(prefs.lastBackups??{})};delete lastBackups[m];
  const nextPrefs={...prefs,lastBackups,lastBackup:prefs.lastBackup?.mode===m?null:prefs.lastBackup};
  if(parsed.preferences){
   const incoming=parsed.preferences;nextPrefs.privacy=incoming.privacy;nextPrefs.reminderLeadDays=incoming.reminderLeadDays;
   if(incoming.backupReminderInterval!==undefined)nextPrefs.backupReminderByMode={...(prefs.backupReminderByMode??{}),[m]:incoming.backupReminderInterval};
   // A restored receipt is reference evidence only, never a fresh local acceptance.
   nextPrefs.importedLegalReceipts=uniqueReceipts([...validReceipts(prefs.importedLegalReceipts),...validReceipts([incoming.licenseAccepted,...incoming.licenseAcceptanceHistory,...incoming.importedLegalReceipts])]);
  }
  let replacement={schema:REV,revision:r+1,mode:m,updatedAt:now(),state:copy(parsed.state)};
  // Preferences first: if that fails, the ledger is untouched. If writing the ledger fails,
  // restore the old preferences. Recovery snapshots remain available in browser storage.
  writePrefs(nextPrefs);
  try{storage.setItem(modeKey(m),JSON.stringify(replacement))}
  catch(error){try{if(oldPrefs===null)storage.removeItem(PREF);else storage.setItem(PREF,oldPrefs)}catch{throw Error('Ledger was not changed; preferences could not be rolled back. Review privacy and reminder settings.')}throw error}
  reads[m]=replacement.revision;return copy(replacement.state);
 };
 return {
  getState,save,update,getMode:mode,getPreferences:()=>copy(readPrefs()),
  setPreferences:patch=>{if(!isObject(patch)||'activeMode'in patch)throw Error('Use the explicit demo controls to change datasets.');return writePrefs({...readPrefs(),...patch})},
  enterDemo(){envelope('demo');return writePrefs({...readPrefs(),activeMode:'demo'})},
  exitDemo(){envelope('real');return writePrefs({...readPrefs(),activeMode:'real'})},
  resetDemo(){if(mode()!=='demo')throw Error('Switch to demo first.');let state=copy(makeDemo());state.demo=true;check(state);getState();return saveState(state,false)},
  backup(){let state=getState(),prefs=readPrefs();return JSON.stringify({format:BACKUP,schema:REV,mode:prefs.activeMode,createdAt:now(),state,preferences:exportedPreferences(prefs,prefs.activeMode)},null,2)},
  recoverPreferences(){
   let corrupt=false;try{readPrefs()}catch{corrupt=true}
   if(!corrupt)throw Error('Preferences are readable. Recovery is not needed.');
   const raw=storage.getItem(PREF);if(raw!==null)storage.setItem(ROOT+'before-preferences-recovery',raw);
   return writePrefs({...defaultPrefs(),privacy:'private'}); // Protect display; recover personal mode, leave both ledgers untouched.
  },
  parseBackup,restoreBackup,
  getBackupReminder(){return backupReminderStatus(readPrefs(),mode(),now())},
  setBackupReminder(interval){if(!validBackupInterval(interval))throw Error('Choose Off, Weekly or Monthly.');let p=readPrefs(),m=p.activeMode;return writePrefs({...p,backupReminderByMode:{...(p.backupReminderByMode??{}),[m]:interval}})},
  recordBackupVerified(){let p=readPrefs(),m=mode(),record={mode:m,verifiedAt:now()};return writePrefs({...p,lastBackup:record,lastBackups:{...(p.lastBackups??{}),[m]:record}})},
  storageKey:modeKey
 };
}

const FIELDS=['id','type','date','amount','currency','fx','accountId','accountAmount','toAccountId','toAmount','usdMinor','categoryId','subcategory','incomeCategoryId','incomeSubcategory','payee','note','occurrenceId','refundOf','reimbursement','reimbursementExpectedUSD','tipAmount','transferFeeOf','direction','savingsContribution','fixed','createdAt','updatedAt'];
const NUMBERS=new Set(['amount','accountAmount','toAmount','usdMinor','reimbursementExpectedUSD','tipAmount']);
const BOOLS=new Set(['savingsContribution','fixed','reimbursement']);
const FORMULA=/^[\s]*[=+\-@]|^['\t\r\n]/;
function excelSafe(value){let s=String(value??'');return FORMULA.test(s)?"'"+s:s}
function excelDecode(s){return s.startsWith("'")&&FORMULA.test(s.slice(1))?s.slice(1):s}
const csvCell=s=>'"'+String(s).replaceAll('"','""')+'"';
const ordered=v=>Array.isArray(v)?v.map(ordered):isObject(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])])):v;
const same=(a,b)=>JSON.stringify(ordered(a))===JSON.stringify(ordered(b));
const scalarField=(t,k)=>k==='fx'&&Core.isFxMap(t[k])?JSON.stringify(ordered(t[k])):String(t[k]??'');
function readFxField(raw){if(!raw.trim().startsWith('{'))return raw;try{return JSON.parse(raw)}catch{throw Error('Invalid exchange-rate mapping in CSV.')}}
/** CSV includes readable columns and exact transaction JSON; JSON backup is still required for all state. */
export function exportTransactionsCSV(state){
 let rows=[['dataset',...FIELDS,'accountName','categoryName','toAccountName','allocationsJSON','cashChangeJSON','paymentsJSON','tagsJSON','recordJSON']];
 for(let t of state.transactions){
  let account=state.accounts.find(a=>a.id===t.accountId)?.name??'',category=t.type==='income'?Core.incomeCategoryName(state,t.incomeCategoryId):state.categories.find(c=>c.id===t.categoryId)?.name??'',dest=state.accounts.find(a=>a.id===t.toAccountId)?.name??'';
  rows.push([state.demo?'demo':'real',...FIELDS.map(k=>NUMBERS.has(k)||BOOLS.has(k)?scalarField(t,k):excelSafe(scalarField(t,k))),excelSafe(account),excelSafe(category),excelSafe(dest),t.allocations?.length?JSON.stringify(t.allocations):'',t.cashChange?JSON.stringify(t.cashChange):'',t.payments?JSON.stringify(t.payments):'',t.tags?.length?JSON.stringify(t.tags):'',JSON.stringify(t)]);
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
   for(let k of FIELDS)if(headers.includes(k)&&scalarField(t,k)!==(NUMBERS.has(k)||BOOLS.has(k)?at(k):k==='fx'?scalarField({fx:readFxField(excelDecode(at(k)))},k):excelDecode(at(k))))throw Error('Transaction columns and record JSON disagree on row '+(i+2)+'. Remove the recordJSON cell only for a deliberately edited new row.');
  }else{
   for(let k of FIELDS){let v=at(k);if(v==='')continue;if(NUMBERS.has(k)){if(!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v)))throw Error('Invalid '+k+' on CSV row '+(i+2)+'.');t[k]=Number(v)}else if(BOOLS.has(k)){if(v!=='true'&&v!=='false')throw Error('Invalid '+k+' on CSV row '+(i+2)+'.');t[k]=v==='true'}else t[k]=k==='fx'?readFxField(excelDecode(v)):excelDecode(v)}
  }
  const jsonFields=[['allocationsJSON','allocations',[]],['cashChangeJSON','cashChange',null],['paymentsJSON','payments',null],['tagsJSON','tags',[]]];
  const canonical=(value,fallback)=>value==null?fallback:value;
  for(const [column,key,fallback] of jsonFields){
   if(!headers.includes(column))continue;
   const raw=at(column);let value=fallback;
   if(raw)try{value=JSON.parse(raw)}catch{throw Error('Invalid '+column+' on row '+(i+2)+'.')}
   if(record&&!same(canonical(t[key],fallback),value))throw Error(column+' and record JSON disagree on row '+(i+2)+'.');
   if(!record&&raw)t[key]=value;
  }
  if(!t.id)throw Error('Missing transaction ID on CSV row '+(i+2)+'.');
  if(ids.has(t.id)){
   let old=ids.get(t.id);
   const sameScalar=FIELDS.every(k=>!headers.includes(k)||scalarField(old,k)===scalarField(t,k));
   const sameJSON=jsonFields.every(([column,key,fallback])=>!headers.includes(column)||same(canonical(old[key],fallback),canonical(t[key],fallback)));
   if(record?same(old,t):sameScalar&&sameJSON){duplicates++;continue}
   throw Error('Transaction ID conflict on row '+(i+2)+'. No records were imported.');
  }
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
 Core.assertAccountChangesAllowed(state,draft);
 return {state:draft,added,duplicates};
}

const uuid=()=>globalThis.crypto?.randomUUID?.()??'custom-'+Date.now()+'-'+Math.random().toString(36).slice(2);
const caseSame=(a,b)=>String(a).trim().toLocaleLowerCase()===String(b).trim().toLocaleLowerCase();
export function addCategory(state,name){name=str(name,'Category');if(state.categories.some(c=>caseSame(c.name,name)))throw Error('Category already exists.');state.categories.push({id:uuid(),name,icon:'wallet',color:'#5b7da9',subcategories:[]});return state}
export function renameCategory(state,id,name){name=str(name,'Category');let c=state.categories.find(x=>x.id===id);if(!c)throw Error('Category not found.');if(state.categories.some(x=>x.id!==id&&caseSame(x.name,name)))throw Error('Category already exists.');c.name=name;return state}
export function deleteCategory(state,id,presetIds=Core.createState().categories.map(x=>x.id)){
 if(presetIds.includes(id))throw Error('Preset categories cannot be deleted.');
 let c=state.categories.find(x=>x.id===id);if(!c)throw Error('Category not found.');
 if(state.transactions.some(t=>t.categoryId===id||t.occurrence?.categoryId===id||t.allocations?.some(a=>a.categoryId===id))||(state.favouriteTransactions||[]).some(f=>f.template.categoryId===id||f.template.allocations?.some(a=>a.categoryId===id)||f.template.transferFee?.categoryId===id)||state.bills.some(t=>t.categoryId===id)||Object.values(state.occurrenceSnapshots??{}).some(o=>o.categoryId===id)||Object.hasOwn(state.budgets,id)||Object.values(state.budgetPeriods??{}).some(p=>Object.hasOwn(p.budgets??{},id)))c.archived=true;
 else state.categories=state.categories.filter(x=>x.id!==id);
 return state;
}
export function addSubcategory(state,id,name){name=str(name,'Subcategory');let c=state.categories.find(x=>x.id===id);if(!c)throw Error('Category not found.');if(c.subcategories.some(x=>caseSame(x,name)))throw Error('Subcategory already exists.');c.subcategories.push(name);return state}
export function renameSubcategory(state,id,old,name){name=str(name,'Subcategory');let c=state.categories.find(x=>x.id===id);if(!c?.subcategories.includes(old))throw Error('Subcategory not found.');if(c.subcategories.some(x=>x!==old&&caseSame(x,name)))throw Error('Subcategory already exists.');c.subcategories=c.subcategories.map(x=>x===old?name:x);for(let r of [...state.transactions,...state.transactions.flatMap(t=>t.allocations||[]),...(state.favouriteTransactions||[]).flatMap(f=>[f.template,...(f.template.allocations||[]),f.template.transferFee].filter(Boolean)),...state.bills,...Object.values(state.occurrenceSnapshots??{}),...state.transactions.map(t=>t.occurrence).filter(Boolean)])if(r.categoryId===id&&r.subcategory===old)r.subcategory=name;return state}
export function deleteSubcategory(state,id,name){let c=state.categories.find(x=>x.id===id);if(!c?.subcategories.includes(name))throw Error('Subcategory not found.');if(Core.createState().categories.find(x=>x.id===id)?.subcategories?.includes(name))throw Error('Preset subcategories cannot be deleted.');for(let r of [...state.transactions,...state.transactions.flatMap(t=>t.allocations||[]),...(state.favouriteTransactions||[]).flatMap(f=>[f.template,...(f.template.allocations||[]),f.template.transferFee].filter(Boolean)),...state.bills,...Object.values(state.occurrenceSnapshots??{}),...state.transactions.map(t=>t.occurrence).filter(Boolean)])if(r.categoryId===id&&r.subcategory===name)delete r.subcategory;c.subcategories=c.subcategories.filter(x=>x!==name);return state}
export function addPayee(state,name){name=str(name,'Payee');if(state.payees.some(x=>Core.payeeKey(x)===Core.payeeKey(name)))throw Error('Payee already exists.');state.payees.push(name);return state}
export function renamePayee(state,old,name){name=str(name,'Payee');const key=Core.payeeKey(old);if(!state.payees.some(x=>Core.payeeKey(x)===key))throw Error('Payee not found.');if(state.payees.some(x=>Core.payeeKey(x)!==key&&Core.payeeKey(x)===Core.payeeKey(name)))throw Error('Payee already exists.');state.payees=Core.uniquePayees(state.payees.map(x=>Core.payeeKey(x)===key?name:x));for(let r of [...state.transactions,...(state.favouriteTransactions||[]).flatMap(f=>[f.template,f.template.transferFee].filter(Boolean)),...state.bills,...Object.values(state.occurrenceSnapshots??{}),...state.transactions.map(t=>t.occurrence).filter(Boolean)])if(Core.payeeKey(r.payee)===key)r.payee=name;for(let b of state.bills)if(Core.payeeKey(b.payee||b.name)===key)b.payee=name;return state}
export function deletePayee(state,name){state.payees=state.payees.filter(x=>Core.payeeKey(x)!==Core.payeeKey(name));return state}

// All-time posted category totals use original USD valuation and split allocations.
// Linked refunds and reimbursements reduce spending once, while income remains separate.
export function categoryManagerTotals(state,date=state.settings?.demoDate??Core.today()){
 Core.shiftDate(date,0);
 const build=c=>({id:c.id,total:0,subcategories:new Map(c.subcategories.map(name=>[name,0])),unclassified:0});
 const spending=new Map(state.categories.map(c=>[c.id,build(c)]));
 const income=new Map(Core.incomeCategories(state).map(c=>[c.id,build(c)]));income.set('',build({id:'',subcategories:[]}));
 const add=(row,value,sub)=>{
  if(!row)return;
  const sum=(a,b)=>{const n=a+b;if(!Number.isSafeInteger(n))throw Error('Category total is too large.');return n};
  row.total=sum(row.total,value);
  if(sub&&row.subcategories.has(sub))row.subcategories.set(sub,sum(row.subcategories.get(sub),value));
  else row.unclassified=sum(row.unclassified,value);
 };
 for(const tx of state.transactions){
  if(tx.date>date)continue;
  if(tx.type==='income')add(income.get(tx.incomeCategoryId||''),Core.usdMinor(tx),tx.incomeSubcategory);
  else if(tx.type==='expense'||tx.type==='refund')for(const a of Core.transactionAllocations(tx))add(spending.get(a.categoryId),a.usdMinor*(tx.type==='refund'?-1:1),a.subcategory);
 }
 return {spending,income,date};
}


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

// Two independent, cache-busted release signals plus a direct service worker check.
function versionCompare(a,b){
 const parts=v=>{const s=String(v);if(!/^\d+(?:\.\d+)*$/.test(s))throw Error('The update version could not be verified.');return s.split('.').map(Number)};
 const x=parts(a),y=parts(b);if(![...x,...y].every(Number.isSafeInteger))throw Error('The update version could not be verified.');
 for(let i=0;i<Math.max(x.length,y.length);i++){const n=(x[i]??0)-(y[i]??0);if(n)return Math.sign(n);}return 0;
}
function updateURL(url){let fresh=new URL(url,globalThis.location?.href??'https://localhost/');fresh.searchParams.set('_check',String(Date.now())+'-'+Math.random().toString(36).slice(2));return fresh;}
async function freshResponse(url){const r=await fetch(updateURL(url),{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw Error('Update information is not available.');return r;}
export async function checkAppUpdate(version,url='./version.json'){
 if(globalThis.navigator?.onLine===false)throw Error('You are offline. Try again when online.');
 const probes=await Promise.allSettled([
  freshResponse(url).then(r=>r.json()).then(j=>{versionCompare(j.version,version);return String(j.version)}),
  freshResponse('./sw.js').then(r=>r.text()).then(s=>{const ver=s.match(/const CACHE=['"]personal-finance-shell-v([0-9.]+)['"]/)?.[1];versionCompare(ver,version);return ver})
 ]);
 const versions=probes.filter(p=>p.status==='fulfilled').map(p=>p.value);
 if(!versions.length)throw Error('Could not verify the current release. Try again when online.');
 const latest=versions.sort((a,b)=>versionCompare(b,a))[0],available=versionCompare(latest,version)>0;
 return {latest,available,consistent:versions.length===2&&versionCompare(versions[0],versions[1])===0};
}
// Service worker state is independent of metadata CDN caching. Even a stale or
// failed metadata probe must not hide an already-installed newer worker.
export async function checkAvailableUpdate(version,registration,timeoutMs=20000){
 if(!registration)throw Error('Offline updater is unavailable. Close and reopen the app, then retry.');
 const releaseProbe=checkAppUpdate(version).then(value=>({value}),error=>({error}));
 let workerError=null;
 if(!registration.waiting){try{await registration.update()}catch(error){workerError=error}}
 let worker=registration.waiting||null;
 if(!worker&&registration.installing){try{worker=await waitForUpdate(registration,timeoutMs)}catch(error){workerError=error}}
 const result=await releaseProbe,info=result.value;
 if(!worker&&info?.available){try{worker=await waitForUpdate(registration,timeoutMs)}catch(error){workerError=error}}
 if(worker)return {available:true,ready:true,latest:info?.available?info.latest:null};
 if(info?.available)return {available:true,ready:false,latest:info.latest};
 if(workerError||result.error||!info?.consistent||versionCompare(info.latest,version)<0)throw Error('Could not verify that this is the latest release yet. Retry in a few minutes while online.');
 return {available:false,ready:false,latest:info.latest};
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

export function renderSettings(root,{store,onChange=()=>{},version='1.0.0',onNavigate=()=>{},listsOnly=false,focusSection=null,beforeCommit=()=>true,onCommitted=()=>{},confirmDiscard=()=>true,effectivePrivacy=()=>store.getPreferences().privacy==='private',onPrivacyChange=()=>{},menuIcon=()=>''}={}){
 let host=el('div','pf-settings');root.replaceChildren(host);
 let heading=node(el('header','pf-settings-heading'),btn(listsOnly?'‹ Settings':'‹ Back',()=>onNavigate(listsOnly?'settings':'home')),el('h1',null,listsOnly?'Category Manager':'Settings'));
 host.append(heading);
 let notice=el('p','pf-setting-notice');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');notice.hidden=true;host.append(notice);
 function notify(message,error=false){notice.textContent=message?.message??String(message);notice.hidden=false;notice.classList.toggle('error',error)}
 const run=(fn,mutates=true)=>{try{if(mutates&&!beforeCommit())return;return fn()}catch(e){notify(e,true)}};
 const confirmAction=(container,message,action,notifyFn)=>confirmLine(container,message,()=>{if(beforeCommit())action()},notifyFn);
 const refresh=(message)=>{onCommitted();let expanded=[...host.querySelectorAll('details[open]')].map(d=>d.dataset.detail).filter(Boolean),top=window.scrollY;onChange();if(host.isConnected)renderSettings(root,{store,onChange,version,onNavigate,listsOnly,beforeCommit,onCommitted,confirmDiscard,effectivePrivacy,onPrivacyChange,menuIcon});for(let d of root.querySelectorAll('details'))if(expanded.includes(d.dataset.detail))d.open=true;requestAnimationFrame(()=>window.scrollTo(0,top));if(message){let n=root.querySelector('.pf-setting-notice');if(n){n.textContent=message;n.hidden=false;}}};
 const edit=(fn,message='Saved.')=>run(()=>{store.update(fn);refresh(message)});
 let state,prefs,mode;
 try{prefs=store.getPreferences();mode=store.getMode()}catch(e){
  notify(e,true);
  const recovery=card(host,'Recover damaged preferences','Your financial records have not been erased. Reset only the damaged preferences to Private display mode, with personal records selected. Both personal and demo ledgers will remain unchanged. A local copy of the damaged preference data is kept if storage permits.');
  recovery.append(btn('Recover preferences only',()=>{if(!window.confirm('Reset damaged preferences only? Your financial records will not be changed.'))return;run(()=>{store.recoverPreferences();onPrivacyChange();refresh('Preferences recovered. Review your privacy, reminders and legal acknowledgement.')})},'primary'));
  return host
 }
 try{state=store.getState()}catch(e){notify(e,true);state=null}

 const isDemo=mode==='demo';

 if(listsOnly){
  const lists=card(host,'Spending categories','All-time net actual spending in USD equivalent at posted exchange rates, including fixed bills, less refunds and reimbursements. Select a category to edit it or see its history.');
  if(state){
   const totals=categoryManagerTotals(state),hidden=effectivePrivacy(),money=n=>hidden?'••••':Core.formatMoney(n,'USD');
   const catNew=field('New category');lists.append(node(el('div','pf-draft-field-group'),catNew.wrap,btn('Add category',()=>edit(s=>addCategory(s,catNew.inp.value)))));
   const presets=Core.createState().categories;
   function categoryAccountField(c){
    const active=state.accounts.filter(a=>!a.archived&&a.active!==false),master=Core.defaultAccount(state);
    const label=el('label','pf-setting-field','Default account'),select=el('select');
    select.setAttribute('aria-label','Default account for '+c.name);
    const inherited=el('option',null,'Use master default'+(master?' · '+master.name+' ('+master.currency+')':''));inherited.value='';select.append(inherited);
    for(const a of active){const opt=el('option',null,a.name+' · '+a.currency);opt.value=a.id;select.append(opt)}
    select.value=active.some(a=>a.id===c.defaultAccountId)?c.defaultAccountId:'';
    select.disabled=!!c.archived||c.active===false;
    label.append(select);
    const save=btn('Save category default account',()=>edit(s=>Core.setCategoryDefaultAccount(s,c.id,select.value),'Category default account saved.'));
    save.disabled=select.disabled;
    return node(el('div','pf-draft-field-group'),label,save,para(c.defaultAccountId&&!active.some(a=>a.id===c.defaultAccountId)?'The saved account is unavailable. New entries use the master default.':'Only affects new entries in this category. Existing transactions and recurring bills are unchanged.'));
   }
   for(const c of state.categories){
    const total=totals.spending.get(c.id),details=el('details','pf-setting-details');details.dataset.detail='category:'+c.id;
    details.append(el('summary',null,c.name+(c.archived?' (Archived)':'')+' · '+money(total.total)));
    const body=el('div','pf-setting-detail-body');details.append(body);lists.append(details);
    const preset=presets.find(x=>x.id===c.id);
    body.append(btn('View spending history',()=>onNavigate('categories',{categoryId:c.id})),categoryAccountField(c));
    // The current spending type is explicit, never inferred from the category name.
    const typeWrap=el('label','pf-setting-field','Spending type'),select=el('select');
    select.setAttribute('aria-label','Spending type for '+c.name);
    for(const [key,label] of SPENDING_TYPES){const option=el('option',null,label);option.value=key;select.append(option)}
    select.value=c.spendingType||'unclassified';typeWrap.append(select);
    body.append(node(el('div','pf-draft-field-group'),typeWrap,btn('Save spending type',()=>edit(s=>{setCategorySpendingType(s,c.id,select.value);return s},'Spending type saved.'))));
    if(preset)body.append(para('Preset category · name retained.'));
    else{
     const name=field('Category name','text',c.name),confirm=el('div','pf-setting-confirm');
     body.append(node(el('div','pf-draft-field-group'),name.wrap,btn('Rename category',()=>edit(s=>renameCategory(s,c.id,name.inp.value)))));
     body.append(btn(c.archived?'Restore category':'Remove category',()=>{if(c.archived)edit(s=>{delete s.categories.find(x=>x.id===c.id).archived;return s});else confirmAction(confirm,'Remove this custom category? Linked records and favourites are preserved, and the category is archived when referenced.',()=>{store.update(s=>deleteCategory(s,c.id));refresh('Category removed or archived.')},notify)},'danger'),confirm);
    }
    body.append(el('h3',null,'Subcategories'));
    const subNew=field('New subcategory');body.append(node(el('div','pf-draft-field-group'),subNew.wrap,btn('Add subcategory',()=>edit(s=>addSubcategory(s,c.id,subNew.inp.value)))));
    if(!c.subcategories.length)body.append(para('No subcategories yet.'));
    for(const sub of c.subcategories){
     const row=el('div','pf-setting-list-row'),label=sub+' · '+money(total.subcategories.get(sub));
     row.append(el('strong',null,label+(preset?.subcategories?.includes(sub)?' · Preset':'')));
     if(!preset?.subcategories?.includes(sub)){
      const name=field('Subcategory','text',sub),confirmation=el('div','pf-setting-confirm');
      row.append(name.wrap,node(el('div','pf-setting-actions'),btn('Rename',()=>edit(s=>renameSubcategory(s,c.id,sub,name.inp.value))),btn('Remove',()=>confirmAction(confirmation,'Remove this custom subcategory? Existing records keep the parent category but will no longer have this subcategory. No transactions will be deleted.',()=>{store.update(s=>deleteSubcategory(s,c.id,sub));refresh('Subcategory removed.')},notify),'danger')),confirmation);
     }
     body.append(row);
    }
    body.append(para('Without subcategory · '+money(total.unclassified)));
   }
   const income=card(host,'Income categories','All-time actual income received in USD equivalent, separate from spending and linked reimbursements.');
   const incomeNew=field('New income category');income.append(node(el('div','pf-draft-field-group'),incomeNew.wrap,btn('Add income category',()=>edit(s=>{Core.addIncomeCategory(s,incomeNew.inp.value);return s}))));
   if(!Core.incomeCategories(state).length)income.append(para('No custom income categories yet.'));
   for(const c of Core.incomeCategories(state)){
    const total=totals.income.get(c.id),details=el('details','pf-setting-details');details.dataset.detail='income-category:'+c.id;
    details.append(el('summary',null,c.name+(c.archived?' (Archived)':'')+' · '+money(total.total)));
    const body=el('div','pf-setting-detail-body');details.append(body);income.append(details);
    body.append(btn('View income history',()=>onNavigate('income',{incomeCategoryId:c.id,incomePeriod:'all'})),categoryAccountField(c));
    const name=field('Income category name','text',c.name),confirm=el('div','pf-setting-confirm');
    body.append(node(el('div','pf-draft-field-group'),name.wrap,btn('Rename category',()=>edit(s=>Core.renameIncomeCategory(s,c.id,name.inp.value)))));
    body.append(btn(c.archived?'Restore category':'Remove category',()=>{if(c.archived)edit(s=>Core.restoreIncomeCategory(s,c.id));else confirmAction(confirm,'Remove this income category? Referenced income and favourites are preserved and the category is archived.',()=>{store.update(s=>Core.removeIncomeCategory(s,c.id));refresh('Income category removed or archived.')},notify)},'danger'),confirm);
    body.append(el('h3',null,'Subcategories'));
    const subNew=field('New income subcategory');body.append(node(el('div','pf-draft-field-group'),subNew.wrap,btn('Add subcategory',()=>edit(s=>Core.addIncomeSubcategory(s,c.id,subNew.inp.value)))));
    if(!c.subcategories.length)body.append(para('No subcategories yet.'));
    for(const sub of c.subcategories){
     const row=el('div','pf-setting-list-row'),subName=field('Income subcategory','text',sub),confirmation=el('div','pf-setting-confirm');
     row.append(el('strong',null,sub+' · '+money(total.subcategories.get(sub))),subName.wrap,node(el('div','pf-setting-actions'),btn('Rename',()=>edit(s=>Core.renameIncomeSubcategory(s,c.id,sub,subName.inp.value))),btn('Remove',()=>confirmAction(confirmation,'Remove this subcategory? Income keeps its parent category and amount. No transactions are deleted.',()=>{store.update(s=>Core.removeIncomeSubcategory(s,c.id,sub));refresh('Income subcategory removed.')},notify),'danger')),confirmation);body.append(row);
    }
    body.append(para('Without subcategory · '+money(total.unclassified)));
   }
   income.append(node(el('div','pf-setting-detail-body'),el('strong',null,'Uncategorised · '+money(totals.income.get('').total)),btn('View unclassified income',()=>onNavigate('income',{incomeCategoryId:'',incomePeriod:'all'}))));
  }
  return host;
 }

 let entry=null,rates=null;
 let legal=card(host,'License & Legal','Review the End User License Agreement, privacy, intellectual property and third-party notices. Read the offline PDF and manage your acknowledgement.');
 legal.append(btn('Open License & Legal',()=>onNavigate('legal'),'primary'));

 let plan=card(host,'Payday','Set the day your pay cycle begins. Monthly income, spending and savings targets are edited in Budget.');
 if(state){
  let payday=field('Payday (day of month)','number',state.settings.payday);
  validAmountInput(payday.inp,1,31);
  let form=el('form','pf-setting-form');form.append(payday.wrap);
  let save=btn('Save payday',()=>{},'primary');save.type='submit';form.append(save);
  form.addEventListener('submit',e=>{
   e.preventDefault();const p=Number(payday.inp.value);
   if(!Number.isInteger(p)||p<1||p>31){notify('Payday must be between 1 and 31.',true);return}
   if(p!==state.settings.payday&&!window.confirm('Change payday? All date comparisons will follow the new cycle boundaries.'))return;
   edit(s=>{s.settings.payday=p;return s},'Payday saved.');
  });plan.append(form);
  plan.append(btn('Open Budget',()=>onNavigate('budget')));
 }

 if(state){
  const active=state.accounts.filter(a=>!a.archived&&a.active!==false);
  entry=card(host,'Transaction entry','Master default for new transactions and new recurring bills. Category Manager can override it for individual spending or income categories. An explicitly selected account, saved favourite or existing recurring bill takes precedence.');
  const group=el('form','pf-setting-form'),label=el('label','pf-setting-field','Master default account'),select=el('select');
  const first=el('option',null,'First active account');first.value='';select.append(first);
  for(const a of active){const option=el('option',null,a.name+' · '+a.currency);option.value=a.id;select.append(option)}
  select.value=active.some(a=>a.id===state.settings.defaultAccountId)?state.settings.defaultAccountId:'';
  label.append(select);const saveDefault=btn('Save default account',()=>{},'primary');saveDefault.type='submit';group.append(label,saveDefault);
  group.addEventListener('submit',e=>{e.preventDefault();edit(s=>{if(select.value&&!s.accounts.some(a=>a.id===select.value&&!a.archived&&a.active!==false))throw Error('Choose an active account.');s.settings.defaultAccountId=select.value;return s},'Default account saved.')});entry.append(group);
 }
 if(state){
  rates=card(host,'Currency Manager','USD is the reporting base. Available currencies can be used in accounts and transactions; you do not have to open an account for each one.');
  const list=Core.availableCurrencies(state),form=el('form','pf-setting-form');
  form.append(para('USD · '+Core.currencyName('USD')+' (base currency, fixed at 1 USD)'));
  const rateFields=[];
  for(const code of list.filter(c=>c!=='USD')){
    const name=Core.currencyName(code),rate=field(code+' · '+name+' per 1 USD','text',Core.currencyRate(state,code));
    rate.inp.inputMode='decimal';rate.inp.placeholder=code==='LBP'?'e.g. 89500':'Not set';rate.inp.autocomplete='off';
    rateFields.push({code,input:rate.inp});form.append(rate.wrap,para(Core.currencyDecimals(code)+' decimal places · '+(Core.currencyRate(state,code)?'Rate configured':'Rate not set')));
  }
  const save=btn('Save exchange rates',()=>{},'primary');save.type='submit';
  form.append(para('Enter units of each currency per 1 USD. Blank means no default. Rates are manual; transaction-specific rates and posted history never change. Account valuation overrides still take precedence.'),save);
  form.addEventListener('submit',e=>{e.preventDefault();edit(s=>{for(const {code,input} of rateFields)Core.setCurrencyRate(s,code,input.value);return s},'Exchange rates saved.');});rates.append(form);
  const addForm=el('form','pf-setting-form'),choose=el('select');choose.setAttribute('aria-label','Add a currency');
  const placeholder=el('option',null,'Choose another ISO currency…');placeholder.value='';choose.append(placeholder);
  for(const code of Core.allCurrencyCodes().filter(c=>!list.includes(c))){const o=el('option',null,code+' · '+Core.currencyName(code));o.value=code;choose.append(o)}
  const add=btn('＋ Add currency',()=>{},'secondary');add.type='submit';addForm.append(choose,add);
  addForm.addEventListener('submit',e=>{e.preventDefault();edit(s=>Core.addCurrency(s,choose.value),'Currency added. Set its rate when you need it.');});rates.append(addForm);

 }
 let privacy=card(host,'Privacy','Choose the launch view. The eye on Home temporarily hides or reveals financial amounts without changing this preference. Private mode is display privacy only; it does not encrypt data or lock the device.');
 let choice=el('div','pf-setting-segments');for(let [value,label] of [['standard','Standard'],['private','Private']]){let b=btn(label,()=>run(()=>{store.setPreferences({privacy:value});onPrivacyChange();refresh('Privacy preference saved.')}),prefs.privacy===value?'primary':'secondary');b.setAttribute('aria-pressed',String(prefs.privacy===value));choice.append(b)}privacy.append(choice);

 let reminders=card(host,'Reminders','Upcoming or overdue bills can be shown inside the app. No bank confirmation or background delivery is assumed; web notifications are not guaranteed.');
 let lead=field('Show reminders this many days before due date','number',prefs.reminderLeadDays);validAmountInput(lead.inp,0,30);
 reminders.append(lead.wrap,btn('Save reminder preferences',()=>run(()=>{let n=Number(lead.inp.value);if(!Number.isInteger(n)||n<0||n>30)throw Error('Choose between 0 and 30 days.');store.setPreferences({reminderLeadDays:n});refresh('Reminder preference saved.')}),'primary'));

 let backup=card(host,'Backup & restore','Export a JSON backup, then open it in Files to verify that it was saved. Keep it in a private folder such as iCloud Drive. Backups include this dataset and privacy/reminder preferences; local license receipt copies are exported for reference. Backups are not encrypted. The app cannot verify an external copy for you.');
 backup.id='backup-settings';
 let last=prefs.lastBackups?.[mode]??prefs.lastBackup;backup.append(para(last&&last.mode===mode&&typeof last.verifiedAt==='string'&&Number.isFinite(Date.parse(last.verifiedAt))?'You confirmed a safe copy on '+new Date(last.verifiedAt).toLocaleDateString()+'.':'No safe copy confirmed yet.','pf-setting-state'));
 const frequency=reminderForMode(prefs,mode),reminderChoices=el('div','pf-setting-segments');
 backup.append(el('h3',null,'Backup reminder'),para('Optional in-app reminder for '+(isDemo?'demo':'personal')+' records. Only appears on Home when a backup is due (7 or 30 calendar days). Exporting alone does not reset it; confirm the external copy after opening it in Files.'));
 for(const [value,label] of [['off','Off'],['weekly','Weekly'],['monthly','Monthly']]){
  const choice=btn(label,()=>run(()=>{store.setBackupReminder(value);refresh('Backup reminder preference saved.')}),frequency===value?'primary':'secondary');choice.setAttribute('aria-pressed',String(frequency===value));reminderChoices.append(choice);
 }
 backup.append(reminderChoices);
 if(store.getBackupReminder().due)backup.append(para('Backup reminder: external copy due.','pf-setting-state'));
 let restorePreview=el('div','pf-setting-confirm'),restoreFile=filePicker('.json,application/json',async f=>{
  try{if(f.size>50_000_000)throw Error('Backup is too large.');let raw=await f.text(),p=store.parseBackup(raw);if(p.mode!==mode)throw Error('Switch to '+(p.mode==='demo'?'Demo':'Personal')+' mode to restore this backup.');
   confirmAction(restorePreview,'Restore '+p.accounts+' accounts, '+p.transactions+' transactions and '+p.bills+' bills from '+(p.mode==='demo'?'demo':'personal')+' backup? This replaces the current dataset and, if included, privacy and reminder preferences. License receipts from the file are kept as reference only. Export your current records first.',()=>{store.restoreBackup(raw);onPrivacyChange();refresh('Backup restored.')},notify);
  }catch(e){notify(e,true)}
 });
 backup.append(btn(isDemo?'Export demo JSON backup':'Export JSON backup',()=>run(()=>{saveDownload('stamilevo-finance-'+mode+'-'+new Date().toISOString().slice(0,10)+'.json',store.backup(),'application/json');notify('Export requested. Open the file in Files to verify it was saved.')},false),'primary'),btn('Confirm external copy verified',()=>run(()=>{store.recordBackupVerified();refresh('External backup confirmation recorded.')})),btn('Restore backup',()=>restoreFile.click()),restoreFile,restorePreview,para('Restoring replaces records on this device only after you confirm. A local pre-restore copy is retained if storage allows. Importing a receipt does not acknowledge the legal terms on this device. Demo and personal backups cannot be mixed.'));

 let csv=card(host,'CSV transactions','Export transactions for analysis in a spreadsheet. Import transaction CSVs in this app’s own format; use matching account/category IDs. JSON is required for complete backups.');
 let csvPreview=el('div','pf-setting-confirm'),csvFile=filePicker('.csv,text/csv',async f=>{
  try{let raw=await f.text(),p=previewCSV(raw,store.getState());confirmAction(csvPreview,'Import '+p.added+' new transactions? '+p.duplicates+' identical IDs will be skipped. Existing records will not be replaced.',()=>{store.update(s=>previewCSV(raw,s).state);refresh('CSV import completed.')},notify)}catch(e){notify(e,true)}
 });
 csv.append(btn('Export transaction CSV',()=>run(()=>saveDownload('stamilevo-finance-'+mode+'-transactions.csv',exportTransactionsCSV(store.getState()),'text/csv;charset=utf-8'),false),'primary'),btn('Import transaction CSV',()=>csvFile.click()),csvFile,csvPreview,para('Amounts use integer minor units (USD cents, LBP pounds). The recordJSON column preserves actual FX, account debits, bill links and timestamps. Imported rows must pass financial and reference validation.'));

 let external=card(host,'Import Budget / external CSV','Migrate a transaction export without replacing your existing ledger. Categorization and account mappings are explicit; linked reimbursements must be recorded manually.');
 mountExternalImport(external,{store,parse:parseCSV,notify,beforeCommit,onComplete:refresh,effectivePrivacy});

 let storage=card(host,'Storage protection','Records are kept locally in this browser. Browser data deletion or eviction can remove them.');
 let storageStatus=para('Checking browser storage protection…','pf-setting-state');storage.append(storageStatus);
 async function storageCheck(request=false){try{if(!navigator.storage?.persisted){storageStatus.textContent='Persistent storage status is not available on this browser.';return}let ok=request&&navigator.storage.persist?await navigator.storage.persist():await navigator.storage.persisted();storageStatus.textContent=ok?'Persistent storage granted by browser.':'Persistent storage has not been granted. Keep verified external backups.'}catch{storageStatus.textContent='Storage protection status could not be checked.'}}
 storageCheck();storage.append(btn('Request persistent storage',()=>storageCheck(true)));

 let demo=card(host,'Demo data',isDemo?'You are using fictional demo records. Your personal data is separate and unchanged. Reset demo data to load the latest expanded sample; this replaces only the demo records.':'Explore a complete fictional dataset without entering personal financial information. Personal records will not be modified.');
 if(isDemo){
  demo.append(btn('Exit demo · return to my records',()=>run(()=>{store.exitDemo();onPrivacyChange();onCommitted();onChange();onNavigate('home')}),'primary'));
  let dConfirm=el('div','pf-setting-confirm');demo.append(btn('Reset demo data',()=>confirmAction(dConfirm,'Replace only your demo data with the original sample records?',()=>{store.resetDemo();refresh('Demo reset.')},notify)),dConfirm);
 }else demo.append(btn('Explore demo',()=>run(()=>{store.enterDemo();onPrivacyChange();onCommitted();onChange();onNavigate('home')}),'primary'));

 let updates=card(host,'Application updates','Version '+version);
 let updateStatus=para('Updates are applied only when you choose.','pf-setting-state'),apply=btn('Apply update',async()=>{if(!confirmDiscard())return;apply.disabled=true;updateStatus.textContent='Applying update…';try{let registration=await navigator.serviceWorker?.getRegistration();await activateUpdate(registration,navigator.serviceWorker);location.reload()}catch(e){apply.disabled=false;updateStatus.textContent=e.message}},'primary');apply.hidden=true;
 const check=btn('Check for updates',async()=>{check.disabled=true;updateStatus.textContent='Checking app files and release information…';apply.hidden=true;try{let registration=await navigator.serviceWorker?.getRegistration();let info=await checkAvailableUpdate(version,registration);if(info.ready){updateStatus.textContent=info.latest?'Update ready to apply (latest release '+info.latest+').':'An update is ready to apply.';apply.hidden=false}else if(info.available){updateStatus.textContent='Version '+info.latest+' is published, but the files are not ready on this device. Retry in a few minutes.'}else{updateStatus.textContent='You have the latest verified version ('+version+').'}}catch(e){updateStatus.textContent=e.message}finally{check.disabled=false}});
 updates.append(check,updateStatus,apply);
 
 // Compact index: all existing controls remain mounted, but each section
 // expands independently. Saved fields, confirmations and backup deep links
 // retain their existing handlers; refresh() preserves expanded sections.
 host.className+=' pf-settings-menu';
 heading.className='page-heading';
 const back=btn('‹',()=>onNavigate('home'));
 back.className='back';back.setAttribute('aria-label','Back');
 heading.replaceChildren(back,el('h1',null,'Settings'));
 const importExport=node(el('div','pf-settings-import-export'),csv,external);
 const sections=[
  ['Money & setup',[
   ['pay-cycle','Payday',state?'Day '+state.settings.payday:'Pay cycle start','calendar',plan],
   ['entry','Transaction entry','Default account','wallet',entry],
   ['currency','Currency Manager','Currencies and exchange rates','currency',rates]]],
  ['Organisation',[
   ['lists','Category Manager','Spending and income categories','list','lists'],
   ['payees','Payee Manager','Manage payees and spending history','wallet','payees']]],
  ['Preferences',[
   ['privacy','Privacy',(prefs.privacy==='private'?'Private':'Standard')+' · launch visibility','eye',privacy],
   ['reminders','Reminders',prefs.reminderLeadDays+' days before due date','bell',reminders]]],
  ['Data & storage',[
   ['backup','Backup & restore',last?.mode===mode&&last.verifiedAt?'Verified copy':'No verified copy','database',backup],
   ['csv','Import & export','CSV and external transactions','transfer',importExport],
   ['storage','Storage protection','Local browser storage','shield',storage]]],
  ['Application',[
   ['demo','Demo data',isDemo?'Active · fictional records':'Off · explore sample records','flask',demo],
   ['updates','Application updates','Version '+version,'refresh',updates],
   ['legal','License & Legal','Terms, privacy and notices','file',legal]]]
 ];
 const groups=sections.map(([title,rows])=>{
  const group=el('section','more-section pf-settings-group');
  group.append(el('h2',null,title));
  const menu=el('div','card more-menu');
  group.append(menu);
  for(const [key,label,meta,ico,content] of rows){
   if(!content)continue;
   if(typeof content==='string'){
    const row=btn('',()=>onNavigate(content));
    row.className='list-row more-row pf-settings-menu-row pf-settings-direct-row';
    row.dataset.settingsRoute=content;
    const badge=el('span','more-icon');badge.setAttribute('aria-hidden','true');badge.innerHTML=menuIcon(ico);
    const copy=el('span');copy.append(el('strong',null,label),el('small','muted',meta));
    const chevron=el('span','more-chevron','›');chevron.setAttribute('aria-hidden','true');
    row.append(badge,copy,chevron);menu.append(row);continue;
   }
   const detail=el('details','pf-settings-menu-item');
   detail.dataset.detail='settings:'+key;
   const summary=el('summary','list-row more-row pf-settings-menu-row');
   const badge=el('span','more-icon');badge.setAttribute('aria-hidden','true');badge.innerHTML=menuIcon(ico);
   const copy=el('span');copy.append(el('strong',null,label),el('small','muted',meta));
   const chevron=el('span','more-chevron','›');chevron.setAttribute('aria-hidden','true');
   summary.append(badge,copy,chevron);
   content.className+=' pf-settings-menu-content';
   detail.append(summary,content);
   if(focusSection===key)detail.open=true;
   menu.append(detail);
  }
  return group;
 });
 host.replaceChildren(heading,notice,...groups,para('Stamilevo: Finance · Local records','pf-setting-footer'));
 if(focusSection==='backup')requestAnimationFrame(()=>backup.scrollIntoView?.({behavior:'auto',block:'start'}));
 return host;
}
