// Run from the repository root with Playwright Chromium. Only bundled media and brand assets.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const icons = JSON.parse(readFileSync('visual-spec/assets/pixel-icons-grid.json')).icons;
const tokens = readFileSync('visual-spec/DESIGN-TOKENS.css', 'utf8');
const src = (file, mime) => 'data:image/' + mime + ';base64,' + readFileSync(file).toString('base64');
const icon = name => '<svg viewBox="0 0 16 16" fill="currentColor">' +
  icons[name].map((row,y)=>[...row].map((c,x)=>c==='#'?`<rect x="${x}" y="${y}" width="1" height="1"/>`:'').join('')).join('') + '</svg>';

function banner(lang, skin) {
  const zh = lang==='zh';
  const brand = name => src('visual-spec/assets/musepot-'+name+'-'+skin+'.svg','svg+xml');
  const card = (file, kind, title, x, y, w) => `
    <article style="left:${x}px;top:${y}px;width:${w}px">
      <header>${icon(kind)}${title}</header>
      <img src="${src('prototype/tests/media/'+file+'.jpg','jpeg')}" />
    </article>`;
  return `<!doctype html><html lang="${lang}" data-musepot="${skin}"><style>
    ${tokens}
    body {margin:0;background:var(--bg);color:var(--fg);font:600 36px var(--font-sans)}
    main {position:absolute;inset:0 0 196px 1140px;background:radial-gradient(var(--line) 2px,transparent 2.5px) 0 0/40px 40px}
    section {position:absolute;left:120px;top:184px}
    .logo {display:flex;align-items:center;gap:46px}
    .logo img {width:780px}
    small {font:600 34px var(--font-mono);color:var(--fg2);border:2px solid var(--ps-border);padding:6px 15px}
    h1 {font:750 ${zh?82:83}px/1.35 var(--font-sans);letter-spacing:-.03em;margin:126px 0 50px}
    strong {color:var(--ps-select);font-weight:inherit}
    p {color:var(--fg2);font-size:44px;font-weight:500;line-height:1.55;margin:0}
    article {position:absolute;background:var(--ps-surface);border:3px solid var(--fg);box-shadow:8px 8px var(--ps-hard);padding:15px}
    article img {width:100%;aspect-ratio:16/9;object-fit:cover;display:block}
    article:last-of-type {border:5px solid var(--ps-select)}
    header,footer span {display:flex;align-items:center;gap:20px}
    header {height:60px;margin:0 0 12px 4px;font-size:32px}
    header svg {width:32px}
    .links {position:absolute;inset:0;fill:var(--ps-select);stroke:var(--ps-select);stroke-width:6}
    footer {position:absolute;bottom:0;left:120px;right:120px;border-top:3px solid var(--line);height:194px;display:flex;gap:64px;align-items:center}
    footer svg {width:48px;color:var(--accent)}
    footer span:last-child {margin-left:auto;font:500 30px var(--font-mono);color:var(--fg2)}
    footer img {width:93px;margin-left:28px}
    </style>
    <main></main>
    <section>
      <div class="logo"><img src="${brand('logo')}"><small>V1.0</small></div>
      <h1>${zh?'把仓库链接发给 <strong>Muse</strong><br>搭好你的私人影视工作台':'Send <strong>Muse</strong> the repo link.<br>Get your own film studio.'}</h1>
      <p>${zh?'无需自备 API 密钥，无需逐个配置模型':'No API keys to supply. No model setup.'}</p>
    </section>
    ${card(0,'image',zh?'场景 · 雨夜站台':'Rainy platform',1240,143,368)}
    ${card(1,'image',zh?'道具 · 旧车票':'Old train ticket',1240,626,368)}
    ${card(4,'video',zh?'镜 04  ·  小雨抬头':'Shot 04  ·  She looks up',1780,303,640)}
    <svg class="links" viewBox="0 0 2560 1280">
      <path d="M1644 302 C1710 302 1708 537 1780 537 M1644 785 C1710 785 1708 537 1780 537" fill="none"/>
      <path d="M1626 284h36v36h-36z M1626 767h36v36h-36z M1762 519h36v36h-36z"/>
      <path d="M1633 302h22m-11 -11v22 M1633 785h22m-11 -11v22 M1769 537h22m-11 -11v22" stroke="white" stroke-width="4"/>
    </svg>
    <footer>
      <span>${icon('canvas')}${zh?'无限画布':'Infinite canvas'}</span>
      <span>${icon('grid')}${zh?'剧本与分镜':'Scripts & storyboards'}</span>
      <span>${icon('video')}${zh?'智能长视频':'Smart long video'}</span>
      <span>${icon('ai')}${zh?'全链路 AI 智能工作流':'End-to-end AI workflow'}</span>
      <span>chora666  /  MIT<img src="${brand('mascot')}"></span>
    </footer></html>`;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({viewport:{width:2560,height:1280}});
  for(const lang of ['zh','en'])for(const theme of ['light','dark']){
    await page.setContent(banner(lang,theme==='light'?'paper':'darkroom'));
    await page.evaluate(()=>Promise.all([document.fonts.ready,...Array.from(document.images,i=>i.decode())]));
    if(await page.evaluate(()=>document.querySelector('section').getBoundingClientRect().right>1140 || document.body.scrollWidth>2560))
      throw Error('Cover text overflow: '+lang);
    const path = 'docs/covers/musepot-cover-'+lang+'-'+theme+'.png';
    const png=await page.screenshot({path});
    if(png.length>=1000000)throw Error('Cover too large: '+path);
    console.log(path, png.length);
  }
} finally { await browser.close(); }
