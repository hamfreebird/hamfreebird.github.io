/* =========================================================
   fractal.js · 数学艺术几何引擎（零依赖）
   母题：递归路径（Heighway 龙曲线 / H 树）+ 科赫雪花
   职责：
     1. 点集生成（龙曲线、H 树、科赫雪花）
     2. 分类文章封面 / 局部装饰 SVG（线稿 + 靛蓝→青渐变面）
     3. 首屏「分形星系」画布：持续旋转 + 交互驱动递归层级
   ========================================================= */

export const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r2 = (n) => Math.round(n * 100) / 100;
let uid = 0;

/* ---------------- 分形点集 ---------------- */

// Heighway 龙曲线：转折序列 S(n+1) = S(n) + [1] + negate(reverse(S(n)))
const dragonCache = new Map();
export function dragonPoints(level) {
  const lv = clamp(Math.round(level), 0, 7);
  if (dragonCache.has(lv)) return dragonCache.get(lv);
  let turns = [];
  for (let i = 0; i < lv; i++) {
    const prev = turns;
    turns = [...prev, 1, ...prev.slice().reverse().map((t) => -t)];
  }
  let x = 0, y = 0, a = 0;
  const pts = [[0, 0]];
  for (const t of turns) {
    x += Math.cos(a);
    y += Math.sin(a);
    pts.push([x, y]);
    a += (t * Math.PI) / 2;
  }
  dragonCache.set(lv, pts);
  return pts;
}

// 科赫雪花：等边三角形三边逐级外凸细分
const kochCache = new Map();
export function kochPoints(level) {
  const lv = clamp(Math.round(level), 0, 4);
  if (kochCache.has(lv)) return kochCache.get(lv);
  let pts = [[0, 0], [1, 0], [0.5, Math.sqrt(3) / 2]];
  for (let it = 0; it < lv; it++) {
    const next = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % n];
      const dx = (x2 - x1) / 3, dy = (y2 - y1) / 3;
      const ax = x1 + dx, ay = y1 + dy;
      const bx = x1 + 2 * dx, by = y1 + 2 * dy;
      // 外凸顶点 = 把三等分向量旋转 -60°
      const tx = dx * 0.5 + dy * (Math.sqrt(3) / 2);
      const ty = -dx * (Math.sqrt(3) / 2) + dy * 0.5;
      next.push([x1, y1], [ax, ay], [ax + tx, ay + ty], [bx, by]);
    }
    pts = next;
  }
  kochCache.set(lv, pts);
  return pts;
}

// H 树：中心线段两端递归生成垂直半长子线段
export function hTreeSegs(level) {
  const segs = [];
  const rec = (cx, cy, len, ang, lv) => {
    if (lv <= 0) return;
    const dx = (Math.cos(ang) * len) / 2;
    const dy = (Math.sin(ang) * len) / 2;
    segs.push([cx - dx, cy - dy, cx + dx, cy + dy]);
    if (lv > 1) {
      const nl = len / Math.SQRT2;
      rec(cx - dx, cy - dy, nl, ang + Math.PI / 2, lv - 1);
      rec(cx + dx, cy + dy, nl, ang + Math.PI / 2, lv - 1);
    }
  };
  rec(0, 0, 1.4, 0, Math.max(1, Math.min(8, Math.round(level))));
  return segs;
}

/* ---------------- 坐标归一化 ---------------- */

export function fitPoints(pts, cx = 0, cy = 0, half = 1) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const s = (half * 2) / span;
  const ox = (minX + maxX) / 2, oy = (minY + maxY) / 2;
  return pts.map(([x, y]) => [cx + (x - ox) * s, cy + (y - oy) * s]);
}

function fitSegs(segs, cx, cy, half) {
  const flat = [];
  for (const [x1, y1, x2, y2] of segs) flat.push([x1, y1], [x2, y2]);
  const fitted = fitPoints(flat, cx, cy, half);
  const out = [];
  for (let i = 0; i < fitted.length; i += 2) {
    out.push([fitted[i][0], fitted[i][1], fitted[i + 1][0], fitted[i + 1][1]]);
  }
  return out;
}

