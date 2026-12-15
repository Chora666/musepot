/* =========================================================================
   MUSEPOT Canvas 2D ASCII Motion Engine (Zero external dependencies)
   Built on Muse-verified primitives from ascii-dong-xiao-ce-shi.html:
     - Deterministic seeded 2D value noise & FBM
     - Run-length color-bucketed Canvas 2D fillText batching (dpr <= 1.25)
     - Real upstream image/frame luminance sampler -> 1-bit stipple developer
     - Progressive byte-driven video loading film curtain
     - Event-driven zero-idle-cost particle / ripple / wire-pulse overlay
   ========================================================================= */

export type MusePotSkin = 'paper' | 'darkroom';

export const MUSEPOT_RAMPS = {
  stipple: ' .,:;+*#%@',
  film: ' ·.:-=+*#▓',
  particles: ['·', '+', '*', '✦', '∘'],
} as const;

export const MUSEPOT_LUTS: Record<MusePotSkin, {
  bg: string;
  stops: readonly string[];
  scanAccent: string;
  sparkColors: readonly string[];
  rippleColor: string;
  wireGlyphColor: string;
}> = {
  // 两套都取 musepot.css 双色油墨变量：底 --bg（暗色取 --ps-rail）、墨 --ps-ink、蓝 --ps-select、朱砂 --accent
  paper: {
    bg: '#F3EEE3',
    stops: ['#F3EEE3', '#C9C0AC', '#5C9AEB', '#3A3833', '#16161A'],
    scanAccent: '#C53924',
    sparkColors: ['#C53924', '#006FF0', '#16161A', '#B86F19'],
    rippleColor: 'rgba(0, 111, 240, 0.6)',
    wireGlyphColor: '#C53924',
  },
  darkroom: {
    bg: '#141417',
    stops: ['#141417', '#3C3C43', '#2F6CC4', '#B5AFA4', '#EDE8DE'],
    scanAccent: '#F0553A',
    sparkColors: ['#F0553A', '#3B8BFF', '#EDE8DE', '#E0A33E'],
    rippleColor: 'rgba(59, 139, 255, 0.6)',
    wireGlyphColor: '#F0553A',
  },
};

/* ---------- Deterministic 2D Value Noise & FBM ---------- */
const PERM = new Uint8Array(512);
(() => {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
})();

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function vnoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const X = xi & 255;
  const Y = yi & 255;
  const a = PERM[PERM[X] + Y] / 255;
  const b = PERM[PERM[X + 1] + Y] / 255;
  const c = PERM[PERM[X] + Y + 1] / 255;
  const d = PERM[PERM[X + 1] + Y + 1] / 255;
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, y: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(x * freq, y * freq);
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

/* ---------- LUT Color Builder (24 interpolated buckets) ---------- */
function hexToRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

const lutCache = new Map<string, string[]>();

export function buildSkinLut(skin: MusePotSkin, size = 24): string[] {
  const key = `${skin}:${size}`;
  const hit = lutCache.get(key);
  if (hit) return hit;
  const stops = MUSEPOT_LUTS[skin].stops.map(hexToRgb);
  const out: string[] = [];
  for (let i = 0; i < size; i++) {
    const f = (i / (size - 1)) * (stops.length - 1);
    const a = Math.floor(f);
    const b = Math.min(stops.length - 1, a + 1);
    const k = f - a;
    const r = Math.round(stops[a][0] + (stops[b][0] - stops[a][0]) * k);
    const g = Math.round(stops[a][1] + (stops[b][1] - stops[a][1]) * k);
    const bl = Math.round(stops[a][2] + (stops[b][2] - stops[a][2]) * k);
    out.push(`rgb(${r},${g},${bl})`);
  }
  lutCache.set(key, out);
  return out;
}

/* ---------- Run-Length Color-Bucketed Canvas 2D ASCII Renderer ---------- */
export function renderAsciiGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cols: number,
  rows: number,
  bright: Float32Array,
  accentMask: Uint8Array | null,
  skin: MusePotSkin,
  ramp: string = MUSEPOT_RAMPS.stipple,
  clearBg = true,
) {
  const cfg = MUSEPOT_LUTS[skin];
  const lut = buildSkinLut(skin, 24);
  const lutN = lut.length;
  const rampN = ramp.length;
  const cellW = width / cols;
  const lineH = height / rows;
  const fontPx = Math.max(7, Math.min(cellW / 0.58, lineH * 1.04));

  if (clearBg) {
    ctx.fillStyle = cfg.bg;
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.clearRect(0, 0, width, height);
  }

  ctx.font = `600 ${fontPx.toFixed(2)}px ui-monospace,"SF Mono",Menlo,Consolas,monospace`;
  ctx.textBaseline = 'top';

  const ACCENT_BUCKET = lutN;
  for (let r = 0; r < rows; r++) {
    const y = r * lineH;
    let runBucket = -1;
    let runStart = 0;
    let runText = '';
    for (let c = 0; c <= cols; c++) {
      let bucket = -2;
      let ch = ' ';
      if (c < cols) {
        const idx = r * cols + c;
        const b = clamp01(bright[idx]);
        const ci = Math.min(rampN - 1, Math.floor(b * rampN));
        ch = ramp[ci];
        if (ci === 0) {
          bucket = -1;
        } else if (accentMask && accentMask[idx]) {
          bucket = ACCENT_BUCKET;
        } else {
          bucket = Math.min(lutN - 1, Math.floor(b * lutN));
        }
      }
      if (bucket !== runBucket) {
        if (runBucket >= 0 && runText) {
          ctx.fillStyle = runBucket === ACCENT_BUCKET ? cfg.scanAccent : lut[runBucket];
          ctx.fillText(runText, runStart * cellW, y);
        }
        runBucket = bucket;
        runStart = c;
        runText = ch;
      } else {
        runText += ch;
      }
    }
  }
}

