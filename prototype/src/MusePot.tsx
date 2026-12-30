import { useMedia } from './Media';
import { t } from './i18n';
import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  MUSEPOT_RAMPS,
  MusePotDotGridEngine,
  MusePotFxController,
  fillDevelopingField,
  fillLoadingCurtainField,
  renderAsciiGrid,
  sampleImageToLuminance,
  type MusePotDotGridVariant,
  type MusePotFxMetrics,
  type WireCurve,
  type MusePotSkin,
} from './MusePotEngine';
import { Icon, useLocal } from './ui';

export type { MusePotSkin };
export type MusePotMood = 'idle' | 'seasoning' | 'cooking' | 'done' | 'burnt';

/* =========================================================================
   GLOBAL MUSEPOT THEME CONTEXT (App-wide Dual Skins)
   ========================================================================= */
interface MusePotThemeCtx {
  skin: MusePotSkin;
  setSkin: (next: MusePotSkin) => void;
}

const ThemeCtx = createContext<MusePotThemeCtx>({
  skin: 'paper',
  setSkin: () => {},
});

export function MusePotProvider({ children }: { children: ReactNode }) {
  const [skin, setSkin] = useLocal<MusePotSkin>('musepot-skin', 'paper');

  useEffect(() => {
    document.documentElement.dataset.musepot = skin;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    // 浏览器顶栏色取当前主题的 --bg，不另写色值
    if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  }, [skin]);

  return (
    <ThemeCtx.Provider value={{ skin, setSkin }}>
      {children}
    </ThemeCtx.Provider>
  );
}

