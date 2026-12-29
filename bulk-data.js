import * as C from './core.js';
import {listTags,normaliseTags,tagName,tagKey,registerTags,transactionTags} from './tags-data.js';
const copy=v=>JSON.parse(JSON.stringify(v));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fail=msg=>{throw Error(msg)};
const ensure=(ok,msg)=>{if(!ok)fail(msg)};
const categoryKinds=new Set(['expense','refund']);
const modes=new Set(['category','income-category','payee','tags-add','tags-remove','tags-replace']);
const metadata=new Set(['categoryId','subcategory','incomeCategoryId','incomeSubcategory','payee','tags','updatedAt']);
const immutable=t=>Object.fromEntries(Object.entries(t).filter(([k])=>!metadata.has(k)));
export const bulkSelectable=t=>!!t&&!t.transferFeeOf;
const label=(s,t)=>t.payee||s.categories.find(c=>c.id===t.categoryId)?.name||({'transfer':'Transfer','adjustment':'Balance adjustment','income':'Income'}[t.type])||'Transaction';
function normalizeOperation(s,op){
 ensure(op&&typeof op==='object'&&!Array.isArray(op)&&modes.has(op.kind),'Choose a supported correction.');
 const allowed=op.kind==='category'||op.kind==='income-category'?['kind','categoryId','subcategory']:op.kind==='payee'?['kind','payee']:['kind','tags'];
 ensure(Object.keys(op).every(k=>allowed.includes(k)),'Bulk corrections cannot change financial fields.');
 if(op.kind==='income-category'){
  ensure(typeof C.incomeCategories==='function','Income classification is unavailable.');
  if(!op.categoryId){ensure(!op.subcategory,'Choose an income category before its subcategory.');return {kind:op.kind,categoryId:'',subcategory:''};}
  const c=C.incomeCategories(s).find(x=>x.id===op.categoryId&&!x.archived&&x.active!==false);
  ensure(c,'Choose an active income category.');
  const sub=String(op.subcategory||'').trim();ensure(!sub||c.subcategories.includes(sub),'Choose a subcategory from the selected income category.');
  return {kind:op.kind,categoryId:c.id,subcategory:sub};
 }
 if(op.kind==='category'){
  const c=s.categories.find(x=>x.id===op.categoryId&&!x.archived&&x.active!==false);
  ensure(c,'Choose an active category.');
  const sub=String(op.subcategory||'').trim();
  ensure(!sub||c.subcategories.includes(sub),'Choose a subcategory from the selected category.');
  return {kind:op.kind,categoryId:c.id,subcategory:sub};
 }
 if(op.kind==='payee'){
  ensure(typeof op.payee==='string','Enter a payee name.');
  const name=op.payee.trim().normalize('NFC');
  ensure(name&&name.length<=100&&!/[\u0000-\u001f\u007f]/u.test(name),'Payee must contain 1–100 characters.');
  const existing=s.payees.find(x=>C.payeeKey(x)===C.payeeKey(name));
  return {kind:op.kind,payee:existing||name};
 }
 ensure(Array.isArray(op.tags),'Enter tags, one per line.');
 const tags=normaliseTags(op.tags.map(tagName),listTags(s));
 ensure(op.kind==='tags-replace'||tags.length,'Enter at least one tag.');
 return {kind:op.kind,tags};
}
function tagChange(t,op,known){
 const old=t.tags||[];
 if(op.kind==='tags-replace')return op.tags;
 if(op.kind==='tags-add')return normaliseTags([...new Map([...old,...op.tags].map(x=>[tagKey(x),x])).values()],known);
 const keys=new Set(op.tags.map(tagKey));
 return old.filter(x=>!keys.has(tagKey(x)));
}
function categoryLabel(s,t){
 if(t.type==='income')return [(C.incomeCategories?.(s)||[]).find(c=>c.id===t.incomeCategoryId)?.name||'Unclassified income',t.incomeSubcategory||''].filter(Boolean).join(' · ');
 return [s.categories.find(c=>c.id===t.categoryId)?.name||'No category',t.subcategory||''].filter(Boolean).join(' · ');
}
const tagsLabel=values=>values.length?values.join(' · '):'No tags';
/**
 * Return a complete preview and isolated validated state. Call only from a
 * current result set; callers must explicitly confirm before saving it.
 * Selected ordinary refunds must include their original for category edits.
 * Non-split original expenses bring all linked credits into the preview.
 */