/* ---------- Real Image / Poster Luminance Sampler (samplePhoto) ---------- */
export function sampleImageToLuminance(
  img: HTMLImageElement,
  cols: number,
  rows: number,
  invertForPaper = false,
): Float32Array | null {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  if (!iw || !ih || !cols || !rows) return null;
  try {
    const off = document.createElement('canvas');
    off.width = cols;
    off.height = rows;
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (!octx) return null;
    const targetAspect = (cols * 0.6) / rows;
    const srcAspect = iw / ih;
    let sw = iw;
    let sh = ih;
    let sx = 0;
    let sy = 0;
    if (srcAspect > targetAspect) {
      sw = ih * targetAspect;
      sx = (iw - sw) / 2;
    } else {
      sh = iw / targetAspect;
      sy = (ih - sh) / 2;
    }
    octx.drawImage(img, sx, sy, sw, sh, 0, 0, cols, rows);
    const data = octx.getImageData(0, 0, cols, rows).data;
    const lum = new Float32Array(cols * rows);
    for (let i = 0; i < cols * rows; i++) {
      const r = data[i * 4] / 255;
      const g = data[i * 4 + 1] / 255;
      const b = data[i * 4 + 2] / 255;
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      // On warm paper, dark pixels should carry denser ink; on darkroom, bright pixels glow gold
      lum[i] = invertForPaper ? 1 - y : y;
    }
    return lum;
  } catch {
    return null;
  }
}

/* ---------- Procedural Developing Field (Fallback when no reference image) ---------- */
export function fillDevelopingField(
  bright: Float32Array,
  accentMask: Uint8Array,
  cols: number,
  rows: number,
  t: number,
  progress: number, // 0..1
  refLum: Float32Array | null,
) {
  const scan = ((t * 0.34) % 1.26) - 0.13;
  const condense = clamp01((progress - 0.15) / 0.85);
  accentMask.fill(0);

  for (let r = 0; r < rows; r++) {
    const v = r / Math.max(1, rows - 1);
    const scanBand = Math.exp(-Math.pow(v - scan, 2) * 240);
    for (let c = 0; c < cols; c++) {
      const u = c / Math.max(1, cols - 1);
      const idx = r * cols + c;

      // Subtle thermal shimmer displacement
      const offC = Math.round(Math.sin(v * 18 - t * 2.5) * (1 - condense * 0.65) * 0.9);
      const sc = Math.max(0, Math.min(cols - 1, c + offC));
      const sidx = r * cols + sc;

      let base: number;
      if (refLum && refLum.length === cols * rows) {
        const noise = fbm(u * 3.8 + t * 0.22, v * 3.8 - t * 0.14, 2);
        // Reveal progressively from top & through stipple threshold
        const revealed = v <= progress * 1.12 ? 1 : 0.38;
        base = refLum[sidx] * (0.48 + 0.52 * condense) * revealed + noise * (1 - condense) * 0.26;
      } else {
        // Cinema silhouette + perspective tracks + drifting steam/grain (text-to-video fallback)
        const wx = fbm(u * 2.4 + t * 0.14, v * 2.4, 2);
        const n = fbm(u * 3.2 + wx * 1.4, v * 3.2 - t * 0.18, 3);
        const horizon = Math.exp(-Math.pow(v - 0.56, 2) * 32) * 0.44;
        const track = Math.exp(-Math.pow((u - 0.55) - (v - 0.56) * 0.72, 2) * 180) * (v > 0.52 ? 0.45 : 0);
        const head = Math.hypot((u - 0.34) * 4.6, (v - 0.36) * 3.2);
        const coat = Math.hypot((u - 0.34) * 3.2, (v - 0.72) * 1.55);
        const fig = head < 0.42 ? 0.88 : coat < 0.56 && v > 0.44 ? 0.78 : 0;
        base = n * 0.48 + horizon + track + fig * (0.45 + 0.55 * condense) - 0.06;
      }

      const val = clamp01(base + scanBand * 0.36);
      bright[idx] = val;
      if (scanBand > 0.66 && val > 0.24) accentMask[idx] = 1;
    }
  }
}

