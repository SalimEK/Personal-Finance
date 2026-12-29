// Optional labels belong to a whole ledger transaction, never its allocations.
export const PRESET_TAGS=Object.freeze(['Christmas','Valentine','Wedding Anniversary','Baby’s Birthday','Easter','New Year']);
export const tagKey=value=>String(value??'').trim().normalize('NFC').toLowerCase();
export const isPresetTag=value=>PRESET_TAGS.some(t=>tagKey(t)===tagKey(value));
export function tagName(value){
 if(typeof value!=='string')throw Error('Enter a tag name.');
 const name=value.trim().normalize('NFC');
 if(!name||name.length>80||/[\u0000-\u001f\u007f]/u.test(name))throw Error('Tag names must contain 1–80 characters and no control characters.');
 return name;
}
export function normaliseTags(value,known=[]){
 if(value==null)return [];
 if(!Array.isArray(value)||value.length>50)throw Error('Choose up to 50 tags per transaction.');
 const canonical=new Map([...known,...PRESET_TAGS].map(v=>[tagKey(v),v])),seen=new Set(),result=[];
 for(const v of value){const name=tagName(v),key=tagKey(name);if(!seen.has(key)){seen.add(key);result.push(canonical.get(key)||name)}}
 return result;
}
export function validateTags(value,max=50){
 if(value===undefined)return;
 if(!Array.isArray(value)||value.length>max)throw Error('Invalid saved tags.');
 const seen=new Set();
 for(const v of value){const name=tagName(v),key=tagKey(name);if(name!==v||seen.has(key))throw Error('Invalid or duplicate saved tag.');seen.add(key)}
}
const unique=values=>{const seen=new Set(),result=[];for(const v of values){const name=tagName(v),key=tagKey(name);if(!seen.has(key)){seen.add(key);result.push(name)}}return result};
function taggedRecords(s){return [...s.transactions,...(s.favouriteTransactions||[]).map(f=>f.template).filter(Boolean)]}
export function listTags(s){
 return unique([...PRESET_TAGS,...(s.tags||[]),...taggedRecords(s).flatMap(t=>t.tags||[])]).sort((a,b)=>a.localeCompare(b,undefined,{sensitivity:'base'}));
}
export function registerTags(s,values){
 if(!values?.length)return;
 const current=s.tags||[],add=normaliseTags(values,current);
 if(add.length){const custom=unique([...(s.tags||[]),...add]).filter(t=>!isPresetTag(t));if(custom.length)s.tags=custom;}
}
export function createTag(s,value){
 const name=tagName(value);
 if(listTags(s).some(t=>tagKey(t)===tagKey(name)))throw Error('That tag already exists.');
 s.tags=unique([...(s.tags||[]),name]);return name;
}
function replaceTag(s,from,to){
 if(isPresetTag(from))throw Error('Preset tags cannot be renamed, merged away or deleted. Remove them from individual transactions instead.');
 const key=tagKey(from),names=listTags(s);if(!names.some(t=>tagKey(t)===key))throw Error('Tag not found.');
 const replaces=values=>unique((values||[]).flatMap(v=>tagKey(v)===key?(to?[to]:[]):[v]));
 // Keep all known tags even when their last attached transaction is removed.
 s.tags=replaces(names).filter(t=>!isPresetTag(t));
 for(const t of taggedRecords(s)){if(!t.tags?.some(v=>tagKey(v)===key))continue;const next=replaces(t.tags);if(next.length)t.tags=next;else delete t.tags;}
}
export function renameTag(s,from,value){
 const name=tagName(value);if(listTags(s).some(t=>tagKey(t)===tagKey(name)&&tagKey(t)!==tagKey(from)))throw Error('That tag already exists. Use Merge instead.');
 replaceTag(s,from,name);return name;
}
export function mergeTag(s,from,to){
 const name=listTags(s).find(t=>tagKey(t)===tagKey(to));if(!name||tagKey(from)===tagKey(name))throw Error('Choose a different existing tag to merge into.');
 replaceTag(s,from,name);return name;
}
export function removeTag(s,name){replaceTag(s,name,null)}
// Refunds/reimbursements follow the original expense's current tags, including
// past refunds after reassignment. A transfer fee follows its parent transfer.
export function inheritedTags(s,t){
 const parentId=t.type==='refund'?t.refundOf:t.transferFeeOf;
 return parentId?(s.transactions.find(x=>x.id===parentId)?.tags||[]):[];
}
export function transactionTags(s,t){return unique([...(t.tags||[]),...inheritedTags(s,t)])}
