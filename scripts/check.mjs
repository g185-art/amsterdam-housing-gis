import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const root='outputs/Amsterdam-Housing-Watch';
const walk=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);
for(const file of walk(root).filter(f=>f.endsWith('.js'))) {
  const result=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});
  assert.equal(result.status,0,file+'\n'+result.stderr);
  for(const match of fs.readFileSync(file,'utf8').matchAll(/(?:from\s*|import\s*)['"](\.[^'"]+)['"]/g)) assert.ok(fs.existsSync(path.resolve(path.dirname(file),match[1])),`${file}: missing ${match[1]}`);
}
const manifest=JSON.parse(fs.readFileSync(root+'/manifest.json','utf8'));
for(const file of [manifest.background.service_worker,manifest.options_page,...Object.values(manifest.icons),...manifest.content_scripts.flatMap(c=>c.js)]) assert.ok(fs.existsSync(root+'/'+file),file);
for(const file of walk(root).filter(f=>f.endsWith('.html'))) for(const m of fs.readFileSync(file,'utf8').matchAll(/(?:src|href)="([^"#]+)"/g)) if(!m[1].includes(':')) assert.ok(fs.existsSync(path.resolve(path.dirname(file),m[1])),`${file}: missing ${m[1]}`);
console.log('PASS extension syntax, imports, manifest and local HTML assets');
