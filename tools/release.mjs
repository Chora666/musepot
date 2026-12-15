// 从版本标签生成交接 ZIP 与单文件稿。用法：npm run release [输出目录，默认仓库上一级]
// 前提：工作区干净，且 HEAD 已打标签 v<MUSE-REPORT.json 的 version>。
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const fail = message => { console.error(message); process.exit(1); };

const { version } = JSON.parse(readFileSync(join(root, 'MUSE-REPORT.json'), 'utf8'));
const tag = 'v' + version;
if (git('status', '--porcelain')) fail('工作区有未提交的改动，先提交再打包。');
let tagged = '';
try { tagged = git('rev-parse', tag + '^{commit}'); } catch {}
if (!tagged) fail(`缺少标签 ${tag}。核对回归全部通过后运行：git tag ${tag}`);
if (tagged !== git('rev-parse', 'HEAD')) fail(`标签 ${tag} 不指向当前提交。`);

const out = resolve(process.argv[2] ?? join(root, '..'));
const name = 'MusePot-Muse-V' + version.split('.').slice(0,2).join('.');
const zip = join(out, name + '.zip');
const bundle = join(out, name + '.md');
git('archive', '--format=zip', '-o', zip, tag);
writeFileSync(bundle, execFileSync(process.execPath, ['tools/muse-check.mjs', '--bundle'], { cwd: root }));

const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');
console.log(`${tag} ${tagged.slice(0, 7)}`);
const checksums = ['.zip','.md'].map(ext => sha(join(out,name+ext))+'  '+name+ext).join('\n')+'\n';
writeFileSync(join(out,name+'-SHA256.txt'),checksums);
console.log(checksums);