/* ---------- Progressive Video Chunk-Loading Curtain Field ---------- */
export function fillLoadingCurtainField(
  bright: Float32Array,
  accentMask: Uint8Array,
  cols: number,
  rows: number,
  t: number,
  progress: number | null, // 0..1 or null for indeterminate
) {
  const p = progress == null ? 0.18 + 0.64 * (0.5 + 0.5 * Math.sin(t * 1.15 - Math.PI / 2)) : clamp01(progress);
  const frontier = p;
  accentMask.fill(0);

  for (let r = 0; r < rows; r++) {
    const v = r / Math.max(1, rows - 1);
    const edgeGlow = Math.exp(-Math.pow(v - frontier, 2) * 280);
    for (let c = 0; c < cols; c++) {
      const u = c / Math.max(1, cols - 1);
      const idx = r * cols + c;
      const grain = fbm(u * 5.2 + t * 0.18, v * 4.6 - t * 0.12, 2);
      let b = v <= frontier ? 0.28 + grain * 0.52 : grain * 0.22;
      b = clamp01(b + edgeGlow * 0.42);
      bright[idx] = b;
      if (edgeGlow > 0.68) accentMask[idx] = 1;
    }
  }
}

/* ---------- Event-Driven Canvas 2D FX Overlay State ---------- */
export interface AsciiSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  life: number;
  maxLife: number;
  char: string;
  color: string;
  size: number;
}

export interface AsciiRipple {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  maxRadius: number;
  color: string;
}

export interface WireCurve {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cx1: number;
  cx2: number;
}

export interface WirePulse {
  segments: WireCurve[];
  age: number;
  maxAge: number;
  color: string;
}

export interface MusePotFxMetrics {
  fps: number;
  calcMs: number;
  activeCount: number;
}

export class MusePotFxController {
  sparks: AsciiSpark[] = [];
  ripples: AsciiRipple[] = [];
  pulses: WirePulse[] = [];

  private fpsEMA = 60;
  private frameEMA = 0.4;

  emitSpark(x: number, y: number, skin: MusePotSkin, count = 20) {
    const palette = MUSEPOT_LUTS[skin].sparkColors;
    const chars = MUSEPOT_RAMPS.particles;
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const sp = 42 + Math.random() * 125;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 28,
        gravity: 210,
        life: 0.55 + Math.random() * 0.25,
        maxLife: 0.78,
        char: chars[i % chars.length],
        color: palette[i % palette.length],
        size: 10 + (i % 3) * 2,
      });
    }
    if (this.sparks.length > 140) this.sparks.splice(0, this.sparks.length - 140);
  }


  emitScatter(x: number, y: number, skin: MusePotSkin, count = 10) {
    const palette =
      skin === 'darkroom'
        ? ['#3B8BFF', '#88837A', '#F0553A', '#EDE8DE']
        : ['#006FF0', '#7E7A72', '#C53924', '#16161A'];
    const chars = ['×', '+', '·', '.', '∘'];
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.6;
      const sp = 28 + Math.random() * 76;
      this.sparks.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 12,
        gravity: 48,
        life: 0.28 + Math.random() * 0.12,
        maxLife: 0.38,
        char: chars[i % chars.length],
        color: palette[i % palette.length],
        size: 10 + (i % 2) * 2,
      });
    }
    if (this.sparks.length > 140) this.sparks.splice(0, this.sparks.length - 140);
  }

  emitRipple(x: number, y: number, skin: MusePotSkin, maxRadius = 64) {
    this.ripples.push({
      x,
      y,
      age: 0,
      maxAge: 0.52,
      maxRadius,
      color: MUSEPOT_LUTS[skin].rippleColor,
    });
    if (this.ripples.length > 6) this.ripples.shift();
  }

  emitWirePulse(segments: WireCurve[], skin: MusePotSkin) {
    this.pulses.push({
      segments,
      age: 0,
      maxAge: 0.85,
      color: MUSEPOT_LUTS[skin].wireGlyphColor,
    });
    if (this.pulses.length > 8) this.pulses.shift();
  }

  hasTransient(): boolean {
    return this.sparks.length > 0 || this.ripples.length > 0 || this.pulses.length > 0;
  }

  stepAndDraw(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    dt: number,
    skin: MusePotSkin,
  ): MusePotFxMetrics {
    const t0 = performance.now();
    if (dt > 0 && dt < 0.5) {
      this.fpsEMA = 1000 / ((1000 / this.fpsEMA) * 0.9 + dt * 1000 * 0.1);
    }

    ctx.clearRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 1. Expanding ASCII dot-ring ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.age += dt;
      if (rp.age >= rp.maxAge) {
        this.ripples.splice(i, 1);
        continue;
      }
      const p = rp.age / rp.maxAge;
      const ease = 1 - Math.pow(1 - p, 2.4);
      const radius = 10 + ease * rp.maxRadius;
      const alpha = (1 - p) * 0.85;
      const dots = 16;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = rp.color;
      ctx.font = '600 10px ui-monospace,"SF Mono",Menlo,monospace';
      for (let k = 0; k < dots; k++) {
        const ang = (Math.PI * 2 * k) / dots + p * 0.4;
        const gx = rp.x + Math.cos(ang) * radius;
        const gy = rp.y + Math.sin(ang) * radius;
        ctx.fillText(k % 2 === 0 ? '·' : ':', gx, gy);
      }
      ctx.restore();
    }

    // 2. Bezier wire ASCII glyph pulses
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const pl = this.pulses[i];
      pl.age += dt;
      if (pl.age >= pl.maxAge) {
        this.pulses.splice(i, 1);
        continue;
      }
      const baseT = pl.age / pl.maxAge;
      const wireGlyphs = ['✦', '»', '›', '·'];
      ctx.save();
      ctx.fillStyle = pl.color;
      ctx.font = '700 12px ui-monospace,"SF Mono",Menlo,monospace';
      for (let g = 0; g < wireGlyphs.length; g++) {
        const t = baseT - g * 0.055;
        if (t < 0 || t > 1) continue;
        const pos = t * pl.segments.length;
        const index = Math.min(Math.floor(pos), pl.segments.length - 1);
        const {x1,y1,x2,y2,cx1,cx2} = pl.segments[index];
        const u = pos - index;
        const inv = 1 - u;
        const bx = inv * inv * inv * x1 + 3 * inv * inv * u * cx1 + 3 * inv * u * u * cx2 + u * u * u * x2;
        const by = inv * inv * inv * y1 + 3 * inv * inv * u * y1 + 3 * inv * u * u * y2 + u * u * u * y2;
        ctx.globalAlpha = Math.sin(t * Math.PI) * (1 - g * 0.2);
        ctx.fillText(x2 < x1 ? ['✦', '«', '‹', '·'][g] : wireGlyphs[g], bx, by);
      }
      ctx.restore();
    }

    // 3. ASCII sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= dt;
      if (sp.life <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      sp.vy += sp.gravity * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= Math.pow(0.25, dt);
      const alpha = clamp01(sp.life / (sp.maxLife * 0.65));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sp.color;
      ctx.font = `700 ${sp.size}px ui-monospace,"SF Mono",Menlo,monospace`;
      ctx.fillText(sp.char, sp.x, sp.y);
      ctx.restore();
    }

    const cost = performance.now() - t0;
    this.frameEMA = this.frameEMA * 0.85 + cost * 0.15;

    return {
      fps: Math.round(this.fpsEMA),
      calcMs: Number(this.frameEMA.toFixed(2)),
      activeCount: this.sparks.length + this.ripples.length + this.pulses.length,
    };
  }
}

