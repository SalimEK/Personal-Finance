import {LEGAL_BUNDLE} from './legal-content.js';
export const LEGAL_VERSION=LEGAL_BUNDLE.version;
export function legalReceiptStatus(receipt){
 if(!receipt||receipt.version!==LEGAL_VERSION||typeof receipt.date!=='string'||!Number.isFinite(Date.parse(receipt.date)))return 'missing';
 if(!('fingerprint' in receipt)&&!('accepted' in receipt))return 'legacy';
 return receipt.accepted===true&&receipt.fingerprint===LEGAL_BUNDLE.fingerprint?'current':'previous';
}
export function makeLegalReceipt(date=new Date().toISOString()){
 if(typeof date!=='string'||!Number.isFinite(Date.parse(date)))throw Error('Invalid acknowledgement date');
 return {version:LEGAL_VERSION,date,accepted:true,fingerprint:LEGAL_BUNDLE.fingerprint,application:'Stamilevo: Finance'};
}
function receiptCopy(receipt){
 const result={version:receipt.version,date:receipt.date};
 if(receipt.accepted===true)result.accepted=true;
 if(typeof receipt.fingerprint==='string'&&/^[a-f0-9]{64}$/i.test(receipt.fingerprint))result.fingerprint=receipt.fingerprint;
 if(receipt.application==='Stamilevo: Finance')result.application=receipt.application;
 return result;
}
export function receiptExport(receipt,history=[]){
 let status=legalReceiptStatus(receipt);
 if(status==='missing')throw Error('No valid acknowledgement is recorded.');
 return {application:'Stamilevo: Finance',status,receipt:receiptCopy(receipt),...(history.length?{previousAcknowledgements:history.filter(r=>legalReceiptStatus(r)!=='missing').map(receiptCopy)}:{}),note:status==='legacy'?'An acknowledgement of the previous inline version 1.0 terms. The earlier release did not store a document-set fingerprint.':'Local acknowledgement record; not a digitally signed receipt.'};
}
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const button=(label,handler,kind='secondary')=>{const n=el('button','pf-setting-button '+kind,label);n.type='button';n.addEventListener('click',handler);return n};
const para=(text,cls='pf-setting-help')=>el('p',cls,text);
function downloadBlob(filename,blob){let url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}
export function renderLegalDocument(doc){
 const details=el('details','pf-setting-details');
 details.append(el('summary',null,doc.title));
 for(let part of doc.text.trim().split(/\n\n+/)){
  part=part.trim();if(part.startsWith('# '))continue;
  details.append(part.startsWith('## ')?el('h3',null,part.slice(3)):para(part));
 }
 return details;
}
export function openLegalPDF(opener){
 const dialog=el('dialog','pf-legal-pdf');dialog.setAttribute('aria-label','Stamilevo: Finance legal package PDF');
 const top=el('div','pf-legal-pdf-header'),title=el('h2',null,'Legal package (PDF)'),close=button('Close PDF',()=>dialog.close());top.append(title,close);
 const tools=el('div','pf-legal-pdf-tools'),counter=para('','pf-setting-state'),status=para('','pf-legal-pdf-status');
 counter.setAttribute('aria-live','polite');status.setAttribute('role','status');
 const scroll=el('div','pf-legal-pdf-scroll'),image=el('img');scroll.append(image);
 let page=0,zoomed=false,file=null,alive=true;
 const previous=button('‹ Previous',()=>{if(page>0){page--;draw()}}),next=button('Next ›',()=>{if(page+1<LEGAL_BUNDLE.pages.length){page++;draw()}});
 const zoom=button('Zoom in',()=>{zoomed=!zoomed;image.classList.toggle('zoomed',zoomed);zoom.textContent=zoomed?'Fit page':'Zoom in'});
 const save=button('Save PDF',async()=>{
  if(!file)return;
  try{
   if(navigator.share&&navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'Stamilevo: Finance Legal package'});return}
   if(navigator.standalone===true||(matchMedia('(display-mode: standalone)').matches&&/iPhone|iPad|iPod/.test(navigator.userAgent))){
    status.textContent='Open the Stamilevo: Finance website in Safari to save the PDF. You can close this reader to return here.';return
   }
   downloadBlob(file.name,file);
  }catch(error){if(error?.name!=='AbortError')status.textContent='Could not save the PDF. The pages remain readable in this app.'}
 });
 save.disabled=true;
 tools.append(previous,counter,next,zoom,save);
 function draw(){image.src=LEGAL_BUNDLE.pages[page].path;image.alt='Legal package page '+(page+1)+' of '+LEGAL_BUNDLE.pages.length;counter.textContent=(page+1)+' / '+LEGAL_BUNDLE.pages.length;previous.disabled=page===0;next.disabled=page===LEGAL_BUNDLE.pages.length-1;scroll.scrollTop=scroll.scrollLeft=0}
 image.addEventListener('error',()=>{status.textContent='Page preview unavailable. Close the reader to access the same full legal text.'});
 fetch(LEGAL_BUNDLE.pdf.path).then(r=>{if(!r.ok)throw Error('PDF unavailable');return r.blob()}).then(blob=>{
  if(!alive)return;file=new File([blob],'Stamilevo-Finance-Legal-Package.pdf',{type:'application/pdf'});save.disabled=false;
 }).catch(()=>{if(alive)status.textContent='PDF download unavailable. Legal text remains available in this app.'});
 const y=window.scrollY;
 dialog.addEventListener('close',()=>{alive=false;dialog.remove();window.scrollTo(0,y);opener.focus({preventScroll:true})},{once:true});
 dialog.append(top,tools,status,scroll);document.body.append(dialog);draw();dialog.showModal();close.focus();
}
export function renderLegal(root,{store,onBack=()=>{},beforeCommit=()=>true,onCommitted=()=>{}}){
 const host=el('div','pf-settings pf-legal');root.replaceChildren(host);
 const heading=el('header','pf-settings-heading');heading.append(button('‹ Back',onBack),el('h1',null,'License & Legal'));host.append(heading);
 const hero=el('section','pf-setting-card pf-legal-hero');hero.append(el('h2',null,'Stamilevo: Finance'),para('Legal protection package · Terms version '+LEGAL_VERSION),para('Copyright © 2026 Salim El Khoury · All rights reserved.'));
 const pdf=button('Open legal package (PDF)',()=>openLegalPDF(pdf),'primary');hero.append(pdf,para('The original PDF and its page previews are available offline after the app is installed. Review the full text below.'));host.append(hero);
 const docs=el('section','pf-setting-card');docs.append(el('h2',null,'Legal documents'));
 for(let doc of LEGAL_BUNDLE.documents)docs.append(renderLegalDocument(doc));
 host.append(docs);
 const ack=el('section','pf-setting-card'),status=para('','pf-setting-state'),notice=para('','pf-setting-notice');
 notice.setAttribute('role','status');notice.hidden=true;ack.append(el('h2',null,'License acknowledgement'),status);
 let receipt=null,receiptError=null,history=[],importedHistory=[];
 try{const prefs=store.getPreferences();receipt=prefs.licenseAccepted;history=Array.isArray(prefs.licenseAcceptanceHistory)?prefs.licenseAcceptanceHistory.filter(r=>legalReceiptStatus(r)!=='missing').map(receiptCopy):[];importedHistory=Array.isArray(prefs.importedLegalReceipts)?prefs.importedLegalReceipts.filter(r=>legalReceiptStatus(r)!=='missing').map(receiptCopy):[]}catch(error){receiptError=error}
 const updateStatus=()=>{
  const state=legalReceiptStatus(receipt);
  status.textContent=state==='current'?'Current legal package acknowledged on '+new Date(receipt.date).toLocaleDateString()+'.':state==='legacy'?'Version 1.0 terms previously acknowledged on '+new Date(receipt.date).toLocaleDateString()+'. The new document package reorganizes those terms; your earlier acknowledgement remains valid.':state==='previous'?'An earlier package acknowledgement is retained. Review the current documents and acknowledge them if you wish.':'Terms have not yet been acknowledged.';
  if(receiptError)status.textContent='Your saved preferences could not be read. They have not been changed.';
  return state;
 };
 const check=el('input');check.type='checkbox';const label=el('label','pf-legal-check');label.append(check,el('span',null,'I have read and acknowledge the version 1.0 terms.'));
 const accept=button('Acknowledge terms v1.0',()=>{
  if(!check.checked||receiptError)return;
  try{if(!beforeCommit())return;const value=makeLegalReceipt();const nextHistory=legalReceiptStatus(receipt)!=='missing'?[...history,receiptCopy(receipt)]:history;store.setPreferences({licenseAccepted:value,licenseAcceptanceHistory:nextHistory});history=nextHistory;receipt=value;onCommitted();updateStatus();check.checked=false;accept.disabled=true;exportButton.disabled=false;notice.hidden=false;notice.textContent='License acknowledgement recorded on this device.'}
  catch(error){notice.hidden=false;notice.textContent=error.message||'Could not save acknowledgement.'}
 },'primary');
 accept.disabled=true;check.disabled=Boolean(receiptError);check.addEventListener('change',()=>{accept.disabled=!check.checked||Boolean(receiptError)});
 const exportButton=button('Export acknowledgement receipt',()=>{try{downloadBlob('Stamilevo-Finance-License-Receipt.json',new Blob([JSON.stringify(receiptExport(receipt,history),null,2)],{type:'application/json'}))}catch(error){notice.hidden=false;notice.textContent=error.message}});
 exportButton.disabled=updateStatus()==='missing'||Boolean(receiptError);
 if(importedHistory.length)ack.append(para(importedHistory.length+' receipt(s) imported from backups, for reference only. Review and acknowledge the terms here if needed.'));
 ack.append(label,accept,exportButton,notice,para('Acknowledgements are stored only on this device. No financial records are included in the receipt.'),para('Document-set SHA-256: '+LEGAL_BUNDLE.fingerprint));
 host.append(ack,para('Stamilevo: Finance · Local records · No default password','pf-setting-footer'));return host;
}