export function useMusePotTheme() {
  return useContext(ThemeCtx);
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/* =========================================================================
   STYLIZED ASCII WORDMARK LOGO (60x12 pixel-crisp SVG) — MUSEPOT
   Mirrored in visual-spec/assets/musepot-logo-grid.json:
     - Letters: M _ S E (Muse Blue #006FF0) + P _ T (ink/cream, 7px cap height
       on y=3..9, uniform 2px stems, 2px letter spacing, 3px MUSE–POT word gap)
     - U (in MUSE, x=9..18) = wide 8px open hotpot bowl matching 2px stem weight
       with side ears (no steam or bubble) & 2 rows of crisp red broth (y=7..8)
     - O (in POT, x=44..52) = solid lidded ribbed cast-iron stock pot with
       compact 2-row S-steam (y=0..1), side ears & 3 bottom red embers (y=11)
   ========================================================================= */
const LOGO_MUSE_LETTERS = gridToRects([
  '##....##.............####...######',
  '###..###............##..##..##....',
  '##.##.##............##......##....',
  '##.##.##.............####...#####.',
  '##....##................##..##....',
  '##....##............##..##..##....',
  '##....##.............####...######',
], 0, 3);

const LOGO_POT_LETTERS = gridToRects([
  '#####............######',
  '##..##.............##..',
  '##..##.............##..',
  '#####..............##..',
  '##.................##..',
  '##.................##..',
  '##.................##..',
], 37, 3);

const LOGO_U_BODY = gridToRects([
  '.##....##.',
  '###....###',
  '.##....##.',
  '.##....##.',
  '.##....##.',
  '..#....#..',
  '...####...',
], 9, 3);

const LOGO_U_BROTH = gridToRects([
  '...####...',
  '...####...',
], 9, 7);

const LOGO_POT_STEAM = gridToRects([
  '..#...#..',
  '.#...#...',
], 44, 0);

const LOGO_POT_BODY = gridToRects([
  '...###...',
  '..#####..',
  '#########',
  '.##.#.##.',
  '.##...##.',
  '.##.#.##.',
  '.##...##.',
  '..#####..',
], 44, 2);

const LOGO_POT_FLAME = gridToRects([
  '.........',
  '.#..#..#.',
], 44, 10);

export function MusePotLogoSvg({
  height = 24,
  cooking = false,
  className = '',
}: {
  height?: number;
  cooking?: boolean;
  className?: string;
}) {
  const width = Math.round((height * 60) / 12);
  return (
    <svg
      className={`musepot-logo-svg${cooking ? ' is-cooking' : ''}${className ? ' ' + className : ''}`}
      width={width}
      height={height}
      viewBox="0 0 60 12"
      shapeRendering="crispEdges"
      role="img"
      aria-label="MusePot"
    >
      <g className="pl-muse">{renderRects(LOGO_MUSE_LETTERS, 'ml-')}</g>
      <g className="pl-letters">{renderRects(LOGO_POT_LETTERS, 'll-')}</g>
      <g className="pl-muse">{renderRects(LOGO_U_BODY, 'ub-')}</g>
      <g className="pl-broth">{renderRects(LOGO_U_BROTH, 'ur-')}</g>
      <g className="pl-steam">{renderRects(LOGO_POT_STEAM, 'ls-')}</g>
      <g className="pl-pot">{renderRects(LOGO_POT_BODY, 'lp-')}</g>
      <g className="pl-flame">{renderRects(LOGO_POT_FLAME, 'lf-')}</g>
    </svg>
  );
}

export function MusePotMarkSvg({
  height = 20,
  cooking = false,
}: {
  height?: number;
  cooking?: boolean;
}) {
  const width = Math.round((height * 9) / 12);
  return (
    <svg
      className={`musepot-logo-svg musepot-mark-svg${cooking ? ' is-cooking' : ''}`}
      width={width}
      height={height}
      viewBox="44 0 9 12"
      shapeRendering="crispEdges"
      role="img"
      aria-label="MusePot"
    >
      <g className="pl-steam">{renderRects(LOGO_POT_STEAM, 'ms-')}</g>
      <g className="pl-pot">{renderRects(LOGO_POT_BODY, 'mp-')}</g>
      <g className="pl-flame">{renderRects(LOGO_POT_FLAME, 'mf-')}</g>
    </svg>
  );
}

/* =========================================================================
   HEADER BRAND & SKIN SWITCH
   ========================================================================= */
export function MusePotHeaderBrand({ cooking = false }: { cooking?: boolean }) {
  return (
    <span className="musepot-brand">
      <MusePotLogoSvg height={22} cooking={cooking} className="musepot-brand-full" />
      <span className="musepot-brand-mini">
        <MusePotMarkSvg height={20} cooking={cooking} />
      </span>
    </span>
  );
}

/* =========================================================================
   HOME ENTRY PIXEL MINIATURES (40x24 crispEdges, aligned with logo grid)
   Visual-first icons for the Home Infinite Canvas & Storyboard tiles.
   ========================================================================= */
const HOME_CANVAS_INK = gridToRects([
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '.#############..........................',
  '.#...........#..........................',
  '.#..#######..#..........................',
  '.#...........#..........................',
  '.#..#####....#..........................',
  '.#...........#..........................',
  '.#...........#..........................',
  '.#...........#..........................',
  '.#############..........................',
  '........................................',
  '.......................################.',
  '.......................#..............#.',
  '.......................#...##.........#.',
  '.......................#..........#...#.',
  '.......................#....##...###..#.',
  '.......................#...####.#####.#.',
  '.......................#..###########.#.',
  '.......................#..............#.',
  '.......................################.',
  '........................................',
]);

const HOME_CANVAS_MUTED = gridToRects([
  '#......................................#',
  '........................................',
  '................#.......................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '.................#......................',
  '.................#......................',
  '.................#......................',
  '.................#......................',
  '.................#......................',
  '.................#......................',
  '.................#......................',
  '.................#......................',
  '.................#......................',
  '.................#......................',
  '.................#####..................',
  '........................................',
  '........................................',
  '................#.......................',
  '........................................',
  '#......................................#',
]);

const HOME_CANVAS_ACCENT = gridToRects([
  '........................................',
  '........................................',
  '.......................################.',
  '.......................#..............#.',
  '.......................#.....#........#.',
  '.......................#.....##.......#.',
  '.................#####.##....###......#.',
  '.................#.....#.....##.......#.',
  '..............####.....#.....#........#.',
  '.......................#..............#.',
  '.......................#..............#.',
  '.......................################.',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
]);

const HOME_STORYBOARD_INK = gridToRects([
  '........................................',
  '........................................',
  '.##################.....................',
  '.#................#.....................',
  '.#.....##.........#.....................',
  '.#....####........#.....................',
  '.#.....##......#..#.....................',
  '.#............###.#.....................',
  '.#..#############.#.....................',
  '.#................#.....................',
  '.##################.....................',
  '........................................',
  '........................................',
  '.##################.....................',
  '.#................#.....................',
  '.#......####......#.....................',
  '.#.....######.....#.....................',
  '.#......####......#.....................',
  '.#....########....#.....................',
  '.#...##########...#.....................',
  '.#................#.....................',
  '.##################.....................',
  '........................................',
  '........................................',
]);

const HOME_STORYBOARD_MUTED = gridToRects([
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '.....................####..####..####...',
  '.....................#..............#...',
  '........................................',
  '.....................#......##......#...',
  '.....................#....######....#...',
  '.....................#......##......#...',
  '........................................',
  '.....................#..............#...',
  '.....................####..####..####...',
  '........................................',
  '........................................',
]);

const HOME_STORYBOARD_ACCENT = gridToRects([
  '........................................',
  '........................................',
  '.....................##################.',
  '.....................#................#.',
  '.....................#......#.........#.',
  '.....................#......##........#.',
  '.....................#......###.......#.',
  '.....................#......##........#.',
  '.....................#......#.........#.',
  '.....................#................#.',
  '.....................##################.',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
  '........................................',
]);

export function HomeEntryGlyph({ kind }: { kind: 'canvas' | 'storyboard' | 'writing' | 'materials' }) {
  const ink = kind === 'canvas' ? HOME_CANVAS_INK : HOME_STORYBOARD_INK;
  const muted = kind === 'canvas' ? HOME_CANVAS_MUTED : HOME_STORYBOARD_MUTED;
  const accent = kind === 'canvas' ? HOME_CANVAS_ACCENT : HOME_STORYBOARD_ACCENT;
  return (
    <svg
      className="home-entry-glyph"
      width={80}
      height={48}
      viewBox="0 0 40 24"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {kind === 'writing' ? <>
        <path className="hg-muted" d="M3 5h1v17h20v1H3zM28 17h1v1h-1zm3-3h1v1h-1zm3-3h1v1h-1z" />
        <path className="hg-ink" d="M6 2h22v4h-1V3H7v16h20v-3h1v4H6zM10 6h12v1H10zm0 4h8v1h-8zm0 4h6v1h-6z" />
        <path className="hg-accent" fillRule="evenodd" d="M19 17v-3h1v-3h2V9h2V7h2V5h2V3h2l5 5v1h-2v2h-2v2h-2v2h-2v1h-5v1zM21 12v3h4zM32 2V1h3v1h1v1h1v3h-1z" />
      </> : kind === 'materials' ? <>
        <path className="hg-muted" d="M5 5h3V2h14v1H9v2h7v1H6v3H5zm29 10h1v6h-1zM8 22h25v1H8z" />
        <path className="hg-ink" d="M3 8h13V6h2V4h14v7h-1V5H19v2h-2v2H4v10h1v1H3zm3 3h31v3h-1v3h-1v3H5v-6h1v5h28v-3h1v-3h1v-1H7v3H6z" />
        <path className="hg-accent" d="M21 7h8v2h-8zM9 14h10v3H9zm14-13h6v1h-6z" />
      </> : <>
        <g className="hg-muted">{renderRects(muted, 'hm-')}</g>
        <g className="hg-ink">{renderRects(ink, 'hi-')}</g>
        <g className="hg-accent">{renderRects(accent, 'ha-')}</g>
      </>}
    </svg>
  );
}

export function MusePotSkinSwitch({
  skin,
  onChange,
  compact = false,
}: {
  skin: MusePotSkin;
  onChange: (next: MusePotSkin) => void;
  compact?: boolean;
}) {
  if (compact) {
    const next: MusePotSkin = skin === 'paper' ? 'darkroom' : 'paper';
    const label = t(skin === 'paper' ? '黑暗模式' : '明亮模式');
    return (
      <button
        type="button"
        className="item musepot-skin-compact"
        aria-label={label}
        data-tip={label}
        onClick={() => onChange(next)}
      >
        <span className="musepot-skin-glyph">
          <Icon name={skin === 'paper' ? 'sun' : 'moon'} size={17} />
        </span>
      </button>
    );
  }
  return (
    <div className="musepot-skin-switch" role="group" aria-label={t('明暗模式切换')}>
      <button
        type="button"
        aria-label={t('明亮模式')}
        aria-pressed={skin === 'paper'}
        onClick={() => onChange('paper')}
      >
        <Icon name="sun" size={15} />
      </button>
      <button
        type="button"
        aria-label={t('黑暗模式')}
        aria-pressed={skin === 'darkroom'}
        onClick={() => onChange('darkroom')}
      >
        <Icon name="moon" size={15} />
      </button>
    </div>
  );
}

/* =========================================================================
   SIGNATURE PIXEL-ASCII STOCK POT SPRITE (31x36 faithful proportions)
   Shared matrix mirrored in visual-spec/assets/musepot-mascot-grid.json
   ========================================================================= */
function gridToRects(rows: string[], ox = 0, oy = 0) {
  const rects: Array<[number, number, number]> = [];
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    let x = 0;
    while (x < row.length) {
      if (row[x] === '#') {
        let w = 1;
        while (x + w < row.length && row[x + w] === '#') w++;
        rects.push([ox + x, oy + y, w]);
        x += w;
      } else {
        x++;
      }
    }
  }
  return rects;
}