export function previewBulkCorrection(s,ids,operation){
 ensure(Array.isArray(ids)&&ids.length&&new Set(ids).size===ids.length,'Select at least one transaction.');
 const source=new Map(s.transactions.map(t=>[t.id,t]));
 const selected=new Set(ids);
 for(const id of ids)ensure(source.has(id),'A selected transaction no longer exists. Clear the selection and search again.');
 const picked=ids.map(id=>source.get(id));
 ensure(picked.every(bulkSelectable),'Transfer fee entries cannot be corrected independently. Open the parent transfer instead.');
 const op=normalizeOperation(s,operation),work=copy(s),byId=new Map(work.transactions.map(t=>[t.id,t])),targets=new Set(ids);
 if(op.kind==='category'){
  ensure(picked.every(t=>categoryKinds.has(t.type)),'Category corrections require expenses or refunds. Use a different selection.');
  for(const t of picked){
   ensure(!t.allocations?.length,'Split-category transactions cannot be bulk recategorized. Edit their allocations individually.');
   if(t.refundOf)ensure(selected.has(t.refundOf),'Select the original expense with its linked return for a category correction.');
   if(t.type==='expense')for(const linked of s.transactions.filter(r=>r.refundOf===t.id)){
    ensure(!linked.allocations?.length,'A linked return has split allocations. Edit the expense and return individually.');
    targets.add(linked.id);
   }
  }
 }else if(op.kind==='income-category'){
  ensure(picked.every(t=>t.type==='income'),'Income category corrections require income transactions only.');
 }else if(op.kind==='payee'){
  ensure(picked.every(t=>['expense','refund','income'].includes(t.type)),'Payee corrections require expenses, refunds or income. Transfers and adjustments do not have a payee.');
 }
 const known=listTags(s),changes=[],tagMode=op.kind.startsWith('tags-');
 for(const id of targets){
  const original=source.get(id),t=byId.get(id);
  if(op.kind==='category'){t.categoryId=op.categoryId;if(op.subcategory)t.subcategory=op.subcategory;else delete t.subcategory;}
  else if(op.kind==='income-category'){if(op.categoryId)t.incomeCategoryId=op.categoryId;else delete t.incomeCategoryId;if(op.subcategory)t.incomeSubcategory=op.subcategory;else delete t.incomeSubcategory;}
  else if(op.kind==='payee'){t.payee=op.payee;if(!work.payees.some(p=>C.payeeKey(p)===C.payeeKey(op.payee)))work.payees.push(op.payee);}
  else{
   const next=tagChange(t,op,known);
   if(next.length){t.tags=next;registerTags(work,next);}else delete t.tags;
  }
  const before=op.kind==='category'||op.kind==='income-category'?categoryLabel(s,original):op.kind==='payee'?(original.payee||'No payee'):tagsLabel(transactionTags(s,original));
  // Tag inheritance is recomputed after every selected row is updated.
  if(!tagMode){
   const after=op.kind==='category'||op.kind==='income-category'?categoryLabel(work,t):(t.payee||'No payee');
   if(before!==after){t.updatedAt=new Date().toISOString();changes.push({id,label:label(s,original),date:original.date,before,after,related:!selected.has(id)});}
  }
 }
 if(tagMode){
  for(const original of s.transactions.filter(t=>selected.has(t.id)||selected.has(t.refundOf)||selected.has(t.transferFeeOf))){
   const t=byId.get(original.id),before=transactionTags(s,original),after=transactionTags(work,t),explicitChanged=!equal(original.tags||[],t.tags||[]);
   if(explicitChanged||!equal(before,after)){
    if(explicitChanged)t.updatedAt=new Date().toISOString();
    const explicitOnly=explicitChanged&&equal(before,after);
    changes.push({id:t.id,label:label(s,original),date:original.date,before:tagsLabel(explicitOnly?original.tags||[]:before)+(explicitOnly?' (assigned)':''),after:tagsLabel(explicitOnly?t.tags||[]:after)+(explicitOnly?' (assigned)':''),related:!selected.has(t.id),inherited:!explicitChanged});
   }
  }
  // Do not silently claim that an inherited tag was removed from a selected
  // credit/fee if its unselected parent still supplies that tag.
  if(op.kind!=='tags-add')for(const t of picked.filter(t=>t.refundOf&&!selected.has(t.refundOf))){
   const parentTags=source.get(t.refundOf)?.tags||[];
   const wanted=op.kind==='tags-remove'?parentTags.filter(x=>op.tags.some(y=>tagKey(y)===tagKey(x))):parentTags.filter(x=>!op.tags.some(y=>tagKey(y)===tagKey(x)));
   ensure(!wanted.length,'A selected return inherits tags from its expense. Select that original expense too, or leave the inherited tags unchanged.');
  }
 }
 // Prove metadata-only mutation, then validate all linkage/amounts/reference
 // rules, including split payments, credits, receipts and bill snapshots.
 ensure(work.transactions.length===s.transactions.length,'Correction must preserve all transaction records.');
 for(let i=0;i<s.transactions.length;i++)ensure(equal(immutable(s.transactions[i]),immutable(work.transactions[i])),'Correction cannot change transaction money, dates, accounts or links.');
 C.validateState(work);
 ensure(equal(C.accountBalances(s),C.accountBalances(work)),'Correction must not affect account balances.');
 const related=changes.filter(x=>x.related).length;
 return {state:work,operation:op,selectedCount:ids.length,changedCount:changes.length,relatedCount:related,unchangedCount:ids.length-changes.filter(x=>!x.related).length,changes};
}
