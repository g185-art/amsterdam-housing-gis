import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root = new URL('../',import.meta.url);
const build = spawnSync(process.execPath,['scripts/build-website.mjs'],{
 cwd:fileURLToPath(root), env:{...process.env, WEBSITE_V0_ENDPOINT:'/api/v0'}, stdio:'inherit'
});
if (build.status !== 0) process.exit(build.status || 1);
await fs.copyFile(new URL('edge/_headers',root),new URL('work/website-dist/_headers',root));