const STEAM_CURL = [
  '..#.',
  '.##.',
  '##..',
  '.##.',
  '..##',
  '.##.',
  '#...',
];

const LID_ROWS = [
  '.............#####.............',
  '.............#...#.............',
  '........###############........',
  '......###################......',
  '.....###.#############.###.....',
  '....#######################....',
];

const BODY_ROWS = [
  '.....#.#.#.#.#.#.#.#.#.#.#.....',
  '....#######################....',
  '..####.##.#.#.###.#.#.##.####..',
  '..###..##.#.#.###.#.#.##..###..',
  '..####.##.#.##.#.##.#.##.####..',
  '.....####.#.#.###.#.#.####.....',
  '.....###..#.##.#.##.#..###.....',
  '.....####.#.#.###.#.#.####.....',
  '.....###..#.##.#.##.#..###.....',
  '.....####.#.#.###.#.#.####.....',
  '.....###..#.##.#.##.#..###.....',
  '.....####.#.#.###.#.#.####.....',
  '......####.#########.####......',
  '.......#################.......',
  '.........#############.........',
];

const FLAME_SPRITE = [
  '..#..',
  '.###.',
  '##.##',
  '##.##',
  '#####',
  '.###.',
];

const SPARK_SPRITE = [
  '.#.',
  '###',
  '.#.',
];

