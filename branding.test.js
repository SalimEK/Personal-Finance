import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
test('Stamilevo release has consistent branded metadata and working relative PWA identity',()=>{
 const manifest=JSON.parse(read('./manifest.webmanifest'));
 const version=JSON.parse(read('./version.json'));
 const pkg=JSON.parse(read('./package.json'));
 assert.equal(manifest.name,'Stamilevo: Finance');
 assert.equal(manifest.short_name,'Stamilevo: Finance');
 assert.match(read('./index.html'),/apple-mobile-web-app-title" content="Stamilevo: Finance"/);
 assert.equal(manifest.id,'./');
 assert.equal(manifest.scope,'./');
 assert.equal(manifest.start_url,'./');
 assert.equal(pkg.name,'stamilevo-finance');
 assert.equal(pkg.version,version.version);
 assert.match(read('./index.html'),/<title>Stamilevo: Finance<\/title>/);
 assert.match(read('./index.html'),/Your money, in balance\./);
 assert.ok(read('./app.js').includes("const VERSION='"+version.version+"'"));
 assert.ok(read('./sw.js').includes("personal-finance-shell-v"+version.version));
 assert.match(read('./README.md'),/https:\/\/salimek\.github\.io\/Stamilevo-Finance\//);
 assert.match(read('./LICENSE'),/^STAMILEVO: FINANCE/);
});
test('legacy record and backup identifiers remain unchanged and new exports carry the new brand',()=>{
 const settings=read('./settings.js');
 assert.match(settings,/ROOT='personal-finance\.v1\.'/);
 assert.match(settings,/BACKUP='personal-finance-backup'/);
 assert.match(settings,/saveDownload\('stamilevo-finance-/);
 assert.match(read('./legal.js'),/licenseAccepted:value/);
 assert.match(read('./views.js'),/@personal-finance\.local/);
});
test('approved common masthead uses the exact approved vector, approved icon and stable compact dimensions',async()=>{
 const {createHash}=await import('node:crypto');
 const digest=name=>createHash('sha256').update(readFileSync(new URL(name,import.meta.url))).digest('hex');
 assert.equal(digest('./assets/stamilevo-finance-wordmark.svg'),'bb8a45c67101cc7841918d07d8ed995cec8dddc3daf2c9637dc9a951b6c3c486');
 assert.equal(digest('./assets/stamilevo-finance-wordmark-v91.svg'),digest('./assets/stamilevo-finance-wordmark.svg'));
 assert.match(read('./app.js'),/src="\.\/assets\/stamilevo-finance-wordmark-v91\.svg"/);
 assert.ok(read('./sw.js').includes('./assets/stamilevo-finance-wordmark-v91.svg'));
 assert.equal(digest('./icon-180.png'),'074288d2afa6710f8b24a4e979f8f464855cd6e227a24eccd097a88ea3f1399c');
 assert.match(read('./assets/stamilevo-finance-wordmark.svg'),/aria-label="Stamilevo: Finance"/);
 const src=read('./app.js'),css=read('./styles.css');
 assert.match(src,/aria-label="Stamilevo: Finance"><img class="brand-wordmark"/);
 assert.match(src,/class="brand-icon" src="\.\/icon-180.png" width="52" height="52"/);
 assert.match(css,/\.brand-lockup\{[^}]*gap:8px/);
 assert.match(css,/\.brand-icon\{[^}]*width:52px;height:52px[^}]*border-radius:12px/);
 assert.match(css,/\.brand-wordmark\{[^}]*width:135px/);
 assert.match(css,/\.home-header \.subtitle\{font-size:11px[^}]*color:#322f2a/);
 assert.match(css,/body\[data-page="home"\] \.home-header\{min-height:55px/);
 // 52px icon + 8px gap + 135px wordmark + 8px gear gap + 44px gear + 28px phone padding = 275px.
 assert.ok(52+8+135+8+36+44+28<=320);
 assert.match(css,/\.privacy-eye\{[^}]*width:36px;height:30px/);
 assert.match(read('./champagne.css'),/\.home-header \.home-controls\{gap:8px\}/);
 assert.match(read('./champagne.css'),/\.home-header \.gear-button\{width:44px;height:44px;margin-right:-7px\}/);
 assert.ok(read('./sw.js').includes('./assets/stamilevo-finance-wordmark.svg'));
 assert.match(read('./.github/workflows/pages.yml'),/cp assets\/stamilevo-finance-wordmark\.svg/);
});
test('actual entry point renders the new header plus complete demo dashboard without changing records',async()=>{
 const {createStore}=await import('./settings.js');
 const m=new Map(),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 const store=createStore({storage});store.getState();store.enterDemo();store.getState();const before=JSON.stringify([...m]);
 const clickHandlers={};const node=()=>({dataset:{},style:{},innerHTML:'',className:'',classList:{add(){}},hidden:false,querySelectorAll(sel){return sel==='[data-privacy-eye]'?[{addEventListener(_,fn){clickHandlers.eye=fn}}]:[]}});
 const root=node(),nav=node(),toast=node();
 globalThis.localStorage=storage;globalThis.document={querySelector:s=>({'#app':root,'#nav':nav,'#toast':toast})[s],body:node()};
 globalThis.window={addEventListener(){},scrollY:0,scrollTo(){}};
 globalThis.history={replaceState(){},pushState(){}};
 globalThis.location={protocol:'file:',pathname:'/',search:''};
 try{
  await import('./app.js');
  assert.equal(document.body.dataset.page,'home');
  assert.match(root.innerHTML,/aria-label="Stamilevo: Finance"/);assert.match(root.innerHTML,/Your money, in balance\./);
  assert.equal((root.innerHTML.match(/class="account-coin rim"/g)||[]).length,8);
  assert.equal((root.innerHTML.match(/class="category-item"/g)||[]).length,6);
  assert.equal((root.innerHTML.match(/class="bill-ticket"/g)||[]).length,4);
  assert.match(root.innerHTML,/Activity calendar/);assert.match(nav.innerHTML,/Home/);
  assert.equal(JSON.stringify([...m]),before);
  assert.match(root.innerHTML,/aria-label="Hide financial amounts"/);
  clickHandlers.eye();assert.match(root.innerHTML,/aria-label="Reveal financial amounts"/);
  assert.doesNotMatch(root.innerHTML,/\$934|\$3,200|\$1,122|\$3,940.16|\$900|82 percent remaining/);
  assert.match(root.innerHTML,/Budget progress hidden/);
  assert.match(root.innerHTML,/aria-label="2026-12-28, spending ••••"/);
  assert.equal(JSON.stringify([...m]),before);
  clickHandlers.eye();assert.match(root.innerHTML,/\$934/);
  assert.equal(JSON.stringify([...m]),before);
 }finally{for(const k of ['localStorage','document','window','history','location'])delete globalThis[k]}
});

test('approved Polished Gold lettering and continuous safe-area champagne protect header legibility',()=>{
 const svg=read('./assets/stamilevo-finance-wordmark.svg'),css=read('./styles.css'),html=read('./index.html');
 assert.match(svg,/fill="url\(#brandMetal\)" mask="url\(#letters\)"/);
 for(const color of ['#8a6418','#d6b45a','#debb61','#855f1c']){
  assert.ok(svg.includes(color));
 }
 const icon=read('./icon.svg');
 const iconGradient=icon.match(/<linearGradient id="bg"[^>]*>.*?<\/linearGradient>/)[0];
 const lettering=svg.match(/<linearGradient id="brandMetal"[^>]*>.*?<\/linearGradient>/)[0];
 assert.equal(lettering,iconGradient.replace('id="bg"','id="brandMetal"'));
 assert.match(html,/rel="apple-touch-icon" href="icon-180.png\?v=82"/);
 const manifest=JSON.parse(read('./manifest.webmanifest'));
 assert.ok(manifest.icons.every(x=>x.src.endsWith('?v=82')));
 for(const color of ['#fff5d7','#f6db9b','#dcb06b','#b08240','#ebca8c']){
  assert.ok(read('./champagne.css').includes('stop-color:'+color));
 }
 assert.match(read('./champagne.css'),/\.home-header \.gear-button\{background:transparent!important;box-shadow:none!important\}/);
 for(const n of [180,192,512]){
  const png=readFileSync(new URL('./icon-'+n+'.png',import.meta.url));
  assert.equal(png.readUInt32BE(16),n);assert.equal(png.readUInt32BE(20),n);
 }
 assert.match(css,/html\{[^}]*background:#e9dfd0/);
 assert.match(css,/linear-gradient\(#e9dfd0 0px,#e9dfd0 145px,#f3ece1 100%\)/);
 assert.match(css,/--app-page-top:calc\(max\(5px,var\(--app-safe-top\)\) \+ 26px\)/);
 assert.match(html,/viewport-fit=cover/);assert.match(html,/apple-mobile-web-app-status-bar-style" content="black-translucent"/);
 assert.match(css,/--app-safe-top:var\(--finance-form-top,env\(safe-area-inset-top,0px\)\)/);
 assert.match(css,/body\{margin:0;min-height:100dvh;background:transparent\}/);
});

test('private launch is re-applied on reload; session reveal never changes stored launch settings',async()=>{
 const {createStore}=await import('./settings.js');
 const m=new Map(),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 const store=createStore({storage});store.enterDemo();store.setPreferences({privacy:'private'});const before=JSON.stringify([...m]);let eye,back;
 const root={innerHTML:'',className:'',querySelectorAll(sel){return sel==='[data-privacy-eye]'?[{addEventListener(_,fn){eye=fn}}]:[]},classList:{add(){}}};
 const nav={innerHTML:'',style:{},querySelectorAll(){return []}},toast={};
 globalThis.localStorage=storage;globalThis.document={querySelector:s=>({'#app':root,'#nav':nav,'#toast':toast})[s],body:{dataset:{}}};
 globalThis.window={addEventListener(name,fn){if(name==='popstate')back=fn},scrollY:0,scrollTo(){}};
 globalThis.history={replaceState(){},pushState(){}};globalThis.location={protocol:'file:',pathname:'/',search:''};
 try{
  await import('./app.js?private-launch-first');
  assert.match(root.innerHTML,/Reveal financial amounts/);assert.doesNotMatch(root.innerHTML,/\$934/);
  eye();assert.match(root.innerHTML,/\$934/);assert.equal(JSON.stringify([...m]),before);
  back({state:{name:'dashboard'}});assert.match(root.innerHTML,/\$934/);
  back({state:{name:'home'}});eye();
  back({state:{name:'dashboard'}});assert.doesNotMatch(root.innerHTML,/\$934/);assert.match(root.innerHTML,/Chart hidden/);
  back({state:{name:'home'}});eye();assert.match(root.innerHTML,/\$934/);
  await import('./app.js?private-launch-reload');
  assert.match(root.innerHTML,/Reveal financial amounts/);assert.doesNotMatch(root.innerHTML,/\$934/);
  assert.equal(store.getPreferences().privacy,'private');
  assert.equal(JSON.stringify([...m]),before);
 }finally{for(const k of ['localStorage','document','window','history','location'])delete globalThis[k]}
});

test('Living prototype cog and eye use shared exact geometry and equal visual center',async()=>{
 const {createHash}=await import('node:crypto'),src=read('./app.js'),css=read('./styles.css');
 const gear=src.match(/function gear\(\)\{return '(<svg.*?<\/svg>)'\}/)?.[1];
 assert.equal(createHash('sha256').update(gear).digest('hex'),"ed5c50a175ddba100d4766e21ae1e116ada54730ae4b0ca95c7598e20b0697e2");
 assert.match(src,/M2 12s3\.6-6\.4 10-6\.4 10 6\.4 10 6\.4-3\.6 6\.4-10 6\.4S2 12 2 12Z/);
 assert.match(css,/\.home-controls\{display:flex;align-items:center;flex-shrink:0;gap:5px/);
 assert.match(css,/\.home-header \.gear-button\{[^}]*width:30px;height:30px;display:grid;place-items:center/);
 assert.match(css,/\.home-header \.privacy-eye\{[^}]*width:36px;height:30px/);
 assert.match(css,/\.gear-button \.demo-text\{position:absolute/);
 assert.match(css,/\.gear-button svg\{width:28px;height:28px;transform:scale\(1\.16\)/);
 assert.ok(52+8+135+8+33+3+30+28<=320);
});
