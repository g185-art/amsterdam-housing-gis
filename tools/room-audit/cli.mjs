import {readFile, mkdir, mkdtemp, writeFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {sources, replay} from './audit.mjs';
import {browse} from './browser.mjs';

const usage = `node tools/room-audit/cli.mjs --list
node tools/room-audit/cli.mjs --snapshots pages.json [--building ID]
node tools/room-audit/cli.mjs --online --building ID|all
Report only. Use online mode only for sources you may access automatically.`;

function cell(value) {
  let text = String(value ?? '');
  if (/^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function csv(rows) {
  const records = rows.map(row => {
    const {evidence, facts, previous, issues, differences, missing, ...id} = row;
    return {...id, ...facts, prior_rent_min: previous.rent_min, prior_size_min_m2: previous.size_min_m2,
      prior_size_max_m2: previous.size_max_m2, prior_capacity: previous.capacity,
      differences: differences.map(d => d.field + ': ' + d.previous + ' → ' + d.observed).join(' | '),
      issues: issues.join(' | '), missing: missing.join(' | '),
      rent_evidence: evidence.rent, service_evidence: evidence.service, size_evidence: evidence.size,
      allowance_evidence: evidence.allowance};
  });
  const fields = Object.keys(records[0]);
  return '\uFEFF' + [fields, ...records.map(r => fields.map(k => r[k]))]
    .map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

async function main() {
  const {values: flags} = parseArgs({options: {
    list: {type:'boolean'}, building: {type:'string'}, online: {type:'boolean'}, snapshots: {type:'string'}
  }});
  if (Object.keys(flags).length === 0) return console.log(usage);
  if ([flags.list, flags.online, flags.snapshots].filter(Boolean).length !== 1 ||
      (flags.online && !flags.building)) throw Error(usage);
  const pages = sources(flags.building);
  if (flags.list) {
    for (const p of pages) console.log(p.building_id, p.rooms.length, p.url);
    return;
  }
  const rows = flags.online ? await browse(pages)
    : replay(pages, JSON.parse(await readFile(flags.snapshots, 'utf8')));
  const output = 'work/report';
  await mkdir(output, {recursive:true});
  const folder = await mkdtemp(join(output,'room-audit-'));
  const report = {schema:'room-audit/v1', generated_at: new Date().toISOString(), rows};
  await writeFile(join(folder, 'review.json'), JSON.stringify(report, null, 2) + '\n');
  await writeFile(join(folder, 'review.csv'), csv(rows));
  console.log(folder, rows.length, 'room profiles', Object.fromEntries(
    ['unreadable','review','partial','matched'].map(s => [s, rows.filter(r => r.status === s).length])));
  if (rows.some(row => row.status === 'unreadable')) process.exitCode = 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