/* =========================================================================
   MUSEPOT PIXEL NOISE DOT-GRID BACKGROUND ENGINE (Zero external dependencies)
   - Deterministic world-grid hash noise (no shimmer on pan/zoom)
   - Offscreen static dot cache + dirty-rect partial redraws (< 0.5ms desktop)
   - Desktop (mouse/pen): local stepped pixel spotlight with idle fade-out
   - Mobile (touch): expanding pixel dot-grid ripple rings from touch origin
   - Zero idle rAF when settled; honors busy pause & prefers-reduced-motion
   ========================================================================= */
export type MusePotDotGridVariant = 'canvas' | 'home' | 'page';
export type MusePotDotGridMode = 'idle' | 'hover' | 'ripple' | 'static' | 'reduced';

interface DotGridPalette {
  /** 'spotlight' = circular multi-tier glow (canvas/home); 'draft' = diamond crosshair whisper (content pages) */
  style: 'spotlight' | 'draft';
  /** 4 stepped static base-dot shades (dark -> subtle -> bright -> sparse accent speck) */
  base: readonly [string, string, string, string];
  /** Tier 1 outer stepped pixel (spotlight: 2x2; draft: 1x1) */
  tier1: string;
  /** Tier 2 mid stepped pixel (spotlight: 2x2 core + 4x4 halo; draft: 2x2) */
  tier2Core: string;
  tier2Halo: string;
  /** Tier 3 peak stepped pixel (spotlight: 3x3 core + 5x5 halo; draft: 3x3 1px + crosshair) */
  tier3Core: string;
  tier3Halo: string;
  /** Interaction radius (px; Manhattan units for 'draft') */
  hoverRadius: number;
  rippleMaxRadius: number;
}

