/* =========================================================
   fractal.js · 数学艺术几何引擎（零依赖）
   母题：递归路径（Heighway 龙曲线 / H 树）+ 科赫雪花
   职责：
     1. 点集生成（龙曲线、H 树、科赫雪花）
     2. 分类封面淡线稿（单色、放大裁切到右上角只露约 1/4）+ 局部装饰 SVG
     3. 首屏「荧光点群」画布：松散圆环、各自缓慢漂移，鼠标靠近点亮并轻微聚拢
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

function diamondPath(x, y, r) {
  return `M${r2(x)} ${r2(y - r)}L${r2(x + r)} ${r2(y)}L${r2(x)} ${r2(y + r)}L${r2(x - r)} ${r2(y)}Z`;
}

// H 树端点与节点（每段端点只出现一次，全部作为小方块节点）
function leafPoints(segs) {
  const seen = new Set();
  const out = [];
  for (const [x1, y1, x2, y2] of segs) {
    for (const [x, y] of [[x1, y1], [x2, y2]]) {
      const k = `${Math.round(x * 10)},${Math.round(y * 10)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push([x, y]);
    }
  }
  return out;
}

/* ---------------- 分类封面：单色极淡线稿 ---------------- */

export const COVER_KINDS = ['dawn', 'night', 'code', 'autumn', 'default'];

// slug: 分形形状；level: 基础递归层级；alt: 龙曲线旋转方向
const COVER_META = {
  dawn: { slug: 'htree', level: 4, alt: false },
  night: { slug: 'dragon', level: 5, alt: false },
  code: { slug: 'htreeGrid', level: 5, alt: false },
  autumn: { slug: 'koch', level: 3, alt: false },
  default: { slug: 'dragon', level: 4, alt: true }
};

/* 生成单色线稿 SVG：图形以右上角 (VW, 0) 为中心放大，容器只露出左下约 1/4。
   不含渐变面、网格、坐标轴与文字；颜色由父级 color（--cover-line）决定。 */
export function coverSVG(kind = 'default', { wide = false } = {}) {
  const meta = COVER_META[kind] || COVER_META.default;
  const VW = wide ? 320 : 100;
  const cx = VW, cy = 0;
  const half = wide ? 92 : 62;
  const sw = wide ? 0.55 : 0.5;
  const nr = wide ? 1.8 : 1.1;
  const lv = meta.level;
  let base = '';
  let detail = '';

  if (meta.slug === 'htree' || meta.slug === 'htreeGrid') {
    const segsBase = fitSegs(hTreeSegs(lv), cx, cy, half);
    const segsNext = fitSegs(hTreeSegs(lv + 1), cx, cy, half);
    const grid = meta.slug === 'htreeGrid'
      ? `<rect x="${r2(cx - half)}" y="${r2(cy - half)}" width="${r2(half * 2)}" height="${r2(half * 2)}" transform="rotate(45 ${cx} ${cy})" fill="none" stroke="currentColor" stroke-width="${sw * 0.85}" stroke-dasharray="${wide ? '2.4 3' : '0.9 1.4'}"/>`
      : '';
    base = `<path d="${segsD(segsBase)}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="square"/>${grid}
      ${leafPoints(segsBase).map(([x, y]) => `<path d="${diamondPath(x, y, nr)}" fill="currentColor"/>`).join('')}`;
    detail = `<path d="${segsD(segsNext)}" fill="none" stroke="currentColor" stroke-width="${sw * 0.9}" stroke-linecap="square"/>
      ${leafPoints(segsNext).map(([x, y]) => `<rect x="${r2(x - nr * 0.85)}" y="${r2(y - nr * 0.85)}" width="${r2(nr * 1.7)}" height="${r2(nr * 1.7)}" fill="currentColor"/>`).join('')}`;
  } else if (meta.slug === 'koch') {
    base = `<path d="${polyD(fitPoints(kochPoints(lv), cx, cy, half))}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="miter"/>`;
    detail = `<path d="${polyD(fitPoints(kochPoints(lv + 1), cx, cy, half))}" fill="none" stroke="currentColor" stroke-width="${sw * 0.9}" stroke-linejoin="miter"/>`;
  } else {
    const rot = meta.alt ? 24 : -18;
    base = `<g transform="rotate(${rot} ${cx} ${cy})"><path d="${polyD(fitPoints(dragonPoints(lv), cx, cy, half))}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="miter" stroke-linecap="square"/></g>`;
    detail = `<g transform="rotate(${rot} ${cx} ${cy})"><path d="${polyD(fitPoints(dragonPoints(lv + 1), cx, cy, half))}" fill="none" stroke="currentColor" stroke-width="${sw * 0.9}" stroke-linejoin="miter" stroke-linecap="square"/></g>`;
  }

  return `<svg class="frac-svg" viewBox="0 0 ${VW} 100" preserveAspectRatio="xMaxYMin slice" aria-hidden="true" focusable="false"><g class="frac-base">${base}</g><g class="frac-detail">${detail}</g></svg>`;
}

/* ---------------- 局部装饰 SVG（线稿 + 渐变面） ---------------- */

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
    const wide = el.classList.contains('article-cover');
    el.insertAdjacentHTML('afterbegin', `<div class="frac-cover" aria-hidden="true">${coverSVG(kind, { wide })}</div>`);
    el.dataset.fracReady = '1';
  });
  hydrateFractals(root);
}

/* ---------------- 首屏「荧光点群」画布 ---------------- */

function hexToRgb(hex = '') {
  let h = String(hex).trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) return [94, 114, 228];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mixHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