const STEAM_1 = gridToRects(STEAM_CURL, 8, 0);
const STEAM_2 = gridToRects(STEAM_CURL, 13, 0);
const STEAM_3 = gridToRects(STEAM_CURL, 18, 0);
const LID_RECTS = gridToRects(LID_ROWS, 0, 8);
const BODY_RECTS = gridToRects(BODY_ROWS, 0, 14);
const FLAME_1 = gridToRects(FLAME_SPRITE, 6, 30);
const FLAME_2 = gridToRects(FLAME_SPRITE, 13, 30);
const FLAME_3 = gridToRects(FLAME_SPRITE, 20, 30);
const SPARK_1 = gridToRects(SPARK_SPRITE, 5, 2);
const SPARK_2 = gridToRects(SPARK_SPRITE, 23, 1);

function renderRects(rects: Array<[number, number, number]>, prefix: string) {
  return rects.map(([x, y, w], i) => (
    <rect key={prefix + i} x={x} y={y} width={w} height={1} />
  ));
}

export function MusePotPotSvg({
  mood,
  width = 66,
}: {
  mood: MusePotMood;
  width?: number;
}) {
  const height = Math.round((width * 36) / 31);
  return (
    <svg
      className={`musepot-svg mood-${mood}`}
      width={width}
      height={height}
      viewBox="0 0 31 36"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <g className="ps-steam ps-steam-1">{renderRects(STEAM_1, 's1-')}</g>
      <g className="ps-steam ps-steam-2">{renderRects(STEAM_2, 's2-')}</g>
      <g className="ps-steam ps-steam-3">{renderRects(STEAM_3, 's3-')}</g>

      {(mood === 'done' || mood === 'seasoning') && (
        <g className="ps-spark">
          {renderRects(SPARK_1, 'k1-')}
          {mood === 'done' && renderRects(SPARK_2, 'k2-')}
        </g>
      )}

      <g className="ps-lid">{renderRects(LID_RECTS, 'l-')}</g>
      <g className="ps-body">{renderRects(BODY_RECTS, 'b-')}</g>

      <g className="ps-flame ps-flame-1">{renderRects(FLAME_1, 'f1-')}</g>
      <g className="ps-flame ps-flame-2">{renderRects(FLAME_2, 'f2-')}</g>
      <g className="ps-flame ps-flame-3">{renderRects(FLAME_3, 'f3-')}</g>
    </svg>
  );
}

/* =========================================================================
   2-STAGE GENERATION PROGRESS:
     Stage 1 (0–38%): Boiling Pixel-ASCII Stock Pot
     Stage 2 (39–96%): Real Canvas 2D Upstream Reference -> 1-Bit Stipple
   ========================================================================= */
