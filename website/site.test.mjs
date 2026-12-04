import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const releases=JSON.parse(readFileSync(new URL('./releases.json',import.meta.url)));
test('release history is complete, ordered and has real download links',()=>{
  assert(releases.length>0);
  assert.equal(new Set(releases.map(r=>r.version)).size,releases.length);
  for(const [i,release] of releases.entries()){
    if(i)assert(Date.parse(releases[i-1].date)>=Date.parse(release.date));
    assert(release.assets.length>0);
    for(const url of [release.url,release.zip,release.tar,...release.assets.map(a=>a.url)]){
      assert(['github.com','api.github.com'].includes(new URL(url).hostname));
      assert.equal(new URL(url).protocol,'https:');
    }
  }
  assert(releases[0].assets.some(a=>a.name.endsWith('-setup.exe')));
});
test('deployment packages only public website files',()=>{
  execFileSync(process.execPath,[fileURLToPath(new URL('./build.mjs',import.meta.url))]);
  const output=new URL('../artifacts/pages/',import.meta.url);
  assert(existsSync(new URL('.nojekyll',output)));
  for(const file of ['index.html','versions.html','site.js','style.css','releases.json'])assert(existsSync(new URL(file,output)));
  for(const file of ['.env','build.mjs','site.test.mjs','README.md','REVIEW.md'])assert(!existsSync(new URL(file,output)),file);
});
test('every screenshot choice has a PNG and every local page asset exists',()=>{
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  const choices=[...html.matchAll(/data-slide="([^"]+)"/g)];
  assert.equal(choices.length,4);
  for(const [,name] of choices){
    const bytes=readFileSync(new URL(`./assets/${name}.png`,import.meta.url));
    assert.equal(bytes.subarray(1,4).toString(),'PNG');
    assert.equal(bytes.readUInt32BE(16),1600,`${name} width`);
    assert.equal(bytes.readUInt32BE(20),900,`${name} height`);
  }
  for(const page of ['index.html','versions.html']){
    for(const [,path] of readFileSync(new URL(page,import.meta.url),'utf8').matchAll(/(?:src|href)="([^"#]+)"/g)){
      if(!path.startsWith('https:'))assert(existsSync(new URL(path,import.meta.url)),path);
    }
  }
});
test('all published versions have an installer and homepage copy stays concise',()=>{
  for(const release of releases)assert.equal(release.assets.filter(a=>a.name.endsWith('-setup.exe')).length,1);
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  assert.equal((html.split('<body>')[1].match(/multi-provider router/g)||[]).length,1);
  assert(!html.includes('<figcaption>'));
  assert(!html.includes('<dd>'));
  assert(!html.includes('gallery-link'));
  assert(!html.includes('gallery-controls'));
  assert(!html.includes('class="rotation"'));
  assert(html.indexOf('data-gallery="hero"')<html.indexOf('class="intro"'));
  assert.equal((html.match(/data-slide="rezero"/g)||[]).length,1);
  assert.equal((html.match(/data-gallery=/g)||[]).length,1);
  assert(html.includes('assets/mascot.png'));
  assert(!readFileSync(new URL('./versions.html',import.meta.url),'utf8').includes('<p>'));
});