const polyD = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${r2(x)} ${r2(y)}`).join('') + 'Z';
const lineD = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${r2(x)} ${r2(y)}`).join('');
const segsD = (segs) => segs.map(([x1, y1, x2, y2]) => `M${r2(x1)} ${r2(y1)}L${r2(x2)} ${r2(y2)}`).join('');

// 端点只出现一次的线段端点（H 树的叶节点）
function leafPoints(segs) {
  const count = new Map();
  const key = (x, y) => `${Math.round(x * 10)},${Math.round(y * 10)}`;
  for (const [x1, y1, x2, y2] of segs) {
    for (const [x, y] of [[x1, y1], [x2, y2]]) {
      const k = key(x, y);
      count.set(k, (count.get(k) || 0) + 1);
    }
  }
  const leaves = [];
  for (const [x1, y1, x2, y2] of segs) {
    for (const [x, y] of [[x1, y1], [x2, y2]]) {
      if ((count.get(key(x, y)) || 0) === 1) leaves.push([x, y]);
    }
  }
  return leaves;
}

/* ---------------- 分类封面 SVG ---------------- */

export const COVER_KINDS = ['dawn', 'night', 'code', 'autumn', 'default'];

const COVER_META = {
  dawn: { code: 'FIG. 01', name: 'H-TREE / GROWTH', slug: 'htree', level: 4 },
  night: { code: 'FIG. 02', name: 'DRAGON CURVE', slug: 'dragon', level: 5 },
  code: { code: 'FIG. 03', name: 'H-TREE / GRID', slug: 'htreeGrid', level: 5 },
  autumn: { code: 'FIG. 04', name: 'KOCH SNOWFLAKE', slug: 'koch', level: 3 },
  default: { code: 'FIG. 00', name: 'RECURSION', slug: 'dragonAlt', level: 4 }
};

const svgText = (text, x, y, anchor = 'start') =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12" letter-spacing="1.6" fill="currentColor" fill-opacity=".62">${text}</text>`;

function diamondPath(x, y, r) {
  return `M${r2(x)} ${r2(y - r)}L${r2(x + r)} ${r2(y)}L${r2(x)} ${r2(y + r)}L${r2(x - r)} ${r2(y)}Z`;
}

