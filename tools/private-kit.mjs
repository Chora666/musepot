import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';

// Wrap byte ranges of the finished ZIP. The original archive and its Git comment stay intact.
export async function writePrivateKit(out, name) {
  const zip = readFileSync(join(out, name + '.zip'));
  const digest = createHash('sha256').update(zip).digest('hex');
  const size = 24_000_000;
  const count = Math.ceil(zip.length / size);
  const number = n => String(n).padStart(2, '0');
  const folder = name + '-parts';
  const parts = [];
  const hashes = [];
  mkdirSync(join(out, folder), { recursive: true });
  for (let i = 0; i < count; i++) {
    const stem = name + '-' + number(i + 1) + '-of-' + number(count);
    const writer = new ZipWriter(new Uint8ArrayWriter(), { level: 0 });
    await writer.add(stem + '.part', new Uint8ArrayReader(zip.subarray(i * size, (i + 1) * size)));
    const path = join(folder, stem + '.zip');
    const bytes = await writer.close();
    writeFileSync(join(out, path), bytes);
    hashes.push(createHash('sha256').update(bytes).digest('hex') + '  ' + stem + '.zip');
    parts.push(path);
  }
  const guide = name + '-私人安装简版.md';
  const prompt = name + '-安装提示词.txt';
  const instructions = readFileSync(new URL('../docs/private-install.txt', import.meta.url), 'utf8');
  const source = `取件前先阅读上文的风险确认要求。仅接受 ${name}.zip，或同版 ${count} 个编号 ZIP（二选一）。分卷方式先按下表核对各卷 SHA-256。平台若给外层文件名追加后缀，以摘要和表中原名核对。每卷只能有一个与原名对应的 .part 普通文件。检查从 01 到 ${number(count)} 无缺卷、重号或额外内容，按编号升序二进制拼接 .part。处理内层文件前核对整包 ${zip.length} 字节，SHA-256 ${digest}。不一致立即停止。\n${hashes.join('\n')}`;
  writeFileSync(join(out, guide), readFileSync(new URL('../docs/private-install.md', import.meta.url)));
  writeFileSync(join(out, prompt), instructions + '\n安装文件核对资料（供安装助手和构建器使用）\n' + source + '\n');
  return [guide, prompt, ...parts];
}
