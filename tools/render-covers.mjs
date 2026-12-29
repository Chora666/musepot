// Run from the repository root with Playwright Chromium. Only bundled media and brand assets.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const icons = JSON.parse(readFileSync('visual-spec/assets/pixel-icons-grid.json')).icons;
const tokens = readFileSync('visual-spec/DESIGN-TOKENS.css', 'utf8');
const src = (file, mime) => 'data:image/' + mime + ';base64,' + readFileSync(file).toString('base64');
const icon = name => '<svg viewBox="0 0 16 16" fill="currentColor">' +
  icons[name].map((row,y)=>[...row].map((c,x)=>c==='#'?`<rect x="${x}" y="${y}" width="1" height="1"/>`:'').join('')).join('') + '</svg>';

function banner(lang, skin) {
  const zh = lang==='zh';
  const logo = src('visual-spec/assets/musepot-logo-'+skin+'.svg','svg+xml');
  const request = zh?'帮我安装这个项目':'Help me install this project';
  if(!readFileSync(zh?'README.zh-CN.md':'README.md','utf8').split(/\r?\n/).includes(request))
    throw Error('Cover and README installation messages differ: '+lang);
  const still = n => src('prototype/tests/media/'+n+'.jpg','jpeg');
  const port = '<i>'+icon('plus')+'</i>';
  return `<!doctype html><html lang="${lang}" data-musepot="${skin}"><style>
    ${tokens}
    * {box-sizing:border-box}
    body {margin:0;background:var(--bg);color:var(--fg);font:600 36px var(--font-sans)}
    main {position:absolute;inset:0 0 0 990px;background:radial-gradient(var(--line) 2px,transparent 3px) 0 0/36px 36px;
      mask-image:linear-gradient(90deg,transparent,#000 17%)}
    section {position:absolute;left:112px;top:132px;white-space:nowrap}
    .logo {display:block;width:660px}
    h1 {font:800 ${zh?'128px/1.17':'152px/1.01'} var(--font-sans);letter-spacing:${zh?'-.045':'-.055'}em;margin:100px 0 48px}
    strong {color:var(--ps-select);font-weight:inherit}
    p {color:var(--fg2);font-size:${zh?54:47}px;font-weight:500;line-height:1.4;margin:0}
    footer {margin-top:130px;border-top:3px solid var(--line);padding-top:46px;font-size:${zh?68:59}px;letter-spacing:-.03em}
    small,header {display:flex;align-items:center;gap:14px;font-size:40px;line-height:1.25;letter-spacing:0}
    small {color:var(--fg2);margin-bottom:16px}
    small svg {width:48px;color:var(--accent)}
    article,figure,aside {position:absolute;margin:0;border:4px solid var(--fg);background:var(--ps-card);
      padding:10px;box-shadow:8px 8px var(--ps-hard)}
    header {position:absolute;bottom:calc(100% + 20px);left:0;white-space:nowrap}
    header svg {width:42px}
    img {display:block;width:100%;height:100%;object-fit:cover}
    article {left:1130px;width:400px}
    .script {top:228px;height:194px;display:grid;align-content:center;padding-left:28px;
      font:${zh?'500 43px/1.45':'500 38px/1.42'} var(--font-sans);letter-spacing:-.02em}
    .reference {top:594px;height:244px}
    figure {top:290px;left:1660px;width:800px;height:486px;padding:12px;border:6px solid var(--ps-select)}
    figure header {color:var(--ps-select)}
    i,b {display:grid;place-items:center;position:absolute;top:50%;transform:translate(50%,-50%);right:0;
      width:52px;height:52px;background:var(--ps-select);color:var(--media-fg)}
    i svg {width:34px}
    b {left:32px;bottom:32px;top:auto;transform:none;background:var(--media-scrim);width:80px;height:80px;border:2px solid var(--media-line)}
    b svg {width:48px}
    figure:before {content:'';position:absolute;left:-32px;top:calc(50% - 26px);border:16px solid var(--ps-select);
      background:var(--ps-card);width:20px;height:20px;border-radius:50%}
    .links {position:absolute;inset:0;fill:none;stroke:var(--ps-select);stroke-width:6}
    aside {left:1130px;top:1000px;width:1330px;height:116px;display:grid;grid-template-columns:repeat(6,1fr);gap:8px}
    aside img {min-width:0;min-height:0}
    aside:after {content:'';position:absolute;left:45%;top:-22px;height:152px;width:6px;background:var(--accent)}
    aside:before {content:'';position:absolute;left:calc(45% - 13px);top:-24px;width:32px;height:22px;background:var(--accent)}
    </style>
    <main></main>
    <section>
      <img class="logo" src="${logo}">
      <h1>${zh?'在<strong>无限画布</strong>上<br>把剧本拍成短片':'From script<br>to <strong>screen.</strong>'}</h1>
      <p>${zh?'Muse 里的私人 AI 影视工作台':'A private AI studio on an infinite canvas.'}</p>
      <footer>
        <small>${icon('link')}${zh?'把链接和这句话发给 Muse':'Send Muse the link and this message'}</small>
        ${zh?'「'+request+'」':'“'+request+'”'}
      </footer>
    </section>
    <svg class="links" viewBox="0 0 2560 1280">
      <path d="M1530 325 C1620 325 1570 533 1660 533 M1530 716 C1620 716 1570 533 1660 533"/>
    </svg>
    <article class="script">
      <header>${icon('text')}${zh?'剧本':'Script'}</header>
      ${zh?'雨夜，站台。<br>小雨接起电话。':'In the rain, she<br>takes the call.'}
      ${port}
    </article>
    <article class="reference">
      <header>${icon('image')}${zh?'AI 参考图':'AI image'}</header>
      <img src="${still(0)}">${port}
    </article>
    <figure>
      <header>${icon('video')}${zh?'AI 视频 · 镜头 03':'AI video · Shot 03'}</header>
      <img src="${still(2)}">
      <b>${icon('play')}</b>${port}
    </figure>
    <aside>
      <header>${icon('cut')}${zh?'成片剪辑':'Final cut'}</header>
      ${[0,1,2,3,4,5].map(n=>`<img src="${still(n)}">`).join('')}
    </aside></html>`;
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
    const png=await page.screenshot();
    if(png.length>=1000000)throw Error('Cover too large: '+path);
    writeFileSync(path, png);
    console.log(path, png.length);
  }
} finally { await browser.close(); }
