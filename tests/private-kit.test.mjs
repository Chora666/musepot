import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { Uint8ArrayReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js';
import { writePrivateKit } from '../tools/private-kit.mjs';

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