// 圆形范围内的荧光点群：中心密集、边缘稀疏（r = R * u^1.5），角向用黄金角均匀铺开。
// 每个点 = 2px 实心点（半径 1px）+ 1px 荧光圈（半径 1.5px 描边，外沿 2px）；多色：靛蓝 / 青 / 亮白（浅色主题为靛蓝 / 青 / 深蓝）。
// 整体不旋转，各点缓慢漂移；鼠标靠近时附近点变亮并轻微聚拢，远离后恢复。
export function mountHeroFireflies(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const S = {
    w: 0, h: 0, dpr: 1, t: 0, raf: 0, running: false, visible: true, last: 0,
    colors: null, pointer: { x: -9999, y: -9999, active: false }
  };

  // 固定种子：点群分布每次刷新一致
  const rng = (() => {
    let seed = 20261224;
    return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  })();

  const COUNT = 132;
  const GOLDEN = Math.PI * (3 - Math.sqrt(5));          // 黄金角：让稀疏的外圈也均匀覆盖，轮廓更接近圆形
  const dots = Array.from({ length: COUNT }, (_, i) => ({
    a0: (i * GOLDEN) % TAU + (rng() - 0.5) * 0.42,
    r0: Math.pow(rng(), 1.5),                          // 0..1：中心密集、边缘稀疏
    rA: 4 + rng() * 11,                                // 径向漂移幅度（px，乘以画布比例）
    rW: 0.12 + rng() * 0.16, rP: rng() * TAU,
    aA: 0.05 + rng() * 0.12,                           // 角向漂移（弧度）
    aW: 0.10 + rng() * 0.14, aP: rng() * TAU,
    depth: 0.55 + rng() * 0.45,                        // 远近层次
    hue: i % 3,
    tA: 0.25 + rng() * 0.45, tW: 0.7 + rng() * 1.6, tP: rng() * TAU
  }));

  const readColors = () => {
    const cs = getComputedStyle(document.documentElement);
    const v = (name, fb) => cs.getPropertyValue(name).trim() || fb;
    const dark = document.documentElement.dataset.theme === 'dark';
    const base = [v('--accent', '#5e72e4'), v('--accent-2', '#11b8d4'), dark ? '#e8f2ff' : '#3b4fd0'];
    S.colors = {
      dark,
      palette: base.map((hex) => ({
        core: dark ? mixHex(hex, '#ffffff', 0.45) : hex,
        ring: dark ? mixHex(hex, '#ffffff', 0.15) : mixHex(hex, '#ffffff', 0.3)
      }))
    };
  };

  const draw = () => {
    const { w, h, dpr } = S;
    if (!w || !h || !S.colors) return;
    const C = S.colors;
    const t = reduce ? 0 : S.t;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cx = w / 2, cy = h / 2;
    const R = Math.min(w, h) * 0.43;
    const scale = R / 150;
    const p = S.pointer;
    const reach = Math.max(88, R * 0.55);
    const breath = 1 + Math.sin(t * 0.22) * 0.008;
    const pts = [];

    for (const d of dots) {
      const rad = Math.max(0, d.r0 * R * breath + d.rA * scale * Math.sin(t * d.rW + d.rP));
      const ang = d.a0 + d.aA * Math.sin(t * d.aW + d.aP);
      let x = cx + Math.cos(ang) * rad;
      let y = cy + Math.sin(ang) * rad;
      let infl = 0;
      if (p.active) {
        const dx = p.x - x, dy = p.y - y;
        const dist = Math.hypot(dx, dy);
        if (dist < reach) {
          const k = clamp(1 - dist / reach, 0, 1);
          infl = k * k * (3 - 2 * k);          // smoothstep
          x += dx * infl * 0.18;               // 轻微聚拢
          y += dy * infl * 0.18;
        }
      }
      const tw = 1 - d.tA + d.tA * (0.5 + 0.5 * Math.sin(t * d.tW + d.tP));
      pts.push({ x, y, infl, tw, d });
    }

    // 1. 荧光圈：1px 描边（r = 1.5px，内沿紧贴 2px 点外沿）
    ctx.globalCompositeOperation = C.dark ? 'lighter' : 'source-over';
    ctx.lineWidth = 1;
    for (const pt of pts) {
      const { d, infl, tw } = pt;
      ctx.globalAlpha = clamp((0.42 + 0.34 * tw + 0.7 * infl) * d.depth, 0, 1);
      ctx.strokeStyle = C.palette[d.hue].ring;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.5, 0, TAU);
      ctx.stroke();
    }
    // 2. 2px 实心点（半径 1px）
    ctx.globalCompositeOperation = 'source-over';
    for (const pt of pts) {
      const { d, infl, tw } = pt;
      ctx.globalAlpha = clamp((0.72 + 0.28 * tw) * (0.68 + 0.32 * d.depth) + infl * 0.3, 0, 1);
      ctx.fillStyle = C.palette[d.hue].core;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  const onPointer = (e) => {
    if (reduce) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    S.pointer.active = x > -rect.width * 0.4 && x < rect.width * 1.4
      && y > -rect.height * 0.4 && y < rect.height * 1.4;
    S.pointer.x = x;
    S.pointer.y = y;
  };
  const onLeave = () => { S.pointer.active = false; };

  const frame = (now) => {
    if (!S.running) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - (S.last || now)) / 1000));
    S.last = now;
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

  readColors();
  resize();
  try {
    new MutationObserver(() => { readColors(); draw(); }).observe(document.documentElement, {
      attributes: true, attributeFilter: ['data-theme']
    });
  } catch { /* 忽略 */ }

  if (reduce) {
    draw();
    return;
  }
  addEventListener('pointermove', onPointer, { passive: true });
  document.addEventListener('pointerleave', onLeave);
  addEventListener('blur', onLeave);
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
  else addEventListener('resize', resize);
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
