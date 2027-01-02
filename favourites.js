import * as core from './core.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function favouriteStar(state,t,attr='data-favourite-transaction'){
 if(!core.canFavourite(t))return '';
 const selected=!!core.favouriteFor(state,t.id),label=selected?'Remove from favourites':'Add to favourites';
 return '<button type="button" class="pf-favourite-star'+(selected?' selected':'')+'" '+attr+'="'+esc(t.id)+'" aria-label="'+label+'" title="'+label+'" aria-pressed="'+selected+'">'+(selected?'★':'☆')+'</button>';
}
export function toggleFavouriteFromView(ctx,transactionId){
 const next=structuredClone(ctx.state);
 const f=core.toggleFavourite(next,transactionId);ctx.onChange(next);ctx.announce?.(f?'Added to favourites.':'Removed from favourites.');
}
export function renderFavourites(root,ctx){
 const state=ctx.state,items=state.favouriteTransactions||[];
 const account=id=>state.accounts.find(a=>a.id===id),category=id=>state.categories.find(c=>c.id===id);
 const active=a=>a&&!a.archived&&a.active!==false;
 const row=f=>{
  const t=f.template,a=account(t.accountId),c=category(t.categoryId),ic=core.incomeCategories(state).find(c=>c.id===t.incomeCategoryId);
  const summary=t.type==='transfer'?[(a?.name||'Choose account')+' → '+(account(t.toAccountId)?.name||'Choose destination')]:[t.payee,t.allocations?.length?'Split categories':(t.type==='income'?ic?.name:c?.name),t.type==='income'?t.incomeSubcategory:t.subcategory,t.payments?.length?'Split payment · '+t.payments.length+' accounts':a?.name].filter(Boolean);
  const needsReview=(t.type==='income'&&!!t.incomeCategoryId&&!active(ic))||!active(a)||!!t.payments?.some(p=>!active(account(p.accountId)))||(t.type==='transfer'&&!active(account(t.toAccountId)))||(t.type==='expense'&&(!active(c)||t.allocations?.some(a=>!active(category(a.categoryId)))));
  return '<div class="v-list-item pf-fav-row"><button type="button" class="pf-fav-open" data-use-favourite="'+esc(f.id)+'"><span class="pf-fav-icon" aria-hidden="true">★</span><span><strong>'+esc(f.name)+'</strong><small>'+esc(summary.join(' · ')||t.type)+'</small>'+(needsReview?'<small class="v-negative">Review account or category</small>':'')+'</span><span class="v-number">'+esc(ctx.privacy?'••••':core.formatMoney(t.amount,t.currency))+' ›</span></button><div class="pf-fav-actions"><button type="button" class="v-quiet" data-rename-favourite="'+esc(f.id)+'">Rename</button><button type="button" class="v-quiet" data-remove-favourite="'+esc(f.id)+'" aria-label="Remove '+esc(f.name)+' from favourites">Remove</button></div></div>';
 };
 root.classList?.add('pf-view','pf-favourites-page');
 root.innerHTML='<header><button type="button" class="v-quiet" data-favourites-back>‹ Add transaction</button><h1>Favourites</h1><p>Keep your regular transactions one tap away. Using a favourite opens a new entry with today’s date; nothing is posted until you save.</p></header><p class="pf-fav-error v-negative" role="alert" hidden></p><section class="v-card">'+(items.length?'<div class="v-list">'+items.map(row).join('')+'</div>':'<div class="v-empty"><strong>No favourites yet</strong><p>Tap the ☆ star on a saved transaction to create a reusable shortcut.</p><button type="button" class="v-primary" data-favourite-activity>View activity</button></div>')+'</section>';
 const run=fn=>{try{fn()}catch(e){const error=root.querySelector('.pf-fav-error');if(error){error.textContent=e.message;error.hidden=false;}}};
 root.querySelector('[data-favourites-back]')?.addEventListener('click',()=>ctx.returnQuickAdd?ctx.returnQuickAdd():ctx.navigate('home'));
 root.querySelector('[data-favourite-activity]')?.addEventListener('click',()=>ctx.navigate('activity'));
 root.querySelectorAll('[data-use-favourite]').forEach(b=>b.addEventListener('click',()=>ctx.openEntry({favoriteId:b.dataset.useFavourite})));
 root.querySelectorAll('[data-remove-favourite]').forEach(b=>b.addEventListener('click',()=>run(()=>{
  const next=structuredClone(state);core.removeFavourite(next,b.dataset.removeFavourite);ctx.onChange(next);ctx.announce?.('Favourite removed. Your transactions are unchanged.');
 })));
 root.querySelectorAll('[data-rename-favourite]').forEach(b=>b.addEventListener('click',()=>run(()=>{
  const f=items.find(x=>x.id===b.dataset.renameFavourite);if(!f)return;
  const value=window.prompt('Rename favourite',f.name);if(value===null)return;
  const next=structuredClone(state);core.renameFavourite(next,f.id,value);ctx.onChange(next);ctx.announce?.('Favourite renamed.');
 })));
}
