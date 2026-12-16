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

const report=JSON.parse(readFileSync(join(root,'MUSE-REPORT.json'),'utf8'));
const blank=JSON.parse(execFileSync(process.execPath,['tools/muse-check.mjs','--template'],{cwd:root}));
if(JSON.stringify(report)!==JSON.stringify(blank))fail('前端或空白报告与标签不一致');

const out = resolve(process.argv[2] ?? join(root, '..'));
const name = 'MusePot-' + tag;
const zip = join(out, name + '.zip');
const bundle = join(out, name + '.md');
git('archive', '--format=zip', '-o', zip, tag);
// The side chat needs only the offline verifier and the fictional sample.
const backend = name + '-Backend.zip';
const start = `# MusePot ${tag} · 后台验证

请先读 [验证入口](verification/README.md)，执行第 1 步的离线样本自检和分片演练，按[能力核对稿](verification/host-adapter/ASK-MUSE.md)返回脱敏 Markdown。只收到这个包时不创建空间、不安装、不写入工作台、不生成。后续空间验证须另获相应授权。
`;
git('archive', '--format=zip', '-o', join(out,backend), '--add-virtual-file=README.md:'+start, tag, 'version.json', 'LICENSE',
  'docs/reference-data.json', 'docs/feature-map.md', 'ACCEPTANCE.md',
  'verification/README.md', 'verification/host-adapter/ASK-MUSE.md', 'verification/fixtures', 'verification/scenarios',
  'verification/expected', 'verification/scripts', 'verification/reports');
writeFileSync(bundle, execFileSync(process.execPath, ['tools/muse-check.mjs', '--bundle'], { cwd: root }));
const prompt = name + '-zero-history.txt';
writeFileSync(join(out,prompt), readFileSync(join(root,'docs/zero-history.txt')));

const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');
console.log(`${tag} ${tagged.slice(0, 7)}`);
const checksums = [name+'.zip',name+'.md',backend,prompt].map(file => sha(join(out,file))+'  '+file).join('\n')+'\n';
writeFileSync(join(out,name+'-SHA256.txt'),checksums);
console.log(checksums);
