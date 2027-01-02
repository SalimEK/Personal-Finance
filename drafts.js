/* UI-only draft protection. Financial data is still written atomically by createStore. */
export const isFinanceStorageEvent=event=>event?.key===null||typeof event?.key==='string'&&event.key.startsWith('personal-finance.v1.');
export function editScope(el){
 if(!el?.closest)return null;
 const form=el.closest('form');
 if((form?.matches?.('.pf-entry-form')||form?.matches?.('[data-recurrence-setup]')||form?.matches?.('[data-next-estimate-form]')||form?.matches?.('[data-category-warning-form]')))return 'entry-or-account-form'; // redrawn on currency/account changes
 return form||el.closest('.pf-draft-field-group')||el.closest('.pf-setting-list-row')||el.closest('[data-detail]')||el.closest('.pf-setting-card')||null;
}
export function createDraftGuard(confirm=message=>window.confirm(message)){
 const dirty=new Set();let action=null,stale=false;
 const clear=()=>{dirty.clear();action=null;stale=false};
 return {
  mark(el){if(!el?.matches?.('input:not([type=file]):not([type=hidden]),textarea,select')||el.disabled)return;const scope=editScope(el);if(scope)dirty.add(scope)},
  setAction(el){action=editScope(el)},
  get dirty(){return dirty.size>0},
  get stale(){return stale},
  clear,
  conflict(){if(dirty.size)stale=true;return stale},
  discard(){if(dirty.size&&!confirm('Discard your unsaved changes?'))return false;clear();return true},
  beforeCommit(){if(stale)throw Error('Records or the date changed while this form was open. Your draft is still here. Copy any unsaved details, reopen the screen, and review the latest records before saving.');if([...dirty].some(scope=>scope!==action)&&!confirm('Saving this change will discard other unsaved fields on this screen. Continue?'))return false;return true},
 };
}