export const DOT_GRID_PALETTES: Record<MusePotDotGridVariant, Record<MusePotSkin, DotGridPalette>> = {
  canvas: {
    darkroom: {
      style: 'spotlight',
      base: [
        'rgba(237, 232, 222, 0.09)',
        'rgba(237, 232, 222, 0.17)',
        'rgba(237, 232, 222, 0.26)',
        'rgba(59, 139, 255, 0.40)',
      ],
      tier1: 'rgba(59, 139, 255, 0.55)',
      tier2Core: '#3B8BFF',
      tier2Halo: 'rgba(59, 139, 255, 0.18)',
      tier3Core: '#EDE8DE',
      tier3Halo: 'rgba(240, 85, 58, 0.20)',
      hoverRadius: 148,
      rippleMaxRadius: 160,
    },
    paper: {
      style: 'spotlight',
      base: [
        'rgba(22, 22, 26, 0.12)',
        'rgba(22, 22, 26, 0.21)',
        'rgba(22, 22, 26, 0.31)',
        'rgba(0, 111, 240, 0.40)',
      ],
      tier1: 'rgba(0, 111, 240, 0.55)',
      tier2Core: '#006FF0',
      tier2Halo: 'rgba(0, 111, 240, 0.16)',
      tier3Core: '#16161A',
      tier3Halo: 'rgba(197, 57, 36, 0.18)',
      hoverRadius: 148,
      rippleMaxRadius: 160,
    },
  },
  home: {
    darkroom: {
      style: 'spotlight',
      base: [
        'rgba(237, 232, 222, 0.055)',
        'rgba(237, 232, 222, 0.105)',
        'rgba(237, 232, 222, 0.155)',
        'rgba(59, 139, 255, 0.26)',
      ],
      tier1: 'rgba(59, 139, 255, 0.50)',
      tier2Core: '#3B8BFF',
      tier2Halo: 'rgba(59, 139, 255, 0.18)',
      tier3Core: '#F0553A',
      tier3Halo: 'rgba(240, 85, 58, 0.20)',
      hoverRadius: 164,
      rippleMaxRadius: 172,
    },
    paper: {
      style: 'spotlight',
      base: [
        'rgba(22, 22, 26, 0.06)',
        'rgba(22, 22, 26, 0.11)',
        'rgba(22, 22, 26, 0.17)',
        'rgba(0, 111, 240, 0.24)',
      ],
      tier1: 'rgba(0, 111, 240, 0.42)',
      tier2Core: '#006FF0',
      tier2Halo: 'rgba(0, 111, 240, 0.15)',
      tier3Core: '#C53924',
      tier3Halo: 'rgba(197, 57, 36, 0.18)',
      hoverRadius: 164,
      rippleMaxRadius: 172,
    },
  },
  page: {
    darkroom: {
      style: 'draft',
      base: [
        'rgba(237, 232, 222, 0.042)',
        'rgba(237, 232, 222, 0.078)',
        'rgba(237, 232, 222, 0.118)',
        'rgba(237, 232, 222, 0.165)',
      ],
      tier1: 'rgba(237, 232, 222, 0.26)',
      tier2Core: 'rgba(136, 174, 230, 0.36)',
      tier2Halo: 'transparent',
      tier3Core: 'rgba(237, 232, 222, 0.50)',
      tier3Halo: 'transparent',
      hoverRadius: 176,
      rippleMaxRadius: 184,
    },
    paper: {
      style: 'draft',
      base: [
        'rgba(22, 22, 26, 0.048)',
        'rgba(22, 22, 26, 0.088)',
        'rgba(22, 22, 26, 0.132)',
        'rgba(22, 22, 26, 0.180)',
      ],
      tier1: 'rgba(22, 22, 26, 0.26)',
      tier2Core: 'rgba(38, 102, 192, 0.32)',
      tier2Halo: 'transparent',
      tier3Core: 'rgba(22, 22, 26, 0.46)',
      tier3Halo: 'transparent',
      hoverRadius: 176,
      rippleMaxRadius: 184,
    },
  },
};

