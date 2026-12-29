import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
test('Stamilevo release has consistent branded metadata and working relative PWA identity',()=>{
 const manifest=JSON.parse(read('./manifest.webmanifest'));
 const version=JSON.parse(read('./version.json'));
 const pkg=JSON.parse(read('./package.json'));
 assert.equal(manifest.name,'Stamilevo: Finance');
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
 assert.match(settings,/licenseAccepted:\{version:'1\.0'/);
 assert.match(read('./views.js'),/@personal-finance\.local/);
});