export function MusePotProgress({
  stage,
  count,
  skin,
  refUrl: sourceUrl,
  busy = false,
}: {
  stage?: string;
  count?: string;
  skin: MusePotSkin;
  refUrl?: string;
  busy?: boolean;
}) {
  const reduced = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const refUrl=useMedia(sourceUrl);
  const refLumRef = useRef<Float32Array | null>(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const stage2 = stage==='剪辑中'||stage==='审片中'||stage==='优化中'||
    stage==='原片回传中'||stage==='等待宿主确认'||stage==='正在核验原件'||stage==='正在保存候选'||
    stage==='正在校验文件'||stage==='正在上传封面'||stage==='正在写回画布';

  // Sample real upstream reference image (if present) into 52x22 luminance map
  useEffect(() => {
    refLumRef.current = null;
    if (!refUrl) return;
    let alive = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!alive) return;
      refLumRef.current = sampleImageToLuminance(img, 52, 22, skin === 'paper');
    };
    img.src = refUrl;
    return () => { alive = false; };
  }, [refUrl, skin]);

  // Run Canvas 2D 1-bit stipple developer only during Stage 2
  useEffect(() => {
    if (!stage2) return;
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    const cols = 52;
    const rows = 22;
    const bright = new Float32Array(cols * rows);
    const accentMask = new Uint8Array(cols * rows);
    let raf = 0;
    let t = 0;
    let lastTs = 0;

    function syncSize() {
      const r = cv!.getBoundingClientRect();
      const w = Math.max(180, Math.round(r.width));
      const h = Math.max(96, Math.round(r.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      if (cv!.width !== Math.round(w * dpr) || cv!.height !== Math.round(h * dpr)) {
        cv!.width = Math.round(w * dpr);
        cv!.height = Math.round(h * dpr);
      }
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h };
    }

    function drawFrame(ts: number) {
      const { w, h } = syncSize();
      const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;

      if (!document.hidden && !busyRef.current) {
        t += reduced ? 0 : dt;
        const p = 0.65;
        fillDevelopingField(bright, accentMask, cols, rows, t, p, refLumRef.current);
        renderAsciiGrid(ctx!, w, h, cols, rows, bright, accentMask, skin, MUSEPOT_RAMPS.stipple, true);
      }

      if (!reduced) {
        raf = requestAnimationFrame(drawFrame);
      }
    }

    raf = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(raf);
  }, [stage2, skin, reduced]);



  return (
    <div
      className={'generation-progress musepot-progress ' + (stage2 ? 'stage-2' : 'stage-1')}
      role="status"
      aria-live="polite"
    >
      {stage2 ? (
        <div className="musepot-stage2">
          <canvas ref={canvasRef} className="musepot-dev-canvas" aria-hidden="true" />
        </div>
      ) : (
        <div className="musepot-stage1">
          <MusePotPotSvg mood="cooking" width={58} />
        </div>
      )}
      <div className="musepot-progress-meta musepot-mono">
        <span>{t(stage||'生成中')}</span>{count&&<span>{count}</span>}
      </div>
    </div>
  );
}

/* =========================================================================
   PROGRESSIVE VIDEO LOADING FILM-CURTAIN (Used by CanvasVideo.tsx)
   ========================================================================= */
export function MusePotLoadCurtain({
  skin,
  progress,
}: {
  skin: MusePotSkin;
  progress: number | null;
}) {
  const reduced = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const progressRef = useRef(progress);
  progressRef.current = progress;

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    const cols = 42;
    const rows = 16;
    const bright = new Float32Array(cols * rows);
    const accentMask = new Uint8Array(cols * rows);
    let raf = 0;
    let t = 0;
    let lastTs = 0;

    function tick(ts: number) {
      const r = cv!.getBoundingClientRect();
      const w = Math.max(140, Math.round(r.width));
      const h = Math.max(84, Math.round(r.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      if (cv!.width !== Math.round(w * dpr) || cv!.height !== Math.round(h * dpr)) {
        cv!.width = Math.round(w * dpr);
        cv!.height = Math.round(h * dpr);
      }
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);

      const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;
      if (!document.hidden) {
        t += reduced ? 0 : dt;
        fillLoadingCurtainField(bright, accentMask, cols, rows, t, progressRef.current);
        renderAsciiGrid(ctx!, w, h, cols, rows, bright, accentMask, skin, MUSEPOT_RAMPS.film, true);
      }
      if (!reduced) raf = requestAnimationFrame(tick);
    }

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [skin, reduced]);

  const pctText = progress != null ? ` ${Math.round(progress * 100)}%` : '';
  return (
    <span className="musepot-load-curtain" role="status">
      <canvas ref={canvasRef} className="musepot-load-canvas" aria-hidden="true" />
      <span className="musepot-load-label musepot-mono">{t('正在加载…')}{pctText}</span>
    </span>
  );
}

/* =========================================================================
   COMPACT ASCII SWEEP LOADER (0 JS, pure CSS steps())
   Replaces plain "加载中…" across pages & panels with a film-density bar
   ========================================================================= */
export function MusePotLoader({
  label = '加载中…',
  page = false,
}: {
  label?: string;
  page?: boolean;
}) {
  return (
    <div className={`musepot-loader empty${page ? ' page' : ''}`} role="status" aria-live="polite">
      <span className="musepot-loader-bar musepot-mono" aria-hidden="true" />
      <span className="musepot-loader-text">{t(label)}</span>
    </div>
  );
}

/* =========================================================================
   EVENT-DRIVEN ZERO-IDLE-COST CANVAS 2D FX OVERLAY
   Sleeps at 0 rAF/sec when idle; pauses immediately when busy (pan/zoom/video)
   ========================================================================= */
export interface MusePotFxHandle {
  spark: (clientX: number, clientY: number, count?: number) => void;
  scatter: (clientX: number, clientY: number, count?: number) => void;
  ripple: (clientX: number, clientY: number, maxRadius?: number) => void;
  wirePulse: (curve: WireCurve[]) => void;
}

export const MusePotFxOverlay = forwardRef<
  MusePotFxHandle,
  { skin: MusePotSkin; busy: boolean; showPerfHud?: boolean }
