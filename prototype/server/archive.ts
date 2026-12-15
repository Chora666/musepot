import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, mkdtempSync, openAsBlob, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { BlobReader, TextReader, TextWriter, ZipReader, ZipWriter } from '@zip.js/zip.js';
import type { FileRow } from '../shared/model.ts';
import { FILES_DIR, get, newId } from './db.ts';
import { exportAll, importAll } from './io.ts';

export async function fileDigest(file:string){
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(file))hash.update(chunk);
  return hash.digest('hex');
}

// 用序号作为包内路径，导入时只写入本机生成的文件名。
export async function exportZip(res: ServerResponse) {
  const snapshot = exportAll(false);
  const files = snapshot.tables.files as FileRow[];
  const sources = files.map(f => join(FILES_DIR, f.path));
  for (const [i, source] of sources.entries()) {
    if (statSync(source).size !== files[i].size) throw new Error('附件大小不符：' + files[i].name);
    const sha256=await fileDigest(source);
    if(files[i].sha256&&files[i].sha256!==sha256)throw Error('附件校验失败：'+files[i].name);
    files[i].sha256=sha256;
  }
  const manifest = JSON.stringify(snapshot);
  if (Buffer.byteLength(manifest) > 200 * 1024 * 1024) {
    throw Object.assign(new Error('备份清单过大，请停服后复制整个数据目录'), { status: 413 });
  }
  res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="musepot.zip"' });
  const zip = new ZipWriter(Writable.toWeb(res) as WritableStream, { level: 0, useWebWorkers: false });
  try {
    await zip.add('musepot.json', new TextReader(manifest));
    for (const [i, source] of sources.entries()) {
      await zip.add('files/' + i, new BlobReader(await openAsBlob(source)));
    }
    await zip.close();
  } catch (e) { res.destroy(); throw e; }
}

export async function importZip(req: IncomingMessage) {
  const tmp = mkdtempSync(join(FILES_DIR, '.import-'));
  const archive = join(tmp, 'backup.zip');
  const staged: FileRow[] = [];
  const moved: string[] = [];
  try {
    await pipeline(req, createWriteStream(archive));
    const zip = new ZipReader(new BlobReader(await openAsBlob(archive)), { checkSignature: true, useWebWorkers: false });
    let dump;
    try {
      const entries = new Map((await zip.getEntries()).map(e => [e.filename, e]));
      // 早期备份的清单名是 onset.json。
      const manifest = entries.get('musepot.json') ?? entries.get('onset.json');
      if (!manifest || manifest.directory || manifest.uncompressedSize > 200 * 1024 * 1024) throw new Error('备份清单无效');
      dump = JSON.parse(await manifest.getData(new TextWriter()));
      if (!['musepot', 'onset'].includes(dump.format) || dump.version !== 1 || !Array.isArray(dump.tables?.files)) throw new Error('无法识别备份格式');
      for (const [i, f] of (dump.tables.files as FileRow[]).entries()) {
        const entry = entries.get('files/' + i);
        if (!entry || entry.directory || entry.uncompressedSize !== f.size || entry.compressionMethod !== 0) throw new Error('附件缺失或格式无效：' + f.name);
        const existing=get('files',f.id);
        if(existing){
          if(f.sha256&&await fileDigest(join(FILES_DIR,existing.path))!==f.sha256)throw Error('同编号附件内容不同：'+f.name);
          continue;
        }
        const path = newId();
        await entry.getData(Writable.toWeb(createWriteStream(join(tmp, path))) as WritableStream);
        const sha256=await fileDigest(join(tmp,path));
        if(f.sha256&&f.sha256!==sha256)throw Error('附件校验失败：'+f.name);
        staged.push({ ...f, path, sha256 });
      }
    } finally { await zip.close(); }
    for (const f of staged) {
      const dst = join(FILES_DIR, f.path);
      renameSync(join(tmp, f.path), dst);
      moved.push(dst);
    }
    return importAll({ ...dump, files: [] }, staged);
  } catch (e) {
    for (const dst of moved) rmSync(dst, { force: true });
    throw Object.assign(new Error('恢复失败：' + (e as Error).message), { status: 400 });
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
