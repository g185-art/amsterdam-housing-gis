import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
import {DOMParser,parseHTML} from 'linkedom';
const {document}=parseHTML('<html><body><pre id="results"></pre></body></html>');
const context=vm.createContext({document,DOMParser,URL});
const manifest=JSON.parse(fs.readFileSync('outputs/Amsterdam-Housing-Watch/manifest.json','utf8'));
for(const file of manifest.content_scripts[0].js.filter(f=>f!=='content.js')) vm.runInContext(fs.readFileSync('outputs/Amsterdam-Housing-Watch/'+file,'utf8'),context);
vm.runInContext(fs.readFileSync('tests/legacy/parser-tests.js','utf8'),context);
const result=document.getElementById('results').textContent;console.log(result);assert.ok(!result.includes('FAIL'));
