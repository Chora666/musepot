// Run from the repository root with node --import tsx tools/check-templates.mjs.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
import { z } from 'zod';
import { creationTemplate, templateCatalog, readBuiltin, templatePath } from '../prototype/shared/creationTemplates.ts';

const directory = fileURLToPath(new URL('../prototype/templates/', import.meta.url));
const read = file => JSON.parse(readFileSync(file, 'utf8'));

function checkLibrary(writeSchemas) {
  for (const [file, schema] of [['index.schema.json', templateCatalog], ['template.schema.json', creationTemplate]]) {
    const path = join(directory, file);
    const json = JSON.stringify(z.toJSONSchema(schema, { reused: 'ref' }), null, 2) + '\n';
    if (writeSchemas) writeFileSync(path, json);
    else if (readFileSync(path, 'utf8') !== json) throw new Error('Outdated schema: ' + file);
  }
  const { entries } = templateCatalog.parse(read(join(directory, 'index.json')));
  const ready = entries.filter(e => e.status === 'ready');
  const expected = new Set(['index.json', 'index.schema.json', 'template.schema.json']);
  for (const entry of ready) {
    const path = join(directory, templatePath(entry));
    readBuiltin(entry, read(path));
    expected.add(relative(directory, path));
  }
  for (const name of readdirSync(directory, { recursive: true })) {
    if (name.endsWith('.json') && !expected.has(name)) throw new Error('Unlisted template: ' + name);
  }
  console.log(entries.length + ' indexed, ' + ready.length + ' ready, ' + (entries.length - ready.length) + ' planned');
}

try {
  const args = process.argv.slice(2);
  if (!args.length || (args.length === 1 && args[0] === '--write-schemas')) {
    checkLibrary(args.length === 1);
  } else {
    for (const file of args) {
      const t = creationTemplate.parse(read(file));
      console.log(file, t.id, 'revision', t.revision, 'valid format');
    }
  }
} catch (error) {
  if (error instanceof z.ZodError) console.error(z.prettifyError(error));
  else console.error(error.message);
  process.exitCode = 1;
}
