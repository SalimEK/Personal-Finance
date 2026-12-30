// ISO 4217 currency registry with stable minor-unit precision.
// LBP deliberately stays in whole pounds: existing ledgers use that unit.
export const BASE_CURRENCIES=['USD','LBP','EUR'];
const ISO_CODES=new Set(('AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BOV BRL BSD BTN BWP BYN BZD CAD CDF CHE CHF CHW CLF CLP CNY COP COU CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MXV MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD USN UYI UYU UYW UZS VED VES VND VUV WST XAF XCD XCG XOF XPF YER ZAR ZMW ZWG').split(' '));
const ZERO=new Set('BIF CLP DJF GNF ISK JPY KMF KRW LBP PYG RWF UGX UYI VND VUV XAF XOF XPF'.split(' '));
const THREE=new Set('BHD IQD JOD KWD LYD OMR TND'.split(' '));
const FOUR=new Set(['CLF','UYW']);
export const isCurrencyCode=code=>typeof code==='string'&&ISO_CODES.has(code);
export const allCurrencyCodes=()=>[...ISO_CODES].sort();
export function currencyDecimals(code){if(!isCurrencyCode(code))throw Error('Unsupported currency.');return ZERO.has(code)?0:THREE.has(code)?3:FOUR.has(code)?4:2;}
export const currencyScale=code=>10**currencyDecimals(code);
export function currencyInput(minor,code,{fixed=false}={}){
 if(minor===undefined||minor===null)return '';
 if(!Number.isSafeInteger(minor))throw Error('Invalid minor-unit amount.');
 const digits=currencyDecimals(code),scale=10n**BigInt(digits),abs=BigInt(Math.abs(minor)),whole=abs/scale,part=abs%scale;
 const frac=digits?(String(part).padStart(digits,'0')):'';
 const suffix=fixed?frac:frac.replace(/0+$/,'');
 return (minor<0?'-':'')+String(whole)+(suffix?'.'+suffix:'');
}

