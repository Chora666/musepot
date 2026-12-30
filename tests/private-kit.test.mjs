import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { Uint8ArrayReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js';
import { writePrivateKit } from '../tools/private-kit.mjs';

test('首页只需复制仓库地址和安装请求，入口指向正式 Release 与私人安装', () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const repo = 'https://github.com/Chora666/musepot';
  for (const path of ['README.md', 'README.zh-CN.md', 'INSTALL.md', 'docs/private-install.md']) {
    const message = read(path).match(/```text\n([\s\S]*?)\n```/)?.[1];
    const request = path === 'README.md' ? 'Help me install this project' : '帮我安装这个项目';
    assert.equal(message, repo + '\n' + request, path);
  }
  for (const path of ['README.md', 'README.zh-CN.md', 'MUSE.md']) {
    assert.ok(read(path).includes('](INSTALL.md)'), path);
  }
  const guide = read('INSTALL.md');
  assert.ok(guide.includes(repo + '/releases/latest'));
  for (const path of ['INSTALL.md', 'docs/private-install.txt', 'MUSE.md', 'docs/space-install.md']) {
    const source = read(path);
    for (const term of ['place_in_sidebar', 'ui.sidebar', '资源库', 'configure-private', '首次打开'])
      assert.ok(source.includes(term), path + ' · ' + term);
    assert.doesNotMatch(source, /不进侧栏|place_in_sidebar\s*:\s*false/);
  }
  for (const term of ['MusePot-vX.Y.Z.zip', 'SHA-256', '最多构建一次', '安装并进入私人工作台'])
    assert.ok(guide.includes(term), term);
  for (const path of ['INSTALL.md', 'docs/private-install.txt'])
    assert.match(read(path), /构建器不得自行从仓库、标签页或 Source code 链接取源码/, path);
});

test('首装对话与内部选包分开，保留风险确认和真实入口', () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  for (const path of ['README.md', 'README.zh-CN.md', 'docs/private-install.md'])
    assert.doesNotMatch(read(path), /Source code|源码包/i, path);
  const guide = read('INSTALL.md');
  const dialog = guide.split('## 首装对话')[1].split('## Muse 执行指南')[0];
  assert.doesNotMatch(dialog, /Source code|SHA-256|\.zip|slug|字节|源码包/i);
  for (const term of ['不额外要求确认', '逐次暂停', '停止并保留现状', '平台要求披露', '不可改为平台交付'])
    assert.ok(dialog.includes(term), term);
  assert.match(guide, /向安装助手回报实际文件名、字节数和 SHA-256，任一不符即停下/);
  assert.match(guide, /侧栏位置尚未确认。请从资源库 → 空间 → MusePot/);
  assert.match(guide, /仅在观察到工作台或收到用户确认后报告已安装/);
});

test('私人安装分卷按字节重组，提示词锁定同包并保留本人操作范围', async t => {
  const out = mkdtempSync(join(tmpdir(), 'mp-kit-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const input = Buffer.alloc(24_000_001, 7);
  input[input.length - 1] = 9;
  writeFileSync(join(out, 'fixture.zip'), input);
  const [guide, prompt, ...parts] = await writePrivateKit(out, 'fixture');
  const read = path => readFileSync(join(out, path));
  assert.deepEqual(parts, ['fixture-parts/fixture-01-of-02.zip', 'fixture-parts/fixture-02-of-02.zip']);
  const blocks = [];
  for (const path of parts) {
    const reader = new ZipReader(new Uint8ArrayReader(read(path)));
    const entries = await reader.getEntries();
    assert.deepEqual(entries.map(e => e.filename), [basename(path, '.zip') + '.part']);
    blocks.push(await entries[0].getData(new Uint8ArrayWriter()));
    await reader.close();
  }
  assert.deepEqual(Buffer.concat(blocks), input);
  assert.deepEqual(read('fixture.zip'), input);
  const text = read(prompt).toString();
  const [request, checks] = text.split('安装文件核对资料（供安装助手和构建器使用）');
  assert.match(request, /^请在当前账号首次安装 MusePot/);
  assert.match(request, /技术明细留在安装记录/);
  assert.match(request, /每次等我本人明确同意且平台允许/);
  assert.doesNotMatch(request, /[a-f0-9]{64}/);
  assert.ok(checks.includes(createHash('sha256').update(input).digest('hex')));
  for (const path of parts) {
    const sha = createHash('sha256').update(read(path)).digest('hex');
    assert.ok(text.split('\n').includes(sha + '  ' + basename(path)));
  }
  for (const term of ['fixture.zip', '24000001', createHash('sha256').update(input).digest('hex'),
    'execution-risk', '最多构建一次', '不得代点', '安装并进入私人工作台', '逐步验收或试用',
    '不重试写入', '--bootstrap', 'entryReady=false']) assert.ok(text.includes(term), term);
  assert.match(read(guide).toString(), /安装并进入私人工作台/);
  assert.match(read(guide).toString(), /确认私人安装/);
});