>(function MusePotFxOverlay({ skin, busy, showPerfHud = false }, ref) {
  const reduced = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctrlRef = useRef<MusePotFxController>();
  if (!ctrlRef.current) ctrlRef.current = new MusePotFxController();

  const rafRef = useRef(0);
  const lastTsRef = useRef(0);
  const skinRef = useRef(skin);
  skinRef.current = skin;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  const [metrics, setMetrics] = useState<MusePotFxMetrics | null>(null);
  const hudAccRef = useRef(0);

  function toLocal(clientX: number, clientY: number) {
    const cv = canvasRef.current;
    if (!cv) return null;
    const r = cv.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  }

  function wakeLoop() {
    if (reduced || rafRef.current) return;
    lastTsRef.current = 0;
    const step = (ts: number) => {
      const cv = canvasRef.current;
      const ctrl = ctrlRef.current!;
      if (!cv) {
        rafRef.current = 0;
        return;
      }

      const dt = lastTsRef.current ? Math.min(0.08, (ts - lastTsRef.current) / 1000) : 0.016;
      lastTsRef.current = ts;

      const r = cv.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width));
      const h = Math.max(1, Math.round(r.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      const ctx = cv.getContext('2d');

      if (!ctx || document.hidden || busyRef.current) {
        // Pause drawing while gesturing or backgrounded; do not accumulate backlog frames
        if (busyRef.current && ctx && !ctrl.hasTransient()) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);
        }
        if (ctrl.hasTransient()) {
          rafRef.current = requestAnimationFrame(step);
        } else {
          rafRef.current = 0;
        }
        return;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const m = ctrl.stepAndDraw(ctx, w, h, dt, skinRef.current);

      if (showPerfHud) {
        hudAccRef.current += dt;
        if (hudAccRef.current > 0.25) {
          hudAccRef.current = 0;
          setMetrics(m);
        }
      }

      if (ctrl.hasTransient()) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        ctx.clearRect(0, 0, w, h);
        rafRef.current = 0;
      }
    };
    rafRef.current = requestAnimationFrame(step);
  }

  useImperativeHandle(ref, () => ({
    spark(clientX, clientY, count) {
      if (reduced) return;
      const pt = toLocal(clientX, clientY);
      if (!pt) return;
      ctrlRef.current!.emitSpark(pt.x, pt.y, skinRef.current, count);
      wakeLoop();
    },
    scatter(clientX, clientY, count) {
      if (reduced) return;
      const pt = toLocal(clientX, clientY);
      if (!pt) return;
      ctrlRef.current!.emitScatter(pt.x, pt.y, skinRef.current, count);
      wakeLoop();
    },
    ripple(clientX, clientY, maxRadius) {
      if (reduced) return;
      const pt = toLocal(clientX, clientY);
      if (!pt) return;
      ctrlRef.current!.emitRipple(pt.x, pt.y, skinRef.current, maxRadius);
      wakeLoop();
    },
    wirePulse(curve) {
      if (reduced) return;
      ctrlRef.current!.emitWirePulse(curve, skinRef.current);
      wakeLoop();
    },
  }));

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  return (
    <>
      <canvas ref={canvasRef} className="musepot-fx-canvas" aria-hidden="true" />
      {showPerfHud && metrics && (
        <div className="musepot-perf-hud musepot-mono" aria-hidden="true">
          <b>{metrics.fps}</b> FPS · {metrics.calcMs} ms · {metrics.activeCount} fx
        </div>
      )}
    </>
  );
});

/* =========================================================================
   INTERACTIVE PIXEL NOISE DOT-GRID BACKGROUND (Canvas + Home)
   - Single passive Canvas layer with offscreen static noise cache
   - Desktop (mouse/pen): stepped pixel hover illumination with auto idle sleep
   - Mobile (touch): expanding stepped pixel ripple rings on touch origin
   - Zero idle rAF cost; never blocks pan/pinch/scroll gestures
   ========================================================================= */
export interface MusePotDotGridProps {
  skin: MusePotSkin;
  variant: MusePotDotGridVariant;
  vp?: { x: number; y: number; zoom: number };
  busy?: boolean;
  /** When false, renders static deterministic pixel noise only with zero pointer listeners or rAF */
  interactive?: boolean;
  eventTargetRef?: RefObject<HTMLElement | null>;
}

