import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const version = JSON.parse(read('version.json')).revision;

test('首页、画廊与历史页同级切换语言，当前版号一致，双语素材对应', () => {
  for (const page of ['README', 'docs/gallery/README', 'docs/gallery/archive']) {
    const archive = page.endsWith('archive');
    const assets = ['en', 'zh'].map(lang => {
      const file = page + (lang === 'zh' ? '.zh-CN.md' : '.md');
      const body = read(file);
      const other = page.split('/').pop() + (lang === 'zh' ? '.md' : '.zh-CN.md');
      const links = [...body.matchAll(/\]\(([^ )]+)\)|(?:src|srcset|href)="([^"]+)"/g)]
        .map(m => m[1] || m[2]).filter(url => !url.includes('://'));
      assert.ok(links.includes(other), file);
      for (const link of links)
        assert.ok(existsSync(new URL(link, new URL(file, root))), file + ' → ' + link);
      if (archive) return;
      assert.ok(body.includes('>v' + version + '</a>'), file);
      const media = links.filter(link => /\.(webp|gif|png|mp4|jpg)$/.test(link));
      assert.ok(media.some(link => link.endsWith('/spring/' + lang + '-canvas.png')), file);
      return media.map(path => path.replace('/' + lang + '-', '/').replace('cover-' + lang + '-', 'cover-'));
    });
    if (!archive) assert.deepEqual(assets[0], assets[1], page);
  }
});
