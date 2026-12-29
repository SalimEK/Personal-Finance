import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {LEGAL_BUNDLE} from './legal-content.js';
import {legalReceiptStatus,makeLegalReceipt,receiptExport,renderLegal} from './legal.js';
import {createStore} from './settings.js';
const read=name=>readFileSync(new URL(name,import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const names=['EULA.md','PRIVACY.md','IP-BRAND.md','THIRD-PARTY.md'];
const date='2026-12-28T12:00:00.000Z';
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
test('legal bundle uses exact canonical text and matches PDF and every cached preview',()=>{
 const b=LEGAL_BUNDLE;assert.equal(b.version,'1.0');
 assert.deepEqual(b.documents.map(d=>d.filename),names);
 for(const d of b.documents)assert.equal(d.text,read('./legal/'+d.filename).toString());
 assert.equal(sha(JSON.stringify({version:b.version,documents:b.documents})),b.fingerprint);
 assert.match(read(b.pdf.path).subarray(0,8).toString(),/^%PDF-/);
 assert.equal(sha(read(b.pdf.path)),b.pdf.sha256);assert.equal(b.pages.length,5);
 for(const p of b.pages){assert.equal(read(p.path).subarray(1,4).toString(),'PNG');assert.equal(sha(read(p.path)),p.sha256)}
 const sw=read('./sw.js').toString();
 for(const path of ['./legal.js','./legal-content.js',b.pdf.path,...b.pages.map(p=>p.path)])assert.ok(sw.includes(path),path);
 assert.match(read('./.github/workflows/pages.yml').toString(),/legal\.js legal-content\.js/);
});
test('prior valid version 1.0 acknowledgements remain valid without inventing a fingerprint',()=>{
 const legacy={version:'1.0',date};
 assert.equal(legalReceiptStatus(legacy),'legacy');
 assert.equal(legalReceiptStatus({version:'1.0',date:'invalid'}),'missing');
 const exported=receiptExport(legacy);
 assert.deepEqual(exported.receipt,legacy);assert.equal(exported.status,'legacy');
 assert.equal('fingerprint' in exported.receipt,false);
});
test('explicit acknowledgement records exact package fingerprint without modifying financial data',()=>{
 const storage=memory(),store=createStore({storage});
 store.getState();store.setPreferences({licenseAccepted:{version:'1.0',date}});
 const ledger=storage.getItem(store.storageKey('real'));
 const receipt=makeLegalReceipt(date);assert.equal(legalReceiptStatus(receipt),'current');
 assert.equal(receipt.fingerprint,LEGAL_BUNDLE.fingerprint);
 assert.equal(legalReceiptStatus({...receipt,fingerprint:'a'.repeat(64)}),'previous');
 store.setPreferences({licenseAccepted:receipt});
 const reopened=createStore({storage});
 assert.deepEqual(reopened.getPreferences().licenseAccepted,receipt);
 assert.equal(storage.getItem(store.storageKey('real')),ledger);
 assert.deepEqual(receiptExport(receipt).receipt,receipt);
});
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.listeners={};this.textContent='';this.disabled=false;this.checked=false;this.hidden=false;this.attrs={}}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 setAttribute(k,v){this.attrs[k]=v}
 addEventListener(k,fn){this.listeners[k]=fn}
 find(fn){if(fn(this))return this;for(const n of this.children){const z=n.find?.(fn);if(z)return z}}
}
test('dedicated legal page is navigable and new receipt requires the user checkbox',()=>{
 const root=new Element('root');globalThis.document={createElement:tag=>new Element(tag)};
 let stored={version:'1.0',date},writes=0,back=false;
 const store={getPreferences:()=>({licenseAccepted:stored}),setPreferences:p=>{stored=p.licenseAccepted;writes++}};
 const host=renderLegal(root,{store,onBack:()=>back=true});
 const find=t=>host.find(n=>n.textContent===t);
 assert.ok(find('License & Legal'));assert.ok(find('Open legal package (PDF)'));
 for(const d of LEGAL_BUNDLE.documents)assert.ok(find(d.title));
 const status=host.find(n=>n.textContent.includes('previously acknowledged'));assert.ok(status);
 const accept=find('Acknowledge terms v1.0'),checkbox=host.find(n=>n.type==='checkbox');
 assert.equal(accept.disabled,true);accept.listeners.click();assert.equal(writes,0);
 checkbox.checked=true;checkbox.listeners.change();assert.equal(accept.disabled,false);accept.listeners.click();assert.equal(writes,1);assert.equal(legalReceiptStatus(stored),'current');
 assert.equal(checkbox.checked,false);assert.equal(accept.disabled,true);
 find('‹ Back').listeners.click();assert.equal(back,true);
 delete globalThis.document;
});
