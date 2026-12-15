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
  const still = n => src('prototype/tests/media/'+n+'.jpg','jpeg');
  const input = (n,title,y) => `
    <article style="top:${y}px">
      <header>${icon('image')}${title}</header>
      <img src="${still(n)}" />
      <i>${icon('plus')}</i>
    </article>`;
  return `<!doctype html><html lang="${lang}" data-musepot="${skin}"><style>
    ${tokens}
    body {margin:0;background:var(--bg);color:var(--fg);font:600 36px var(--font-sans)}
    main {position:absolute;inset:0 0 0 1030px;background:radial-gradient(var(--line) 2px,transparent 3px) 0 0/36px 36px;
      mask-image:linear-gradient(90deg,transparent,#000 16%)}
    section {position:absolute;left:112px;top:194px}
    .logo {display:block;width:710px}
    h1 {font:800 ${zh?104:103}px/1.17 var(--font-sans);letter-spacing:-.04em;margin:126px 0 48px}
    strong {color:var(--ps-select);font-weight:inherit}
    p {color:var(--fg2);font-size:${zh?54:51}px;font-weight:500;line-height:1.4;margin:0}
    footer {display:flex;align-items:center;gap:46px;margin-top:122px;font-size:37px}
    span,header {display:flex;align-items:center;gap:16px}
    span svg {width:45px;color:var(--accent)}
    article,figure {position:absolute;margin:0;border:3px solid var(--fg);background:var(--ps-card);
      padding:10px;box-shadow:8px 8px var(--ps-hard)}
    article {left:1130px;width:374px}
    article img,figure img {display:block;width:100%;aspect-ratio:16/10;object-fit:cover}
    header {position:absolute;bottom:calc(100% + 19px);font-size:35px;left:0;white-space:nowrap}
    header svg {width:36px}
    figure {top:354px;left:1660px;width:770px;padding:12px;border:6px solid var(--ps-select)}
    figure img {aspect-ratio:77/54}
    figure header {color:var(--ps-select);font-size:40px}
    i,b {display:grid;place-items:center;position:absolute;top:50%;transform:translate(50%,-50%);right:0;
      width:52px;height:52px;background:var(--ps-select);color:white}
    i svg {width:34px}
    b {left:35px;bottom:35px;top:auto;transform:none;background:var(--media-scrim);width:85px;height:85px;border:2px solid var(--media-line)}
    b svg {width:48px}
    .links {position:absolute;inset:0;fill:none;stroke:var(--ps-select);stroke-width:6}
    </style>
    <main></main>
    <section>
      <img class="logo" src="${brand('logo')}">
      <h1>${zh?'在 <strong>Muse</strong> 里，拥有<br>自己的 AI 影视工作台':'Your own AI film<br>studio in <strong>Muse</strong>.'}</h1>
      <p>${zh?'从第一句灵感，到最后一个镜头。':'From the first idea to the final cut.'}</p>
      <footer>
        <span>${icon('grid')}${zh?'分镜创作':'Storyboards'}</span>
        <span>${icon('canvas')}${zh?'无限画布':'Canvas'}</span>
        <span>${icon('cut')}${zh?'智能剪辑':'AI editing'}</span>
      </footer>
    </section>
    <svg class="links" viewBox="0 0 2560 1280">
      <path d="M1530 388 C1630 388 1560 642 1660 642 M1530 896 C1630 896 1560 642 1660 642"/>
    </svg>
    ${input(0,zh?'雨夜站台':'Rainy platform',258)}
    ${input(1,zh?'旧车票':'Train ticket',766)}
    <figure>
      <header>${icon('video')}${zh?'镜 04 · 小雨抬头':'Shot 04 · She looks up'}</header>
      <img src="${still(4)}" />
      <b>${icon('play')}</b>
      <svg style="position:absolute;left:-32px;top:calc(50% - 26px)" width="52" height="52">
        <circle cx="26" cy="26" r="26" fill="var(--ps-select)"/>
        <circle cx="26" cy="26" r="10" fill="var(--ps-card)"/>
      </svg>
      <i>${icon('plus')}</i>
    </figure></html>`;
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
