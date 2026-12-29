import * as C from './core.js';
import {bulkSelectable,previewBulkCorrection} from './bulk-data.js';
import {listTags} from './tags-data.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const option=(id,name,selected)=>'<option value="'+esc(id)+'"'+(id===selected?' selected':'')+'>'+esc(name)+'</option>';
const button=(name,attr,style='v-quiet',disabled=false)=>'<button type="button" class="'+style+'" '+attr+(disabled?' disabled':'')+'>'+esc(name)+'</button>';
export function createBulkUI(){return {active:false,selected:new Set(),kind:'category',categoryId:'',subcategory:'',payee:'',tagText:'',preview:null,error:'',showAll:false};}
export function clearBulkPreview(bulk){bulk.preview=null;bulk.error='';bulk.showAll=false;}
export function clearBulkSelection(bulk){bulk.selected.clear();clearBulkPreview(bulk);}
export function selectBulkRows(bulk,rows){for(const t of rows)if(bulkSelectable(t))bulk.selected.add(t.id);clearBulkPreview(bulk);}
export function bulkRowControl(bulk,t){
 if(!bulk.active)return '';
 if(!bulkSelectable(t))return '<small class="v-bulk-linked">Linked fee · edit parent transfer</small>';
 return '<label class="v-bulk-check"><input type="checkbox" data-bulk-check="'+esc(t.id)+'"'+(bulk.selected.has(t.id)?' checked':'')+' aria-label="Select '+esc(t.payee||t.type)+' on '+esc(t.date)+'"><span>Select</span></label>'+(bulk.kind==='category'&&t.allocations?.length?'<small class="v-bulk-linked">Split categories: edit allocations individually.</small>':bulk.kind==='category'&&t.refundOf?'<small class="v-bulk-linked">Linked return: select its original expense for category changes.</small>':'');
}
const operations=[['category','Expense category & subcategory'],...(typeof C.incomeCategories==='function'?[['income-category','Income category & subcategory']]:[]),['payee','Payee'],['tags-add','Add tags'],['tags-remove','Remove tags'],['tags-replace','Replace assigned tags']];
function previewMarkup(p,showAll){
 const rows=showAll?p.changes:p.changes.slice(0,20);
 return '<section class="v-bulk-preview" role="status"><h3>Correction preview</h3><p><strong>'+p.changedCount+' transaction'+(p.changedCount===1?'':'s')+' affected</strong> · '+p.selectedCount+' selected'+(p.relatedCount?' · '+p.relatedCount+' related '+(p.relatedCount===1?'transaction':'transactions'):'')+(p.unchangedCount?' · '+p.unchangedCount+' selected unchanged':'')+'</p><p>Balances, amounts, dates, accounts, and links remain unchanged. Recurring schedules and saved favourite templates are not changed. Previously checked statement entries may require review after metadata changes.</p>'+
  (!p.changedCount?'<p>No corrections needed.</p>':'<div class="v-bulk-preview-rows">'+rows.map(row=>'<div><strong>'+esc(row.label)+'</strong><small>'+esc(row.date)+(row.related?' · Related transaction':'')+(row.inherited?' · Inherited tag change':'')+'</small><p>'+esc(row.before)+' → '+esc(row.after)+'</p></div>').join('')+'</div>')+
  (p.changes.length>20&&!showAll?button('Show all '+p.changes.length+' preview rows','data-bulk-show-preview'):'')+
  button('Apply '+p.changedCount+' corrections','data-bulk-apply','v-primary',!p.changedCount)+'</section>';
}
/** Toolbar only; selection and query remain in the established search view. */
export function renderBulkControls(panel,ctx,bulk,all,visible,redraw){
 if(!panel)return;
 panel.hidden=!bulk.active;if(!bulk.active){panel.innerHTML='';return;}
 const s=ctx.state,available=all.filter(bulkSelectable),allowed=new Set(available.map(t=>t.id));
 // Never allow stale or hidden-from-filter selections to be applied.
 for(const id of bulk.selected)if(!allowed.has(id))bulk.selected.delete(id);
 const income=bulk.kind==='income-category',categoryMode=income||bulk.kind==='category';
 const cats=(income?(C.incomeCategories?.(s)||[]):s.categories).filter(c=>!c.archived&&c.active!==false),cat=cats.find(c=>c.id===bulk.categoryId),picked=bulk.selected.size;
 const fields=categoryMode?'<label>New category<select data-bulk-category>'+option('',income?'Unclassified income':'Choose category',bulk.categoryId)+cats.map(c=>option(c.id,c.name,bulk.categoryId)).join('')+'</select></label>'+
 '<label>New subcategory<select data-bulk-subcategory>'+option('','No subcategory',bulk.subcategory)+(cat?.subcategories||[]).map(c=>option(c,c,bulk.subcategory)).join('')+'</select></label>':
 bulk.kind==='payee'?'<label>New payee<input data-bulk-payee list="bulk-payees" type="text" maxlength="100" value="'+esc(bulk.payee)+'" placeholder="Choose or enter a payee"></label><datalist id="bulk-payees">'+C.uniquePayees(s.payees||[]).map(p=>'<option value="'+esc(p)+'"></option>').join('')+'</datalist>':
 '<label>Tags (one per line)<textarea data-bulk-tags rows="3" placeholder="Christmas&#10;Wedding Anniversary">'+esc(bulk.tagText)+'</textarea></label>'+
 '<div class="v-bulk-tag-chips">'+listTags(s).map(t=>button(t,'data-bulk-tag="'+esc(t)+'"','v-quiet')).join('')+'</div>'+
 (bulk.kind==='tags-replace'?'<p>Replace all explicitly assigned tags. Leave blank to remove them all. Inherited tags follow the original expense or transfer.</p>':'<p>Enter or choose tags to '+(bulk.kind==='tags-add'?'add':'remove')+'. Other assigned tags stay unchanged.</p>');
 panel.innerHTML='<h2>Bulk corrections</h2><p><strong>'+picked+' selected</strong> of '+available.length+' editable matches. Linked transfer fees must be edited from the parent transfer.</p><div class="v-bulk-actions">'+
 button('Select visible','data-bulk-visible','v-quiet',!visible.some(bulkSelectable))+
 button('Select all matching','data-bulk-all','v-quiet',!available.length)+button('Clear selection','data-bulk-clear','v-quiet',!picked)+'</div><p>Selection clears when you change search filters. Only metadata is editable.</p>'+
 '<label>Correction<select data-bulk-kind>'+operations.map(([id,name])=>option(id,name,bulk.kind)).join('')+'</select></label>'+fields+
 button('Preview changes','data-bulk-preview','v-primary',!picked)+
 (bulk.error?'<p class="v-error" role="alert">'+esc(bulk.error)+'</p>':'')+
 (bulk.preview?previewMarkup(bulk.preview,bulk.showAll):'');
 const one=(sel,fn)=>{const node=panel.querySelector(sel);if(node)node.onclick=fn};
 const on=(sel,type,fn)=>panel.querySelector(sel)?.addEventListener(type,fn);
 // Do not redraw text controls on typing; clear preview and disable its Apply button.
 function invalidate(){clearBulkPreview(bulk);const old=panel.querySelector('.v-bulk-preview');if(old)old.remove();const error=panel.querySelector('.v-error');if(error)error.remove();}
 one('[data-bulk-visible]',()=>{selectBulkRows(bulk,visible);redraw()});
 one('[data-bulk-all]',()=>{selectBulkRows(bulk,all);redraw()});
 one('[data-bulk-clear]',()=>{clearBulkSelection(bulk);redraw()});
 on('[data-bulk-kind]','change',ev=>{bulk.kind=ev.target.value;bulk.categoryId='';bulk.subcategory='';clearBulkPreview(bulk);redraw()});
 on('[data-bulk-category]','change',ev=>{bulk.categoryId=ev.target.value;bulk.subcategory='';clearBulkPreview(bulk);redraw()});
 on('[data-bulk-subcategory]','change',ev=>{bulk.subcategory=ev.target.value;invalidate()});
 on('[data-bulk-payee]','input',ev=>{bulk.payee=ev.target.value;invalidate()});
 on('[data-bulk-tags]','input',ev=>{bulk.tagText=ev.target.value;invalidate()});
 panel.querySelectorAll('[data-bulk-tag]').forEach(b=>b.onclick=()=>{const tag=b.dataset.bulkTag;const current=bulk.tagText.split('\n').map(x=>x.trim()).filter(Boolean);if(!current.includes(tag))current.push(tag);bulk.tagText=current.join('\n');clearBulkPreview(bulk);redraw()});
 one('[data-bulk-preview]',()=>{try{
  const op=categoryMode?{kind:bulk.kind,categoryId:bulk.categoryId,subcategory:bulk.subcategory}:bulk.kind==='payee'?{kind:bulk.kind,payee:bulk.payee}:{kind:bulk.kind,tags:bulk.tagText.split('\n').map(x=>x.trim()).filter(Boolean)};
  bulk.preview=previewBulkCorrection(s,[...bulk.selected],op);bulk.error='';bulk.showAll=false;redraw();
 }catch(e){clearBulkPreview(bulk);bulk.error=e.message;redraw()}});
 one('[data-bulk-show-preview]',()=>{bulk.showAll=true;redraw()});
 one('[data-bulk-apply]',()=>{
  const plan=bulk.preview;if(!plan?.changedCount)return;
  if(!window.confirm('Apply '+plan.changedCount+' metadata corrections'+(plan.relatedCount?' (including '+plan.relatedCount+' related transactions)':'')+'? No balances or amounts will change.'))return;
  try{ctx.onChange(plan.state);clearBulkSelection(bulk);bulk.active=false;ctx.announce?.(plan.changedCount+' transaction corrections applied. Balances unchanged.');}
  catch(e){bulk.error=e.message;redraw()}
 });
}