const isTypingFocused = () => {
  const el = document.activeElement;
  return (
    el instanceof HTMLElement &&
    (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')
  );
};

export function MusePotDotGrid({
  skin,
  variant,
  vp,
  busy = false,
  interactive = true,
  eventTargetRef,
}: MusePotDotGridProps) {
  const reduced = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<MusePotDotGridEngine>();
  if (!engineRef.current) engineRef.current = new MusePotDotGridEngine();

  const rafRef = useRef(0);
  const lastTsRef = useRef(0);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const interactiveRef = useRef(interactive);
  interactiveRef.current = interactive;
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const skinRef = useRef(skin);
  skinRef.current = skin;
  const vpRef = useRef(vp ?? { x: 0, y: 0, zoom: 1 });
  vpRef.current = vp ?? { x: 0, y: 0, zoom: 1 };

  const syncCanvasConfig = () => {
    const cv = canvasRef.current;
    if (!cv) return null;
    const rect = cv.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const pw = Math.max(1, Math.round(w * dpr));
    const ph = Math.max(1, Math.round(h * dpr));
    if (cv.width !== pw || cv.height !== ph) {
      cv.width = pw;
      cv.height = ph;
    }

    const curVp = vpRef.current;
    const baseStep = variant === 'page' ? 32 : variant === 'home' ? 28 : 24;
    const spacing =
      variant === 'canvas'
        ? Math.max(16, Math.min(48, Math.round(baseStep * curVp.zoom)))
        : baseStep;
    const ox = variant === 'canvas' ? curVp.x : baseStep >> 1;
    const oy = variant === 'canvas' ? curVp.y : baseStep >> 1;

    engineRef.current!.configure({
      width: w,
      height: h,
      dpr,
      skin: skinRef.current,
      variant,
      originX: ox,
      originY: oy,
      spacing,
    });
    return cv.getContext('2d');
  };

  const syncDomAttrs = (mode: string, active: boolean, spacing: number, calcMs: number) => {
    const cv = canvasRef.current;
    if (!cv) return;
    if (cv.dataset.mode !== mode) cv.dataset.mode = mode;
    const nextActive = active ? '1' : '0';
    if (cv.dataset.active !== nextActive) cv.dataset.active = nextActive;
    const nextSpacing = String(spacing);
    if (cv.dataset.spacing !== nextSpacing) cv.dataset.spacing = nextSpacing;
    cv.dataset.calcMs = String(calcMs);
  };

  const wakeLoop = () => {
    if (reducedRef.current || !interactiveRef.current || rafRef.current) return;
    lastTsRef.current = 0;
    const step = (ts: number) => {
      const cv = canvasRef.current;
      const engine = engineRef.current!;
      if (!cv) {
        rafRef.current = 0;
        return;
      }
      const dt = lastTsRef.current ? Math.min(0.06, (ts - lastTsRef.current) / 1000) : 0.016;
      lastTsRef.current = ts;

      if (document.hidden || !interactiveRef.current) {
        rafRef.current = 0;
        return;
      }

      const ctx = syncCanvasConfig();
      if (!ctx) {
        rafRef.current = 0;
        return;
      }

      const muteHover = busyRef.current || (variant !== 'canvas' && isTypingFocused());
      const stats = engine.stepAndDraw(ctx, dt, muteHover, reducedRef.current);
      syncDomAttrs(stats.mode, stats.active, stats.spacing, stats.calcMs);

      if (stats.active && !reducedRef.current && interactiveRef.current) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = 0;
      }
    };
    rafRef.current = requestAnimationFrame(step);
  };

  // Re-render static layer whenever skin, variant, interactive, reduced-motion, or viewport changes
  useEffect(() => {
    const engine = engineRef.current!;
    const ctx = syncCanvasConfig();
    if (!ctx) return;
    if (reduced || !interactive) {
      engine.clearTransient();
      const stats = engine.drawStaticOnly(ctx, reduced);
      syncDomAttrs(reduced ? 'reduced' : 'static', false, stats.spacing, stats.calcMs);
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      return;
    }
    if (engine.isAnimating()) {
      const stats = engine.stepAndDraw(ctx, 0.001, busyRef.current, false);
      syncDomAttrs(stats.mode, stats.active, stats.spacing, stats.calcMs);
      if (stats.active) wakeLoop();
    } else {
      const stats = engine.drawStaticOnly(ctx, false);
      syncDomAttrs(stats.mode, false, stats.spacing, stats.calcMs);
    }
  }, [skin, variant, interactive, reduced, vp?.x, vp?.y, vp?.zoom]);

  // Pause desktop hover gracefully when dragging / panning / playing video
  useEffect(() => {
    if (!busy) return;
    const engine = engineRef.current!;
    engine.pauseHover();
    if (engine.isAnimating()) wakeLoop();
  }, [busy]);

  // Resize observer + passive pointer/touch listeners (listeners attached only when interactive)
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const engine = engineRef.current!;

    const redrawOnResize = () => {
      const ctx = syncCanvasConfig();
      if (!ctx) return;
      if (!interactiveRef.current || reducedRef.current) {
        const stats = engine.drawStaticOnly(ctx, reducedRef.current);
        syncDomAttrs(reducedRef.current ? 'reduced' : 'static', false, stats.spacing, stats.calcMs);
        return;
      }
      const stats = engine.isAnimating()
        ? engine.stepAndDraw(ctx, 0.001, busyRef.current, false)
        : engine.drawStaticOnly(ctx, false);
      syncDomAttrs(stats.mode, stats.active, stats.spacing, stats.calcMs);
    };

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(redrawOnResize) : null;
    ro?.observe(cv);

    redrawOnResize();

    if (!interactive) {
      return () => {
        ro?.disconnect();
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      };
    }

    const target: EventTarget = eventTargetRef?.current ?? window;
    const activeTouches = new Set<number>();

    const toLocal = (clientX: number, clientY: number) => {
      const r = cv.getBoundingClientRect();
      return { x: clientX - r.left, y: clientY - r.top, w: r.width, h: r.height };
    };

    const onPointerMove = (ev: Event) => {
      const e = ev as PointerEvent;
      if (reducedRef.current || !interactiveRef.current || busyRef.current) return;
      if (e.pointerType === 'touch') return;
      if (
        variant !== 'canvas' &&
        (isTypingFocused() ||
          (e.target instanceof Element && e.target.closest('.sidebar, .muse-drawer, dialog, .sheet')))
      ) {
        engine.leavePointer();
        if (engine.isAnimating()) wakeLoop();
        return;
      }
      const pt = toLocal(e.clientX, e.clientY);
      if (pt.x < -20 || pt.y < -20 || pt.x > pt.w + 20 || pt.y > pt.h + 20) {
        engine.leavePointer();
        if (engine.isAnimating()) wakeLoop();
        return;
      }
      engine.setPointer(pt.x, pt.y);
      wakeLoop();
    };

    const onPointerLeave = () => {
      engine.leavePointer();
      if (engine.isAnimating()) wakeLoop();
    };

    const onPointerDown = (ev: Event) => {
      const e = ev as PointerEvent;
      if (reducedRef.current || !interactiveRef.current) return;
      if (e.pointerType !== 'touch') return;
      activeTouches.add(e.pointerId);
      // Skip ripple during multi-touch pinch, busy video playback, or active typing on home
      if (activeTouches.size > 1 || busyRef.current) return;
      if (variant !== 'canvas' && e.target instanceof Element && e.target.closest('.sidebar, .bottom-nav, .muse-drawer, dialog, .sheet, input, textarea')) {
        return;
      }
      const pt = toLocal(e.clientX, e.clientY);
      if (pt.x < 0 || pt.y < 0 || pt.x > pt.w || pt.y > pt.h) return;
      engine.triggerRipple(pt.x, pt.y);
      wakeLoop();
    };

    const onPointerEnd = (ev: Event) => {
      const e = ev as PointerEvent;
      if (e.pointerType === 'touch') activeTouches.delete(e.pointerId);
    };

    const onFocusIn = () => {
      if (variant !== 'canvas' && isTypingFocused()) {
        engine.pauseHover();
        if (engine.isAnimating()) wakeLoop();
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };

    target.addEventListener('pointermove', onPointerMove, { passive: true });
    target.addEventListener('pointerdown', onPointerDown, { passive: true });
    target.addEventListener('pointerup', onPointerEnd, { passive: true });
    target.addEventListener('pointercancel', onPointerEnd, { passive: true });
    if (eventTargetRef?.current) {
      target.addEventListener('pointerleave', onPointerLeave, { passive: true });
    } else {
      window.addEventListener('blur', onPointerLeave, { passive: true });
      document.documentElement.addEventListener('pointerleave', onPointerLeave, { passive: true });
      document.addEventListener('focusin', onFocusIn, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      ro?.disconnect();
      target.removeEventListener('pointermove', onPointerMove);
      target.removeEventListener('pointerdown', onPointerDown);
      target.removeEventListener('pointerup', onPointerEnd);
      target.removeEventListener('pointercancel', onPointerEnd);
      if (eventTargetRef?.current) {
        target.removeEventListener('pointerleave', onPointerLeave);
      } else {
        window.removeEventListener('blur', onPointerLeave);
        document.documentElement.removeEventListener('pointerleave', onPointerLeave);
        document.removeEventListener('focusin', onFocusIn);
      }
      document.removeEventListener('visibilitychange', onVisibility);
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
  }, [variant, interactive, eventTargetRef]);

  return (
    <canvas
      ref={canvasRef}
      className={`musepot-dot-grid${variant === 'home' ? ' is-home' : variant === 'page' ? ' is-page' : ''}`}
      data-variant={variant}
      data-skin={skin}
      data-interactive={interactive ? '1' : '0'}
      data-mode={reduced ? 'reduced' : interactive ? 'idle' : 'static'}
      data-active="0"
      aria-hidden="true"
    />
  );
}