export function coverSVG(kind = 'default') {
  const meta = COVER_META[kind] || COVER_META.default;
  const id = `fg${++uid}`;
  const half = 132;
  const cx = 400, cy = 200;
  const lv = meta.level;
  let base = '';
  let detail = '';

  if (meta.slug === 'htree' || meta.slug === 'htreeGrid') {
    const gridVariant = meta.slug === 'htreeGrid';
    const sBase = fitSegs(hTreeSegs(lv), cx, cy, half);
    const sNext = fitSegs(hTreeSegs(lv + 1), cx, cy, half);
    const leavesBase = leafPoints(sBase);
    const leavesNext = leafPoints(sNext);
    const leafSize = gridVariant ? 5.5 : 8.5;
    base = `
      <path d="${segsD(sBase)}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square"/>
      <g fill="url(#${id}g)">
        ${leavesBase.map(([x, y]) => `<path d="${diamondPath(x, y, leafSize)}"/>`).join('')}
      </g>
      ${gridVariant ? `<rect x="${cx - half}" y="${cy - half}" width="${half * 2}" height="${half * 2}" transform="rotate(45 ${cx} ${cy})" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1" stroke-dasharray="3 6"/>` : ''}
      <path d="${diamondPath(cx, cy, 11)}" fill="url(#${id}g)"/>`;
    detail = `
      <path d="${segsD(sNext)}" fill="none" stroke="currentColor" stroke-width="1.1" stroke-opacity=".85" stroke-linecap="square"/>
      <g fill="url(#${id}g)" fill-opacity=".85">
        ${leavesNext.map(([x, y]) => `<rect x="${r2(x - 2.6)}" y="${r2(y - 2.6)}" width="5.2" height="5.2"/>`).join('')}
      </g>`;
  } else if (meta.slug === 'koch') {
    const outer = fitPoints(kochPoints(lv), cx, cy, half);
    const inner = fitPoints(kochPoints(Math.max(1, lv - 1)), cx, cy, half * 0.94);
    const next = fitPoints(kochPoints(lv + 1), cx, cy, half);
    const tri = fitPoints(kochPoints(1), cx, cy, half * 0.52);
    base = `
      <path d="${polyD(inner)}" fill="url(#${id}f)" stroke="none"/>
      <path d="${polyD(outer)}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="miter"/>
      <path d="${polyD(tri)}" fill="none" stroke="currentColor" stroke-opacity=".6" stroke-width="1.2"/>
      <path d="${diamondPath(cx, cy, 12)}" fill="url(#${id}g)"/>`;
    detail = `
      <path d="${polyD(next)}" fill="none" stroke="currentColor" stroke-width="1.1" stroke-opacity=".9" stroke-linejoin="miter"/>
      <circle cx="${cx}" cy="${cy}" r="${half * 0.46}" fill="none" stroke="currentColor" stroke-opacity=".4" stroke-width="1" stroke-dasharray="2 6"/>`;
  } else {
    const pts = fitPoints(dragonPoints(lv), cx, cy, half);
    const next = fitPoints(dragonPoints(lv + 1), cx, cy, half);
    const rot = meta.slug === 'dragonAlt' ? 24 : -18;
    const nodes = pts.filter((_, i) => i % 4 === 0);
    const nodesNext = next.filter((_, i) => i % 8 === 0);
    base = `
      <g transform="rotate(${rot} ${cx} ${cy})">
        <path d="${polyD(pts)}" fill="url(#${id}f)" stroke="none" opacity=".8"/>
        <path d="${lineD(pts)}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="miter" stroke-linecap="square"/>
        <g fill="url(#${id}g)">
          ${nodes.map(([x, y]) => `<path d="${diamondPath(x, y, 7)}"/>`).join('')}
        </g>
        <path d="${diamondPath(cx, cy, 11)}" fill="url(#${id}g)"/>
      </g>`;
    detail = `
      <g transform="rotate(${rot} ${cx} ${cy})">
        <path d="${lineD(next)}" fill="none" stroke="currentColor" stroke-width="1.1" stroke-opacity=".9" stroke-linejoin="miter"/>
        <g fill="url(#${id}g)" fill-opacity=".9">
          ${nodesNext.map(([x, y]) => `<rect x="${r2(x - 2.8)}" y="${r2(y - 2.8)}" width="5.6" height="5.6"/>`).join('')}
        </g>
      </g>`;
  }

  const defs = `<defs>
    <linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#5e72e4"/><stop offset=".52" stop-color="#7a88f2"/><stop offset="1" stop-color="#11b8d4"/>
    </linearGradient>
    <linearGradient id="${id}f" x1="0" y1="1" x2="1" y2="0">
      <stop offset="0" stop-color="#5e72e4" stop-opacity=".58"/><stop offset="1" stop-color="#11b8d4" stop-opacity=".2"/>
    </linearGradient>
    <pattern id="${id}p" width="22" height="22" patternUnits="userSpaceOnUse">
      <path d="M22 0H0V22" fill="none" stroke="currentColor" stroke-opacity=".15" stroke-width="1"/>
    </pattern>
  </defs>`;

  const frame = `
    <rect width="800" height="400" fill="url(#${id}p)"/>
    <g fill="none" stroke="currentColor" stroke-opacity=".32" stroke-width="1">
      <circle cx="${cx}" cy="${cy}" r="152" stroke-dasharray="2 7"/>
      <circle cx="${cx}" cy="${cy}" r="84" stroke-opacity=".2"/>
      <path d="M184 200H616M400 34V366" stroke-dasharray="4 6" stroke-opacity=".24"/>
      <path d="M400 187v26M387 200h26" stroke-opacity=".55"/>
    </g>`;

  const labels = `
    ${svgText(meta.code, 186, 96)}
    ${svgText(meta.name, 614, 96, 'end')}
    ${svgText(`L${lv} · SELF-SIMILAR`, 186, 312)}
    ${svgText('X 400 / Y 200', 614, 312, 'end')}`;

  return `<svg class="frac-svg" viewBox="0 0 800 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${defs}${frame}<g class="frac-base">${base}</g><g class="frac-detail">${detail}</g>${labels}</svg>`;
}

/* ---------------- 局部装饰 SVG ---------------- */

export function ornamentSVG(kind = 'snowflake', level = 2) {
  const id = `fo${++uid}`;
  const half = 34;
  let baseSvg = '';
  let detailSvg = '';
  if (kind === 'dragon') {
    baseSvg = `<path d="${polyD(fitPoints(dragonPoints(level + 1), 50, 50, half))}" fill="url(#${id}g)" fill-opacity=".32" stroke="currentColor" stroke-width="1.5" stroke-linejoin="miter"/>`;
    detailSvg = `<path d="${lineD(fitPoints(dragonPoints(level + 2), 50, 50, half))}" fill="none" stroke="currentColor" stroke-width="1.1"/>`;
  } else if (kind === 'htree') {
    baseSvg = `<path d="${segsD(fitSegs(hTreeSegs(level + 2), 50, 50, half))}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square"/>`;
    detailSvg = `<path d="${segsD(fitSegs(hTreeSegs(level + 3), 50, 50, half))}" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="square"/>`;
  } else {
    baseSvg = `<path d="${polyD(fitPoints(kochPoints(level), 50, 50, half))}" fill="url(#${id}g)" fill-opacity=".34" stroke="currentColor" stroke-width="1.5" stroke-linejoin="miter"/>`;
    detailSvg = `<path d="${polyD(fitPoints(kochPoints(level + 1), 50, 50, half))}" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="miter"/>`;
  }
  return `<svg class="frac-ornament-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <defs><linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5e72e4"/><stop offset="1" stop-color="#11b8d4"/></linearGradient></defs>
    <g class="frac-base">${baseSvg}</g><g class="frac-detail">${detailSvg}</g>
  </svg>`;
}

export function hydrateFractals(root = document) {
  root.querySelectorAll('[data-fractal]').forEach((el) => {
    if (el.dataset.fracReady) return;
    el.innerHTML = ornamentSVG(el.dataset.fractal, Number(el.dataset.level || 2));
    el.dataset.fracReady = '1';
  });
}

export function hydrateCovers(root = document) {
  root.querySelectorAll('[data-cover]').forEach((el) => {
    if (el.dataset.fracReady) return;
    const kind = COVER_KINDS.includes(el.dataset.cover) ? el.dataset.cover : 'default';
    el.insertAdjacentHTML('afterbegin', `<div class="frac-cover" aria-hidden="true">${coverSVG(kind)}</div>`);
    el.dataset.fracReady = '1';
  });
  hydrateFractals(root);
}

/* ---------------- 首屏「分形星系」画布 ---------------- */

function hexToRgb(hex = '') {
  let h = String(hex).trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) return [94, 114, 228];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgba = (hex, a) => {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
};

export function mountHeroGalaxy(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const S = {
    w: 0, h: 0, dpr: 1, hover: 0.26, target: 0.26, pointer: 0.26, scroll: 0,
    t: 0, raf: 0, running: false, visible: true, last: 0, colors: null
  };

  const readColors = () => {
    const cs = getComputedStyle(document.documentElement);
    const v = (name, fb) => cs.getPropertyValue(name).trim() || fb;
    S.colors = {
      accent: v('--accent', '#5e72e4'),
      accent2: v('--accent-2', '#11b8d4'),
      line: v('--frac-line', 'rgba(94,114,228,.55)'),
      grid: v('--frac-grid', 'rgba(94,114,228,.16)'),
      dark: document.documentElement.dataset.theme === 'dark'
    };
    if (S.running) draw();
  };
  readColors();
  try {
    new MutationObserver(readColors).observe(document.documentElement, {
      attributes: true, attributeFilter: ['data-theme']
    });
  } catch { /* 忽略 */ }

  // 固定种子的星点分布
  const rng = (() => {
    let seed = 20261224;
    return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  })();
  const stars = Array.from({ length: 58 }, () => ({
    a: rng() * TAU, r: 0.15 + rng() * 0.8, s: 1.1 + rng() * 2.3, p: rng() * TAU, kind: Math.floor(rng() * 3)
  }));

  // 归一化的小分形点集缓存
  const glyphCache = new Map();
  const glyphPts = (kind, lv) => {
    const key = `${kind}${lv}`;
    if (!glyphCache.has(key)) {
      glyphCache.set(key, kind === 'koch'
        ? fitPoints(kochPoints(clamp(lv, 1, 3)), 0, 0, 1)
        : fitPoints(dragonPoints(clamp(lv, 2, 5)), 0, 0, 1));
    }
    return glyphCache.get(key);
  };

  const updateTarget = () => {
    S.target = clamp(Math.max(S.pointer, 0.24 + S.scroll * 0.22), 0, 1);
  };
  const onPointer = (e) => {
    if (reduce) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    const d = Math.hypot(e.clientX - cx, e.clientY - cy);
    const near = rect.width * 0.14, far = rect.width * 1.05;
    S.pointer = 0.24 + (1 - clamp((d - near) / (far - near), 0, 1)) * 0.76;
  };
  const onScroll = () => {
    const r = canvas.getBoundingClientRect();
    S.scroll = clamp(1 - r.bottom / Math.max(innerHeight, 1), 0, 1);
  };
  addEventListener('pointermove', onPointer, { passive: true });
  addEventListener('scroll', onScroll, { passive: true });

  const draw = () => {
    const { w, h, dpr } = S;
    if (!w || !h || !S.colors) return;
    const C = S.colors;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cx = w / 2, cy = h / 2;
    const R = Math.min(w, h) * 0.46;
    const hover = reduce ? 0.62 : S.hover;
    const t = reduce ? 0 : S.t;
    const spin = t * 0.2;
    const tilt = 0.62 - (hover - 0.5) * 0.05;
    const A = C.accent, A2 = C.accent2;

    ctx.save();
    ctx.translate(cx, cy);

    // 极淡光晕
    const halo = ctx.createRadialGradient(0, 0, R * 0.08, 0, 0, R * 1.05);
    halo.addColorStop(0, rgba(A, C.dark ? 0.2 : 0.1));
    halo.addColorStop(1, rgba(A2, 0));
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(0, 0, R * 1.05, 0, TAU); ctx.fill();

    ctx.save();
    ctx.scale(1, tilt);

    // 1. 轨道环
    ctx.lineWidth = 1;
    [0.46, 0.74, 1.0].forEach((k, i) => {
      ctx.strokeStyle = i === 2 ? rgba(A, C.dark ? 0.34 : 0.24) : C.grid;
      ctx.setLineDash(i === 1 ? [2, 7] : []);
      ctx.beginPath(); ctx.arc(0, 0, R * k, 0, TAU); ctx.stroke();
    });
    ctx.setLineDash([]);

    // 2. 盘缘刻度
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * TAU + spin * 0.4;
      const major = i % 6 === 0;
      const r0 = R * (major ? 0.89 : 0.95);
      ctx.strokeStyle = major ? rgba(A, C.dark ? 0.6 : 0.45) : C.grid;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R);
      ctx.stroke();
    }

    // 3. 星点（方块 / 菱形 / 十字）
    for (const st of stars) {
      const a = st.a + spin * 0.35;
      const r = R * st.r;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.3 + st.p));
      ctx.fillStyle = rgba(st.kind === 0 ? A2 : (C.dark ? '#d6e4ff' : A), (C.dark ? 0.5 : 0.26) * tw);
      const s = st.s;
      if (st.kind === 0) {
        ctx.beginPath();
        ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y);
        ctx.closePath(); ctx.fill();
      } else if (st.kind === 1) {
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      } else {
        ctx.fillRect(x - s * 0.8, y - 0.5, s * 1.6, 1);
        ctx.fillRect(x - 0.5, y - s * 0.8, 1, s * 1.6);
      }
    }

    // 4. 旋臂：渐变带 + 渐变骨架线
    const ARMS = 6;
    const N = 32;
    const nodeCount = 2 + hover * 3.4;
    const glyphLevel = 1 + Math.floor(hover * 2.4);
    const armPoint = (a0, k, u) => {
      const th = a0 + u * 2.15;
      const wave = Math.sin(t * 0.5 + k * 1.7 + u * 4) * 0.02 * (0.4 + hover);
      const r = R * (0.09 + 0.91 * u + wave);
      return [th, r];
    };
    const armData = [];
    for (let k = 0; k < ARMS; k++) {
      const a0 = (k * TAU) / ARMS + spin * 0.85;
      const outer = [], inner = [], center = [];
      for (let s = 0; s <= N; s++) {
        const u = 0.06 + (s / N) * 0.94;
        const [th, r] = armPoint(a0, k, u);
        const rw = R * u * (0.07 + 0.055 * hover);
        outer.push([Math.cos(th) * (r + rw), Math.sin(th) * (r + rw)]);
        inner.push([Math.cos(th) * (r - rw), Math.sin(th) * (r - rw)]);
        center.push([Math.cos(th) * r, Math.sin(th) * r]);
      }
      armData.push({ a0, outer, inner, center });
    }
    const bandGrad = ctx.createLinearGradient(-R, -R, R, R);
    bandGrad.addColorStop(0, rgba(A, C.dark ? 0.42 : 0.3));
    bandGrad.addColorStop(0.5, rgba(A, C.dark ? 0.18 : 0.14));
    bandGrad.addColorStop(1, rgba(A2, C.dark ? 0.22 : 0.15));
    for (const { outer, inner } of armData) {
      ctx.beginPath();
      outer.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      for (let i = inner.length - 1; i >= 0; i--) ctx.lineTo(inner[i][0], inner[i][1]);
      ctx.closePath();
      ctx.fillStyle = bandGrad;
      ctx.fill();
    }
    for (let k = 0; k < armData.length; k++) {
      const { a0, center } = armData[k];
      const lineGrad = ctx.createLinearGradient(0, 0, Math.cos(a0) * R, Math.sin(a0) * R);
      lineGrad.addColorStop(0, rgba(A2, C.dark ? 0.5 : 0.35));
      lineGrad.addColorStop(1, rgba(A, C.dark ? 0.95 : 0.75));
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      center.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }

    // 5. 臂上递归分形节点（龙曲线 / 雪花交替，层级随交互展开）
    const drawGlyph = (x, y, ang, size, kind, lv, alpha) => {
      const raw = glyphPts(kind, lv);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      raw.forEach(([px, py], i) => (i ? ctx.lineTo(px * size, py * size) : ctx.moveTo(px * size, py * size)));
      ctx.closePath();
      if (kind === 'koch') {
        ctx.fillStyle = rgba(A2, C.dark ? 0.2 : 0.12);
        ctx.fill();
        ctx.strokeStyle = rgba(A2, 1);
        ctx.lineWidth = 1.35;
        ctx.lineJoin = 'miter';
        ctx.stroke();
      } else {
        ctx.fillStyle = rgba(A, C.dark ? 0.16 : 0.12);
        ctx.fill();
        ctx.beginPath();
        raw.forEach(([px, py], i) => (i ? ctx.lineTo(px * size, py * size) : ctx.moveTo(px * size, py * size)));
        ctx.strokeStyle = rgba(C.dark ? '#c9d5ff' : A, 0.98);
        ctx.lineWidth = 1.35;
        ctx.lineJoin = 'miter';
        ctx.stroke();
      }
      const c = Math.max(1.2, size * 0.075);
      ctx.fillStyle = rgba(A2, 0.95);
      ctx.fillRect(-c, -c, c * 2, c * 2);
      ctx.restore();
    };

    for (let k = 0; k < ARMS; k++) {
      const a0 = (k * TAU) / ARMS + spin * 0.85;
      for (let j = 0; j < 5; j++) {
        const v = clamp(nodeCount - j, 0, 1);
        if (v <= 0.02) continue;
        const u = 0.22 + j * 0.145;
        const [th, r] = armPoint(a0, k, u);
        const x = Math.cos(th) * r, y = Math.sin(th) * r;
        const size = R * (0.044 + 0.068 * u) * (0.72 + 0.28 * hover);
        const kind = (j + k) % 2 === 0 ? 'dragon' : 'koch';
        const lv = glyphLevel + (j % 2);
        drawGlyph(x, y, th + Math.PI / 2 + t * 0.22 * (k % 2 ? -1 : 1), size, kind, lv, v);
      }
    }

    // 6. 中心分形雪花 + 幽灵层级 + 核心菱形
    ctx.save();
    ctx.rotate(-spin * 1.4);
    const snowLv = clamp(Math.round(1 + hover * 2), 1, 3);
    const sp = fitPoints(kochPoints(snowLv), 0, 0, R * 0.235);
    const sg = ctx.createLinearGradient(-R * 0.235, -R * 0.235, R * 0.235, R * 0.235);
    sg.addColorStop(0, rgba(A, C.dark ? 0.55 : 0.42));
    sg.addColorStop(1, rgba(A2, C.dark ? 0.24 : 0.16));
    ctx.beginPath();
    sp.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.strokeStyle = C.dark ? 'rgba(218,230,255,.95)' : rgba(A, 0.95);
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'miter';
    ctx.stroke();

    const spNext = fitPoints(kochPoints(Math.min(4, snowLv + 1)), 0, 0, R * 0.235);
    const frac = clamp(hover * 2 - Math.floor(hover * 2), 0, 1);
    ctx.globalAlpha = 0.12 + frac * 0.5;
    ctx.beginPath();
    spNext.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.strokeStyle = rgba(A2, 0.9);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = 1;

    const cr = R * 0.068;
    const cg = ctx.createLinearGradient(-cr, -cr, cr, cr);
    cg.addColorStop(0, A2);
    cg.addColorStop(1, A);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(0, -cr); ctx.lineTo(cr, 0); ctx.lineTo(0, cr); ctx.lineTo(-cr, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 7. 扫描线
    const sw = ctx.createLinearGradient(0, 0, R, 0);
    sw.addColorStop(0, rgba(A2, 0));
    sw.addColorStop(1, rgba(A2, C.dark ? 0.3 : 0.2));
    ctx.save();
    ctx.rotate(spin * 2.4);
    ctx.strokeStyle = sw;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R, 0); ctx.stroke();
    ctx.restore();

    ctx.restore(); // 倾斜盘
    ctx.restore(); // 位移
  };

  const frame = (now) => {
    if (!S.running) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - (S.last || now)) / 1000));
    S.last = now;
    updateTarget();
    S.hover += (S.target - S.hover) * Math.min(1, dt * 2.8);
    S.t += dt;
    draw();
    S.raf = requestAnimationFrame(frame);
  };
  const start = () => {
    if (reduce || S.running || !S.visible || document.hidden) return;
    S.running = true;
    S.last = 0;
    S.raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    S.running = false;
    cancelAnimationFrame(S.raf);
  };

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const w = rect.width, h = rect.height;
    if (!w || !h) return;
    S.dpr = Math.min(window.devicePixelRatio || 1, 2);
    S.w = w; S.h = h;
    canvas.width = Math.round(w * S.dpr);
    canvas.height = Math.round(h * S.dpr);
    draw();
  };
  resize();
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
  else addEventListener('resize', resize);

  if (reduce) {
    draw();
    return;
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      S.visible = entries[0].isIntersecting;
      if (S.visible) start(); else stop();
    }, { threshold: 0.02 }).observe(canvas);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop(); else start();
  });
  start();
}
