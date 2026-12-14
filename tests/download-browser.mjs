// Run against scripts/preview.mjs. No installed extension, no provider access.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const browser=await chromium.launch({headless:false});
try{
 const ctx=await browser.newContext();
 const url='http://127.0.0.1:4187/';
 await ctx.route(/^https?:/,r=>r.request().url().startsWith(url)?r.continue():r.abort());
 const p=await ctx.newPage();
 let loads=0;
 p.on('request',req=>{if(req.resourceType()==='document')loads++;});
 await p.goto(url);
 await p.selectOption('#language','zh-CN');
 const download=p.waitForEvent('download');
 await p.click('#get-extension');
 const file=await download;
 assert.ok((await readFile(await file.path())).equals(await readFile('work/website-dist/website/ahi-extension.zip')));
 await p.getByText('下一步 · 加载解压后的文件夹').waitFor();
 assert.equal(await p.locator('.paired').count(),0);
 await new Promise(r=>setTimeout(r,5500));
 const reloaded=p.waitForEvent('load',{timeout:8000});
 await p.evaluate(()=>window.dispatchEvent(new Event("focus")));
 await reloaded;
 await p.locator('#reconnect-tab').waitFor();
 await p.evaluate(()=>window.dispatchEvent(new Event("focus")));
 assert.equal(loads,2);
 assert.equal(await p.locator('.paired').count(),0);
 console.log('PASS ZIP download, install guidance, one return reload, no false pairing');
}finally{await browser.close();}
