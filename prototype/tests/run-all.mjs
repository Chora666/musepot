// 逐个运行全部回归文件，单个失败不中断，最后汇总；任一失败则退出码非零。
// 用法：npm test（先构建）或 node tests/run-all.mjs [文件名片段...]
import { spawnSync } from 'node:child_process';

const suites = [
  ['manual-take.mjs','--test'], ['writing-entry.mjs','--test'],
  ['film-direction.mjs','--test'],
  ['workspace-agent.mjs','--test'],
  ['agent-memory.mjs','--test'],
  ['creation-templates.mjs','--test'],
  ['installation.mjs','--test'],
  ['project-export.mjs','--test'],
  ['editing.mjs','--test'],
  ['tokens.mjs', '--test'], ['links.mjs'], ['v2.mjs'], ['continuity.mjs'], ['canvas-media.mjs'], ['canvas-safety.mjs'],
  ['pipeline.mjs', '--test'], ['canvas-interactions.mjs', '--test'], ['dual-ui.mjs', '--test'],
  ['flow.mjs', '--test'], ['direct-canvas.mjs', '--test'], ['inline-output.mjs', '--test'],
  ['reverse-audit.mjs', '--test'], ['restore-pipeline.mjs'], ['long-video.mjs', '--test'], ['walkthrough.mjs', '--test'], ['pixel-grid.mjs', '--test'], ['i18n.mjs', '--test'], ['chat.mjs', '--test'], ['chat-gen.mjs', '--test'], ['lifecycle.mjs', '--test'],
];

const only = process.argv.slice(2);
const picked = only.length ? suites.filter(([f]) => only.some(o => f.includes(o))) : suites;
const results = [];
for (const [file, mode] of picked) {
  const args = ['--import', 'tsx', ...(mode ? [mode] : []), 'tests/' + file];
  const started = Date.now();
  console.log(`\n=== ${file} ===`);
  const run = spawnSync(process.execPath, args, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
  process.stdout.write(run.stdout ?? '');
  const failed = [...(run.stdout ?? '').matchAll(/^\s*not ok \d+ - (.+)$/gm)].map(m => m[1]);
  results.push({ file, code: run.status, failed, seconds: Math.round((Date.now() - started) / 1000) });
}

console.log('\n=== 汇总 ===');
for (const r of results) {
  console.log(`${r.code === 0 ? '通过' : '失败'}  ${r.file}  ${r.seconds}s`);
  for (const name of r.failed) console.log(`      ✗ ${name}`);
}
const bad = results.filter(r => r.code !== 0);
console.log(bad.length ? `\n${bad.length}/${results.length} 个文件未通过` : `\n全部 ${results.length} 个文件通过`);
process.exit(bad.length ? 1 : 0);
