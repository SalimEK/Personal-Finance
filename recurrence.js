// Shared recurrence editor: independent of transaction entry and route rendering.
import {parseMoney,formatMoney,shiftDate,currencyInput} from './core.js';
const e = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const opt=(values,selected)=>values.map(([value,label])=>'<option value="'+e(value)+'"'+(value===selected?' selected':'')+'>'+e(label)+'</option>').join('');
const money=(amount,currency)=>amount===undefined||amount===null?'':currencyInput(amount,currency,{fixed:true});
const limits={days:366,weeks:52,months:120,years:10};
const field=(title,html)=>'<label class="pf-field"><span>'+e(title)+'</span>'+html+'</label>';
export const recurrenceLabel=kind=>({repeat:'Repeat',subscription:'Subscription',installment:'Installments'}[kind||'repeat']||'Repeat');
export function recurrenceFields(defaults={}, {currency='USD',amount=0,lockedFirst=false,legacy=false,dueDate=null}={}){
 const p=defaults.installmentPlan??{};
 const first=lockedFirst?amount:p.firstAmount??amount;
 const mode=defaults.mode==='auto'&&!defaults.autoRecordFrom&&legacy?'legacy':defaults.mode||'manual';
 return '<div class="pf-recurrence-fields"><div data-amount-type-field>'+field('Bill amount type','<select name="amountType">'+opt([['fixed','Fixed · known amount'],['variable','Variable · estimated amount']],defaults.amountType||'fixed')+'</select>')+'</div><div data-estimate-method'+(defaults.amountType==='variable'?'':' hidden')+'>'+field('Next estimate','<select name="estimateMethod">'+opt([['average','Average of last 3 payments'],['manual','Use my entered estimate']],defaults.estimateMethod||'average')+'</select>')+'<p class="pf-inline-note">Your estimate is never recorded as an actual expense. Confirm the real amount when paying.</p></div><div class="v-grid2 pf-recurrence-kind">'+field('Recurrence type','<select name="kind">'+opt([['repeat','Repeat'],['subscription','Subscription'],['installment','Installments']],defaults.kind??'repeat')+'</select>')+
 (dueDate!==null?field('First due date','<input name="dueDate" type="date" required value="'+e(dueDate)+'">')+'</div>':'')+
 field('Frequency','<select name="frequency">'+opt([['monthly','Monthly'],['weekly','Weekly'],['yearly','Yearly'],['custom','Custom interval']],defaults.frequency??'monthly')+'</select>')+(dueDate===null?'</div>':'')+
 '<div data-custom-interval class="v-grid2"'+(defaults.frequency==='custom'?'':' hidden')+'>'+field('Every','<input name="intervalCount" type="number" inputmode="numeric" min="1" max="'+(limits[defaults.interval?.unit]||52)+'" step="1" value="'+e(defaults.interval?.count??2)+'">')+field('Interval unit','<select name="intervalUnit">'+opt([['days','Days'],['weeks','Weeks'],['months','Months'],['years','Years']],defaults.interval?.unit??'weeks')+'</select>')+'</div>'+
 field('Recording','<select name="mode">'+opt([['manual','Manual · confirm actual payment'],['auto','Automatic · record on due date'],...(legacy?[['legacy','Bank automatic · verify payment']]:[])],mode)+'</select>')+
 '<p class="pf-inline-note" data-recording-note>'+ (lockedFirst?'Manual: confirm actual payment. Automatic: record on the due date or when reopened. No bank connection; posted amounts remain editable.':'Manual: confirm the amount when paid. Automatic: the app records an expense on its scheduled date (or catches up when reopened), without contacting your bank. You can edit the posted amount later.')+'</p>'+
 '<div data-installment-fields hidden><h3>Installment plan</h3><div class="v-grid2">'+
 field('Total purchase amount','<input name="installmentTotal" inputmode="decimal" value="'+e(money(p.total,currency))+'">')+
 field(lockedFirst?'First payment (this expense)':'First payment / deposit','<input name="installmentFirst" inputmode="decimal" value="'+e(money(first,currency))+'" '+(lockedFirst?'readonly':'')+'>')+
 field('Number of payments after first','<input name="installmentCount" type="number" inputmode="numeric" min="1" max="360" step="1" value="'+e(p.remainingCount??'')+'">')+
 field('Regular installment','<input name="installmentRegular" inputmode="decimal" value="'+e(money(p.regularAmount,currency))+'">')+
 field('Final installment','<input name="installmentFinal" inputmode="decimal" value="'+e(money(p.finalAmount,currency))+'">')+
 '</div><button type="button" class="pf-secondary" data-installment-calc>Calculate regular and final amounts</button><p class="pf-inline-note" data-installment-preview></p></div></div>';
}
export function readRecurrence(form,currency='USD'){
 const kind=form.elements.namedItem('kind').value,frequency=form.elements.namedItem('frequency').value,mode=form.elements.namedItem('mode').value;
  const amountType=form.elements.namedItem('amountType')?.value||'fixed',estimateMethod=form.elements.namedItem('estimateMethod')?.value||'average';
 const result={kind,frequency,mode:amountType==='variable'?'manual':mode,amountType,...(amountType==='variable'?{estimateMethod}:{})};
 if(amountType==='variable'&&kind==='installment')throw Error('Installments require fixed payment amounts.');
 if(frequency==='custom'){const count=Number(form.elements.namedItem('intervalCount').value),unit=form.elements.namedItem('intervalUnit').value;if(!Object.hasOwn(limits,unit)||!Number.isInteger(count)||count<1||count>limits[unit])throw Error('Choose a valid interval: 1–366 days, 1–52 weeks, 1–120 months or 1–10 years.');result.interval={count,unit};}
 if(kind==='installment'){
  const get=n=>form.elements.namedItem(n).value;
  const total=parseMoney(get('installmentTotal'),currency),firstAmount=parseMoney(get('installmentFirst'),currency),regularAmount=parseMoney(get('installmentRegular'),currency),finalAmount=parseMoney(get('installmentFinal'),currency),remainingCount=Number(get('installmentCount'));
  if(!Number.isInteger(remainingCount)||remainingCount<1||remainingCount>360)throw Error('Enter 1–360 payments after the first payment.');
  if(firstAmount<=0||regularAmount<=0||finalAmount<=0)throw Error('Enter positive first, regular and final payment amounts.');
  if(BigInt(firstAmount)+BigInt(regularAmount)*BigInt(remainingCount-1)+BigInt(finalAmount)!==BigInt(total))throw Error('Payments must equal the total purchase amount. Adjust amounts or calculate again.');
  result.installmentPlan={total,firstAmount,regularAmount,finalAmount,remainingCount};
 }
 return result;
}
export function wireRecurrenceFields(form,currencyReader=()=> 'USD'){
 const named=n=>form.elements.namedItem(n),area=form.querySelector('[data-installment-fields]'),preview=form.querySelector('[data-installment-preview]');
 if(!area)return;
 const refresh=()=>{
  const custom=form.querySelector('[data-custom-interval]');
  if(custom){const active=named('frequency').value==='custom',count=named('intervalCount'),unit=named('intervalUnit');custom.hidden=!active;count.disabled=unit.disabled=!active;count.required=unit.required=active;count.max=String(limits[unit.value]||52);}
  const use=named('kind').value==='installment';
  const amountType=named('amountType'),estimate=named('estimateMethod'),mode=named('mode'),estimateArea=form.querySelector('[data-estimate-method]');
  if(amountType){
   if(use)amountType.value='fixed';
   amountType.disabled=use;
   const variable=amountType.value==='variable';
   if(variable&&mode)mode.value='manual';
   if(mode)mode.disabled=variable;
   if(estimate)estimate.disabled=!variable;
   if(estimateArea)estimateArea.hidden=!variable;
   const amountLabel=form.querySelector('[data-regular-bill-amount] label');
   if(amountLabel?.firstChild?.nodeType===3)amountLabel.firstChild.textContent=variable?(estimate?.value==='manual'?'Estimated amount':'Initial estimate'):'Expected amount';
   const recordingNote=form.querySelector('[data-recording-note]');
   if(recordingNote){if(!recordingNote.dataset.fixedText)recordingNote.dataset.fixedText=recordingNote.textContent;recordingNote.textContent=variable?'Variable bills require you to confirm the actual amount.':recordingNote.dataset.fixedText;}
  }
  area.hidden=!use;
  area.querySelectorAll('input').forEach(el=>{el.disabled=!use;el.required=use});
  const standard=form.querySelector('[data-regular-bill-amount]');if(standard){standard.hidden=use;standard.querySelector('input').required=!use;standard.querySelector('input').disabled=use;}
  if(!use)return;
  try{
    const p=readRecurrence(form,currencyReader()).installmentPlan;
    preview.textContent=(p.remainingCount+1)+' payments · '+formatMoney(p.total,currencyReader())+' in total';
  }catch(error){preview.textContent=error.message}
 };
 area.querySelectorAll('input').forEach(el=>el.addEventListener('input',refresh));
 named('kind').addEventListener('change',refresh);
 named('amountType')?.addEventListener('change',refresh);
 named('estimateMethod')?.addEventListener('change',refresh);
 named('frequency').addEventListener('change',refresh);
 named('intervalUnit')?.addEventListener('change',refresh);
 named('intervalCount')?.addEventListener('input',refresh);
 form.querySelector('[data-installment-calc]').onclick=()=>{
  try{
   const currency=currencyReader(),total=parseMoney(named('installmentTotal').value,currency),first=parseMoney(named('installmentFirst').value,currency),count=Number(named('installmentCount').value);
   if(!Number.isInteger(count)||count<1||count>360||first<=0||total-first<count)throw Error('Enter a valid total, first amount, and number of remaining payments.');
   const regular=Math.floor((total-first)/count),final=total-first-regular*(count-1);
   named('installmentRegular').value=money(regular,currency);
   named('installmentFinal').value=money(final,currency);
   refresh();
  }catch(error){preview.textContent=error.message}
 };
 refresh();
}
export function chooseRecurrence(root,{date,amount,currency,payee,defaults,onSelect}){
 const d=document.createElement('dialog');d.className='pf-payee-dialog pf-recurrence-dialog';d.setAttribute('aria-labelledby','recurrence-title');
 const chosen=defaults||{name:payee,kind:'repeat',mode:'manual',frequency:'monthly',dueDate:date};
 d.innerHTML='<form class="v-form" data-recurrence-setup><header><h2 id="recurrence-title">Recurring payment</h2><button type="button" data-close aria-label="Close">×</button></header>'+
 '<div class="pf-recurrence-body">'+field('Bill name','<input name="recurringName" maxlength="120" placeholder="Bill name" value="'+e(chosen.name??payee)+'">')+
 recurrenceFields(chosen,{currency,amount,lockedFirst:true,dueDate:chosen.dueDate||date})+'<p class="pf-inline-note">This transaction pays the first occurrence. Future payments follow this schedule.</p><p role="alert" data-error></p></div>'+
 '<footer><button type="submit" class="pf-primary">Use recurring setup</button>'+(defaults?'<button type="button" class="pf-secondary" data-remove>Do not repeat</button>':'')+'</footer></form>';
 root.append(d);
 const form=d.querySelector('form');wireRecurrenceFields(form,()=>currency);
 const close=()=>{d.close();d.remove()};
 d.querySelector('[data-close]').onclick=close;d.querySelector('[data-remove]')?.addEventListener('click',()=>{close();onSelect(null)});
 d.addEventListener('cancel',()=>d.remove());
 form.onsubmit=ev=>{
  ev.preventDefault();if(!form.reportValidity())return;
  try{const options=readRecurrence(form,currency);options.name=form.elements.namedItem('recurringName').value.trim();options.dueDate=form.elements.namedItem('dueDate').value;close();onSelect(options)}
  catch(error){d.querySelector('[data-error]').textContent=error.message}
 };
 d.showModal();
}