/** Deterministic integer grid-cell hash in [0, 1) — stable across negative coords & pan */
export function hashGridCell(gx: number, gy: number): number {
  let h = (Math.imul(gx | 0, 374761393) + Math.imul(gy | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

interface GridRipple {
  x: number;
  y: number;
  age: number;
  duration: number;
  maxRadius: number;
  band: number;
}

interface DirtyRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DotGridFrameStats {
  mode: MusePotDotGridMode;
  active: boolean;
  spacing: number;
  activeDots: number;
  calcMs: number;
}

export class MusePotDotGridEngine {
  private offCanvas: HTMLCanvasElement | null = null;
  private offCtx: CanvasRenderingContext2D | null = null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private skin: MusePotSkin = 'darkroom';
  private variant: MusePotDotGridVariant = 'canvas';
  private originX = 0;
  private originY = 0;
  private spacing = 24;
  private staticDirty = true;

  // Hover state (desktop mouse / pen)
  private hoverTargetX = -9999;
  private hoverTargetY = -9999;
  private hoverX = -9999;
  private hoverY = -9999;
  private hoverActive = false;
  private hoverEnergy = 0;
  private hoverIdleSec = 0;

  // Touch ripple rings (mobile)
  private ripples: GridRipple[] = [];

  // Previous dirty region in CSS pixels for fast offscreen restore
  private prevDirty: DirtyRect | null = null;
  private calcEMA = 0;

  public configure(opts: {
    width: number;
    height: number;
    dpr: number;
    skin: MusePotSkin;
    variant: MusePotDotGridVariant;
    originX: number;
    originY: number;
    spacing: number;
  }): boolean {
    const dpr = Math.min(opts.dpr || 1, 1.5);
    const w = Math.max(1, Math.round(opts.width));
    const h = Math.max(1, Math.round(opts.height));
    const sp = Math.max(16, Math.min(48, Math.round(opts.spacing)));
    const ox = Math.round(opts.originX * 2) / 2;
    const oy = Math.round(opts.originY * 2) / 2;

    const changed =
      w !== this.width ||
      h !== this.height ||
      dpr !== this.dpr ||
      opts.skin !== this.skin ||
      opts.variant !== this.variant ||
      ox !== this.originX ||
      oy !== this.originY ||
      sp !== this.spacing;

    if (!changed) return false;

    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.skin = opts.skin;
    this.variant = opts.variant;
    this.originX = ox;
    this.originY = oy;
    this.spacing = sp;
    this.staticDirty = true;
    this.prevDirty = null;
    return true;
  }

  public setPointer(x: number, y: number): void {
    if (this.hoverEnergy <= 0.01) {
      this.hoverX = x;
      this.hoverY = y;
    }
    this.hoverTargetX = x;
    this.hoverTargetY = y;
    this.hoverActive = true;
    this.hoverIdleSec = 0;
  }

  public leavePointer(): void {
    this.hoverActive = false;
  }

  public pauseHover(): void {
    this.hoverActive = false;
  }

  public triggerRipple(x: number, y: number): void {
    const pal = DOT_GRID_PALETTES[this.variant][this.skin];
    if (this.ripples.length >= 3) this.ripples.shift();
    this.ripples.push({
      x,
      y,
      age: 0,
      duration: pal.style === 'draft' ? 0.62 : 0.58,
      maxRadius: pal.rippleMaxRadius,
      band: pal.style === 'draft' ? 68 : 66,
    });
  }

  public clearTransient(): void {
    this.hoverActive = false;
    this.hoverEnergy = 0;
    this.ripples.length = 0;
  }

  public isAnimating(): boolean {
    return this.hoverActive || this.hoverEnergy > 0.015 || this.ripples.length > 0;
  }

  public getMode(reduced: boolean): MusePotDotGridMode {
    if (reduced) return 'reduced';
    if (this.ripples.length > 0) return 'ripple';
    if (this.hoverActive || this.hoverEnergy > 0.015) return 'hover';
    return 'idle';
  }

  private ensureOffscreen(): CanvasRenderingContext2D | null {
    if (typeof document === 'undefined') return null;
    if (!this.offCanvas) {
      this.offCanvas = document.createElement('canvas');
      this.offCtx = this.offCanvas.getContext('2d');
    }
    const pw = Math.max(1, Math.round(this.width * this.dpr));
    const ph = Math.max(1, Math.round(this.height * this.dpr));
    if (this.offCanvas.width !== pw || this.offCanvas.height !== ph) {
      this.offCanvas.width = pw;
      this.offCanvas.height = ph;
      this.staticDirty = true;
    }
    return this.offCtx;
  }

  private rebuildStaticLayer(): void {
    const octx = this.ensureOffscreen();
    if (!octx) return;

    const { width, height, dpr, spacing, originX, originY } = this;
    const pal = DOT_GRID_PALETTES[this.variant][this.skin];

    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    octx.clearRect(0, 0, width, height);

    const startGx = Math.floor(-originX / spacing) - 1;
    const endGx = Math.ceil((width - originX) / spacing) + 1;
    const startGy = Math.floor(-originY / spacing) - 1;
    const endGy = Math.ceil((height - originY) / spacing) + 1;

    // Bucket coordinates into 4 deterministic noise tiers to minimize fillStyle switches
    const b0: number[] = [];
    const b1: number[] = [];
    const b2: number[] = [];
    const b3: number[] = [];

    for (let gy = startGy; gy <= endGy; gy++) {
      const py = Math.round(originY + gy * spacing);
      if (py < -1 || py > height + 1) continue;
      for (let gx = startGx; gx <= endGx; gx++) {
        const px = Math.round(originX + gx * spacing);
        if (px < -1 || px > width + 1) continue;
        const n = hashGridCell(gx, gy);
        if (n < 0.45) b0.push(px, py);
        else if (n < 0.82) b1.push(px, py);
        else if (n < 0.97) b2.push(px, py);
        else b3.push(px, py);
      }
    }

    const buckets = [b0, b1, b2, b3];
    for (let i = 0; i < 4; i++) {
      const coords = buckets[i];
      if (!coords.length) continue;
      octx.fillStyle = pal.base[i];
      for (let j = 0; j < coords.length; j += 2) {
        octx.fillRect(coords[j], coords[j + 1], 1, 1);
      }
    }
    this.staticDirty = false;
  }

  public drawStaticOnly(ctx: CanvasRenderingContext2D, reduced: boolean): DotGridFrameStats {
    const t0 = performance.now();
    const needsFullCopy = this.staticDirty || this.prevDirty !== null;
    if (this.staticDirty) this.rebuildStaticLayer();
    if (needsFullCopy && this.offCanvas) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.offCanvas.width, this.offCanvas.height);
      ctx.drawImage(this.offCanvas, 0, 0);
      this.prevDirty = null;
    }
    return {
      mode: reduced ? 'reduced' : 'idle',
      active: false,
      spacing: this.spacing,
      activeDots: 0,
      calcMs: Number((performance.now() - t0).toFixed(2)),
    };
  }

  public stepAndDraw(
    ctx: CanvasRenderingContext2D,
    dt: number,
    busy: boolean,
    reduced: boolean,
  ): DotGridFrameStats {
    const t0 = performance.now();
    if (reduced) {
      this.clearTransient();
      return this.drawStaticOnly(ctx, true);
    }

    const pal = DOT_GRID_PALETTES[this.variant][this.skin];
    const { width, height, dpr, spacing, originX, originY } = this;

    // 1. Update hover physics (desktop)
    if (busy) {
      this.hoverActive = false;
    }
    if (this.hoverActive) {
      this.hoverIdleSec += dt;
      if (this.hoverIdleSec > 0.24) {
        this.hoverActive = false;
      }
    }
    const targetEnergy = this.hoverActive ? 1 : 0;
    const rate = targetEnergy > this.hoverEnergy ? 16 : 6.5;
    this.hoverEnergy += (targetEnergy - this.hoverEnergy) * Math.min(1, dt * rate);
    if (this.hoverEnergy < 0.015 && !this.hoverActive) this.hoverEnergy = 0;

    if (this.hoverEnergy > 0) {
      const follow = Math.min(1, dt * 18);
      this.hoverX += (this.hoverTargetX - this.hoverX) * follow;
      this.hoverY += (this.hoverTargetY - this.hoverY) * follow;
    }

    // 2. Update touch ripples (mobile)
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.age += dt;
      if (rp.age >= rp.duration) {
        this.ripples.splice(i, 1);
      }
    }

    // 3. Ensure static layer exists & restore previous dirty region (or full blit on resize/pan)
    const rebuilt = this.staticDirty;
    if (rebuilt) this.rebuildStaticLayer();
    if (!this.offCanvas) {
      return { mode: 'idle', active: false, spacing, activeDots: 0, calcMs: 0 };
    }

    if (rebuilt) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.offCanvas.width, this.offCanvas.height);
      ctx.drawImage(this.offCanvas, 0, 0);
      this.prevDirty = null;
    } else if (this.prevDirty) {
      const d = this.prevDirty;
      const sx = Math.max(0, Math.floor(d.x * dpr));
      const sy = Math.max(0, Math.floor(d.y * dpr));
      const ex = Math.min(this.offCanvas.width, Math.ceil((d.x + d.w) * dpr));
      const ey = Math.min(this.offCanvas.height, Math.ceil((d.y + d.h) * dpr));
      const sw = ex - sx;
      const sh = ey - sy;
      if (sw > 0 && sh > 0) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(sx, sy, sw, sh);
        ctx.drawImage(this.offCanvas, sx, sy, sw, sh, sx, sy, sw, sh);
      }
      this.prevDirty = null;
    }

    const hasHover = this.hoverEnergy > 0.015;
    const hasRipples = this.ripples.length > 0;
    if (!hasHover && !hasRipples) {
      return {
        mode: 'idle',
        active: false,
        spacing,
        activeDots: 0,
        calcMs: Number((performance.now() - t0).toFixed(2)),
      };
    }

    // 4. Compute tight combined bounding box for active effects
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    const pad = 8;

    if (hasHover) {
      const r = pal.hoverRadius;
      minX = Math.min(minX, this.hoverX - r - pad);
      minY = Math.min(minY, this.hoverY - r - pad);
      maxX = Math.max(maxX, this.hoverX + r + pad);
      maxY = Math.max(maxY, this.hoverY + r + pad);
    }
    const rippleRings: { x: number; y: number; radius: number; halfBand: number; amp: number }[] = [];
    for (const rp of this.ripples) {
      const p = rp.age / rp.duration;
      const ease = 1 - Math.pow(1 - p, 2.0);
      const radius = 8 + ease * rp.maxRadius;
      const amp = Math.sin(Math.min(1, p * 5) * Math.PI * 0.5) * Math.pow(1 - p, 1.05);
      const halfBand = rp.band * 0.5;
      rippleRings.push({ x: rp.x, y: rp.y, radius, halfBand, amp });
      const reach = radius + halfBand + pad;
      minX = Math.min(minX, rp.x - reach);
      minY = Math.min(minY, rp.y - reach);
      maxX = Math.max(maxX, rp.x + reach);
      maxY = Math.max(maxY, rp.y + reach);
    }

    minX = Math.max(0, Math.floor(minX));
    minY = Math.max(0, Math.floor(minY));
    maxX = Math.min(width, Math.ceil(maxX));
    maxY = Math.min(height, Math.ceil(maxY));

    if (maxX <= minX || maxY <= minY) {
      return {
        mode: this.getMode(false),
        active: this.isAnimating(),
        spacing,
        activeDots: 0,
        calcMs: Number((performance.now() - t0).toFixed(2)),
      };
    }

    // 5. Evaluate only grid points inside the tight bounding box & bucket into 3 stepped pixel tiers
    const startGx = Math.floor((minX - originX) / spacing);
    const endGx = Math.ceil((maxX - originX) / spacing);
    const startGy = Math.floor((minY - originY) / spacing);
    const endGy = Math.ceil((maxY - originY) / spacing);

    const isDraft = pal.style === 'draft';
    const t1: number[] = [];
    const t2: number[] = [];
    const t3: number[] = [];
    const hoverR = pal.hoverRadius;
    const hoverR2 = hoverR * hoverR;
    const minLevel = isDraft ? 0.12 : 0.14;
    const t2Thresh = isDraft ? 0.34 : 0.40;
    const t3Thresh = isDraft ? 0.68 : 0.72;

    for (let gy = startGy; gy <= endGy; gy++) {
      const py = Math.round(originY + gy * spacing);
      if (py < minY - 4 || py > maxY + 4) continue;
      for (let gx = startGx; gx <= endGx; gx++) {
        const px = Math.round(originX + gx * spacing);
        if (px < minX - 4 || px > maxX + 4) continue;

        let intensity = 0;
        if (hasHover) {
          const dx = px - this.hoverX;
          const dy = py - this.hoverY;
          if (isDraft) {
            const manhattan = Math.abs(dx) + Math.abs(dy);
            if (manhattan < hoverR) {
              const norm = 1 - manhattan / hoverR;
              const v = norm * norm * (3 - 2 * norm) * this.hoverEnergy;
              if (v > intensity) intensity = v;
            }
          } else {
            const d2 = dx * dx + dy * dy;
            if (d2 < hoverR2) {
              const norm = 1 - Math.sqrt(d2) / hoverR;
              const v = norm * norm * (3 - 2 * norm) * this.hoverEnergy;
              if (v > intensity) intensity = v;
            }
          }
        }

        if (hasRipples) {
          for (let k = 0; k < rippleRings.length; k++) {
            const rg = rippleRings[k];
            const dx = px - rg.x;
            const dy = py - rg.y;
            const dist = isDraft ? Math.abs(dx) + Math.abs(dy) : Math.sqrt(dx * dx + dy * dy);
            const delta = Math.abs(dist - rg.radius);
            if (delta < rg.halfBand) {
              const ringNorm = 1 - delta / rg.halfBand;
              const v = ringNorm * ringNorm * rg.amp;
              if (v > intensity) intensity = v;
            }
          }
        }

        if (intensity < minLevel) continue;
        // Subtle deterministic grain modulation (+/- 10%) for organic pixel-noise texture
        const grain = 0.90 + hashGridCell(gx, gy) * 0.20;
        const level = intensity * grain;
        if (level >= t3Thresh) t3.push(px, py);
        else if (level >= t2Thresh) t2.push(px, py);
        else if (level >= minLevel) t1.push(px, py);
      }
    }

    // 6. Batch-draw stepped crisp square pixels (zero blur, zero anti-aliased gradients)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (isDraft) {
      if (t1.length) {
        ctx.fillStyle = pal.tier1;
        for (let i = 0; i < t1.length; i += 2) {
          ctx.fillRect(t1[i], t1[i + 1], 1, 1);
        }
      }
      if (t2.length) {
        ctx.fillStyle = pal.tier2Core;
        for (let i = 0; i < t2.length; i += 2) {
          ctx.fillRect(t2[i], t2[i + 1], 2, 2);
        }
      }
      if (t3.length) {
        ctx.fillStyle = pal.tier3Core;
        for (let i = 0; i < t3.length; i += 2) {
          const x = t3[i];
          const y = t3[i + 1];
          // Crisp 3x3 1px drafting crosshair (+) — distinct from canvas/home solid blocks
          ctx.fillRect(x - 1, y, 3, 1);
          ctx.fillRect(x, y - 1, 1, 3);
        }
      }
    } else {
      if (t1.length) {
        ctx.fillStyle = pal.tier1;
        for (let i = 0; i < t1.length; i += 2) {
          ctx.fillRect(t1[i], t1[i + 1], 2, 2);
        }
      }
      if (t2.length) {
        ctx.fillStyle = pal.tier2Halo;
        for (let i = 0; i < t2.length; i += 2) {
          ctx.fillRect(t2[i] - 1, t2[i + 1] - 1, 4, 4);
        }
        ctx.fillStyle = pal.tier2Core;
        for (let i = 0; i < t2.length; i += 2) {
          ctx.fillRect(t2[i], t2[i + 1], 2, 2);
        }
      }
      if (t3.length) {
        ctx.fillStyle = pal.tier3Halo;
        for (let i = 0; i < t3.length; i += 2) {
          ctx.fillRect(t3[i] - 2, t3[i + 1] - 2, 5, 5);
        }
        ctx.fillStyle = pal.tier3Core;
        for (let i = 0; i < t3.length; i += 2) {
          ctx.fillRect(t3[i] - 1, t3[i + 1] - 1, 3, 3);
        }
      }
    }

    const activeDots = (t1.length + t2.length + t3.length) >> 1;
    if (activeDots > 0) {
      this.prevDirty = {
        x: Math.max(0, minX - 4),
        y: Math.max(0, minY - 4),
        w: Math.min(width, maxX + 4) - Math.max(0, minX - 4),
        h: Math.min(height, maxY + 4) - Math.max(0, minY - 4),
      };
    }

    const cost = performance.now() - t0;
    this.calcEMA = this.calcEMA * 0.8 + cost * 0.2;

    return {
      mode: this.getMode(false),
      active: this.isAnimating(),
      spacing,
      activeDots,
      calcMs: Number(this.calcEMA.toFixed(2)),
    };
  }
}
