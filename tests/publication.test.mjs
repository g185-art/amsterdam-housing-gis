import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';

test('tracked files exclude provider captures and unreviewed business report binaries',()=>{
 const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0');
 assert.ok(files.includes('README.md'));
 for(const path of files){
  if(/^data\/raw\/live-audit-/.test(path))assert.match(path,/^data\/raw\/live-audit-2026-09-24\/coverage-evidence\.json$/);
  assert.doesNotMatch(path,/^data\/raw\/.*\.(?:html?|har|m?js|txt)$|^outputs\/Business-Report\/.*\.docx$/i);
 }
});
test('proposed text matches the reviewed SPDX PolyForm Noncommercial 1.0.0 text',()=>{
 const content=fs.readFileSync('docs/licensing/PolyForm-Noncommercial-1.0.0.proposed.txt','utf8').replaceAll('\r\n','\n');
 assert.equal(createHash('sha256').update(content).digest('hex'),'ffcca38841adb694b6f380647e15f17c446a4d1656fed51a1e2041d064c94cc8');
});