export function currencyName(code){try{return new Intl.DisplayNames(['en'],{type:'currency'}).of(code)||code;}catch{return code;}}
export const foreignCurrencies=(...codes)=>[...new Set(codes.flat().filter(c=>c&&c!=='USD'))];
export function availableCurrencies(s){
 const codes=[...BASE_CURRENCIES,...(s.settings?.currencies||[]),...(s.accounts||[]).map(a=>a.currency),...(s.transactions||[]).map(t=>t.currency),...(s.bills||[]).map(b=>b.currency),...Object.values(s.occurrenceSnapshots||{}).map(o=>o.currency),...(s.favouriteTransactions||[]).map(f=>f.template?.currency)];
 return [...new Set(codes.filter(isCurrencyCode))];
}
export function addCurrency(s,input){
 const code=String(input??'').trim().toUpperCase();if(!isCurrencyCode(code))throw Error('Choose a valid ISO currency code.');
 if(BASE_CURRENCIES.includes(code))return s;
 const list=s.settings.currencies??=[];
 if(!list.includes(code)){if(list.length>=100)throw Error('You can add at most 100 additional currencies.');list.push(code);}
 return s;
}
export function rateRatio(v,code='currency'){
 const str=String(v??'').trim();
 if(!/^\d{1,15}(?:\.\d{1,8})?$/.test(str)||Number(str)<=0||!Number.isFinite(Number(str)))throw Error('Enter a positive '+code+' per USD exchange rate (up to 8 decimal places).');
 const [a,b='']=str.split('.');return [BigInt(a+b),10n**BigInt(b.length)];
}
export function normalizeRate(value,code){
 const raw=String(value??'').trim();if(!raw)return '';
 if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,8})?$/.test(raw))throw Error('Enter a positive '+code+' per USD exchange rate (up to 8 decimal places).');
 const normalized=raw.replace(/,/g,'');rateRatio(normalized,code);return normalized;
}
export const isFxMap=fx=>fx!==null&&typeof fx==='object'&&!Array.isArray(fx);
export function fxRate(fx,code){
 if(code==='USD')return 1;
 return isFxMap(fx)?(Object.hasOwn(fx,code)?fx[code]:''):fx;
}
export function validateFxData(fx){
 if(isFxMap(fx)){
  const codes=Object.keys(fx);
  if(!codes.length||codes.length>100||codes.some(c=>!isCurrencyCode(c)||c==='USD'))throw Error('Invalid currency rate mapping.');
  for(const c of codes)rateRatio(fx[c],c);
 }else rateRatio(fx);
}
export function requireFx(fx,codes){
 const required=foreignCurrencies(codes);
 if(!required.length)return;
 if(required.length>1&&!isFxMap(fx))throw Error('Enter separate '+required.join(' and ')+' rates per USD; a single rate cannot convert between two non-USD currencies.');
 if(isFxMap(fx))validateFxData(fx);
 for(const c of required)rateRatio(fxRate(fx,c),c);
}
export function normalizeFx(fx,codes){
 const required=foreignCurrencies(codes);
 if(!required.length)return 1;
 if(required.length>1&&!isFxMap(fx))throw Error('Enter separate '+required.join(' and ')+' rates per USD.');
 const values=Object.fromEntries(required.map(c=>[c,normalizeRate(fxRate(fx,c),c)]));
 requireFx(values,required);
 return required.length===1?values[required[0]]:values;
}
// Existing scalar settings.fx remains the authoritative LBP default.
export function currencyRate(s,code,...accountIds){
 if(code==='USD')return '1';
 if(!isCurrencyCode(code))throw Error('Unsupported currency.');
 const stored=code==='LBP'?s.settings?.fx:s.settings?.currencyRates?.[code];
 if(stored)return String(stored);
 for(const id of accountIds){const a=(s.accounts||[]).find(x=>x.id===id&&x.currency===code);if(a?.fx)return String(a.fx);}
 return '';
}
export function setCurrencyRate(s,code,input){
 if(!isCurrencyCode(code)||code==='USD')throw Error('USD is the base currency; choose a non-USD currency.');
 const normalized=normalizeRate(input,code);
 if(code==='LBP'){
  if(normalized)s.settings.fx=normalized;else delete s.settings.fx;
 }else{
  if(normalized){addCurrency(s,code);s.settings.currencyRates??={};s.settings.currencyRates[code]=normalized;}
  else if(s.settings.currencyRates)delete s.settings.currencyRates[code];
 }
 return s;
}
export function validateCurrencySettings(s){
 const settings=s.settings;
 if(settings.fx!==undefined&&settings.fx!=='')rateRatio(settings.fx,'LBP');
 if(settings.currencies!==undefined){
  const list=settings.currencies;if(!Array.isArray(list)||list.length>100||new Set(list).size!==list.length||list.some(c=>!isCurrencyCode(c)||BASE_CURRENCIES.includes(c)))throw Error('Invalid currency manager list.');
 }
 if(settings.currencyRates!==undefined){
  const rates=settings.currencyRates;if(!isFxMap(rates)||Object.keys(rates).length>100)throw Error('Invalid currency rates.');
  for(const c of Object.keys(rates)){if(!isCurrencyCode(c)||c==='USD'||c==='LBP'||!availableCurrencies(s).includes(c))throw Error('Invalid currency rate entry.');rateRatio(rates[c],c);}
 }
}
// New postings prefill only relevant rates; a saved scalar is interpreted
// only when its original currency set contains precisely one non-USD unit.
export function defaultFxFor(s,codes,accountIds=[],previous=null,previousCodes=[]){
 const required=foreignCurrencies(codes),oldCodes=foreignCurrencies(previousCodes);
 const values=Object.fromEntries(required.map(c=>{
  const preset=currencyRate(s,c,...accountIds),prior=isFxMap(previous)?fxRate(previous,c):oldCodes.length===1&&oldCodes[0]===c?previous:'';
  return [c,preset||prior||''];
 }));
 return required.length===0?1:required.length===1?values[required[0]]:values;
}
