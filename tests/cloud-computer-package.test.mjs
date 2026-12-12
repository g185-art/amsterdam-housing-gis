import test from 'node:test';import assert from 'node:assert/strict';import {summarize} from '../deploy/cloud-computer/snapshot-status.mjs';import {websiteFixture} from './helpers/website-fixture.mjs';
const now=Date.parse('2026-10-15T12:00:00.000Z');
test('status retains export/source timestamps and expires without claiming process health',()=>{
 const snapshot=websiteFixture(now),before=structuredClone(snapshot),envelope={exportedAt:new Date(now+1000).toISOString(),snapshot};
 const fresh=summarize(envelope,now+1000),old=summarize(envelope,now+181000);
 assert.equal(fresh.last_export_at,envelope.exportedAt);assert.equal(fresh.targets.find(m=>m.monitor_id==='domain').stale,false);
 assert.equal(old.targets.find(m=>m.monitor_id==='domain').stale,true);assert.equal(old.targets.find(m=>m.monitor_id==='domain').last_success,fresh.targets.find(m=>m.monitor_id==='domain').last_success);
 assert.deepEqual(snapshot,before);assert.throws(()=>summarize({exportedAt:'invalid',snapshot}));
});

test('browser launcher refuses missing display and passes profile and extension arguments',async()=>{
 const fs=await import('node:fs/promises'),os=await import('node:os'),path=await import('node:path'),{spawnSync}=await import('node:child_process');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'housing-launch-'));try{
  const root=path.join(dir,'repo'),ext=path.join(root,'outputs/Amsterdam-Housing-Watch'),profile=path.join(dir,'profile');await fs.mkdir(ext,{recursive:true});await fs.writeFile(path.join(ext,'manifest.json'),'{}');
  const log=path.join(dir,'args'),browser=path.join(dir,'browser'),flock=path.join(dir,'flock');
  await fs.writeFile(browser,'#!/bin/sh\nprintf "%s\\n" "$@" > "$TEST_ARGS"\n',{mode:0o755});
  // macOS does not provide Linux flock; this checks argument wiring only.
  await fs.writeFile(flock,'#!/bin/sh\nshift 2\nexec "$@"\n',{mode:0o755});
  const env={...process.env,HOUSING_ROOT:root,HOUSING_PROFILE:profile,CHROMIUM_BIN:browser,XDG_RUNTIME_DIR:dir,TEST_ARGS:log,PATH:dir+':'+process.env.PATH,DISPLAY:'',WAYLAND_DISPLAY:''};
  const script='deploy/cloud-computer/housing-browser.sh';const absent=spawnSync('sh',[script],{env,encoding:'utf8'});assert.notEqual(absent.status,0);assert.match(absent.stderr,/No graphical session/);
  const ready=spawnSync('sh',[script],{env:{...env,DISPLAY:':fixture'},encoding:'utf8'});assert.equal(ready.status,0,ready.stderr);
  const args=await fs.readFile(log,'utf8');assert.match(args,/--user-data-dir=/);assert.ok(args.includes('--load-extension='+ext));assert.ok(args.includes('--disable-extensions-except='+ext));
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('service and HTTPS examples keep GUI, receiver ordering and read-only route boundaries explicit',async()=>{
 const fs=await import('node:fs/promises');const base=new URL('../deploy/cloud-computer/',import.meta.url);
 const browser=await fs.readFile(new URL('housing-chrome.service',base),'utf8'),receiver=await fs.readFile(new URL('housing-snapshot.service',base),'utf8'),proxy=await fs.readFile(new URL('nginx-readonly.conf.example',base),'utf8');
 assert.match(browser,/Requires=housing-snapshot\.service/);assert.match(browser,/PartOf=graphical-session\.target/);assert.match(browser,/WantedBy=graphical-session\.target/);
 assert.match(browser,/\$\$HOUSING_ROOT/);assert.match(receiver,/\$\$NODE_BIN/);assert.match(proxy,/location = \/api\/v0/);assert.match(proxy,/limit_except GET \{ deny all; \}/);assert.doesNotMatch(proxy,/proxy_pass\s+http:\/\/127\.0\.0\.1:8766/);
});
