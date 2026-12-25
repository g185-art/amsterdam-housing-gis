import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root = new URL('../',import.meta.url);
const build = spawnSync(process.execPath,['scripts/build-website.mjs'],{
 cwd:fileURLToPath(root), env:{...process.env, WEBSITE_V0_ENDPOINT:'', WEBSITE_SUBSCRIPTIONS_URL:'', AHI_LOCAL_STATUS:process.argv.includes('--local-status')?'1':'0', AHI_DEVICE_SITE:'1', AHI_PORTFOLIO:process.argv.includes('--portfolio')?'1':'0'}, stdio:'inherit'
});
if (build.status !== 0) process.exit(build.status || 1);
await fs.copyFile(new URL('edge/_headers',root),new URL('work/website-dist/_headers',root));
