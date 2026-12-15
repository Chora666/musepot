import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { FILES_DIR, insert, newId } from './db.ts';

import { EXT } from '../shared/labels.ts';

export function saveFile(buf: Buffer, name: string, mime: string) {
  const id = newId();
  const file = id + (EXT[mime] ?? path.extname(name) ?? '');
  writeFileSync(path.join(FILES_DIR, file), buf);
  return insert('files', { id, name: name || file, mime: mime || 'application/octet-stream', size: buf.length, path: file });
}
