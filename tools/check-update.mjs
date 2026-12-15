// Offline comparison only. The caller selects the trusted installed and candidate manifests.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function compareRelease(installed, candidate) {
  function parse(m) {
    if (m?.product !== 'MusePot' || m.author !== 'chora666' ||
        typeof m.revision !== 'string' || !/^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/.test(m.revision) ||
        !Number.isSafeInteger(m.schema) || m.schema < 1 ||
        !Number.isSafeInteger(m.backupFormat) || m.backupFormat < 1)
      throw Error('无法核实版本清单');
    const parts = m.revision.split('.').map(Number);
    if (!parts.every(Number.isSafeInteger)) throw Error('版本超出范围');
    return parts;
  }
  const a = parse(installed), b = parse(candidate);
  const delta = b.map((n,i) => n-a[i]).find(Boolean) ?? 0;
  return { installed:installed.revision, candidate:candidate.revision,
    result:delta>0?'newer':delta<0?'older':'same',
    dataChange:installed.schema!==candidate.schema || installed.backupFormat!==candidate.backupFormat };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const paths=process.argv.slice(2);
  if(paths.length!==2)throw Error('node tools/check-update.mjs 已安装版本.json 候选版本.json');
  const [installed,candidate]=paths.map(file=>JSON.parse(readFileSync(file,'utf8')));
  console.log(JSON.stringify(compareRelease(installed,candidate)));
}
