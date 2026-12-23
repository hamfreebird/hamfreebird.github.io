import { api } from './api.js?v=20261224b';
import { hydrateFractals, ornamentSVG } from './fractal.js?v=20261224b';

const CFG = window.FREEBIRD_CONFIG || {};
export const EMAIL = CFG.EMAIL || 'freebirdflyinthesky@outlook.com';
export const REPO = CFG.REPO || 'https://github.com/hamfreebird/hamfreebird.github.io';
export const SITE = CFG.SITE_NAME || 'freebird的自留地';
const RSS_URL = CFG.API_BASE
  ? `${CFG.API_BASE}/rss.xml${CFG.API_SHARECODE ? `?sharecode=${encodeURIComponent(CFG.API_SHARECODE)}` : ''}`
  : 'rss.xml';
const THEME_KEY = 'freebird-theme';

/* ---------------- 分形羽毛（递归羽枝线稿） ----------------
   斜向羽轴（羽柄在左下、羽尖在右上），两侧羽枝按羽毛轮廓递短，
   每条羽枝再二分出更短的小羽枝（1 级递归）；小尺寸用简化版（无小羽枝）。 */
function buildFeather(barbs, sub) {
  const P0 = [9, 58], C1 = [25, 27], P2 = [57, 7];          // 右上→左下微弧的细长羽轴
  const B = (t) => [
    (1 - t) ** 2 * P0[0] + 2 * (1 - t) * t * C1[0] + t * t * P2[0],
    (1 - t) ** 2 * P0[1] + 2 * (1 - t) * t * C1[1] + t * t * P2[1]
  ];
  const T = (t) => [
    2 * (1 - t) * (C1[0] - P0[0]) + 2 * t * (P2[0] - C1[0]),
    2 * (1 - t) * (C1[1] - P0[1]) + 2 * t * (P2[1] - C1[1])
  ];
  const r1 = (n) => Math.round(n * 10) / 10;
  const lines = [];
  const add = (x1, y1, x2, y2, cls) =>
    lines.push(`<path class="${cls}" d="M${r1(x1)} ${r1(y1)}L${r1(x2)} ${r1(y2)}"/>`);
  const barb = (x, y, dx, dy, len, level) => {
    add(x, y, x + dx * len, y + dy * len, level > 0 ? 'barb' : 'barb-sub');
    if (level <= 0) return;
    for (const s of [0.42, 0.7]) {
      for (const side of [-1, 1]) {
        const a = side * 0.72;
        const rx = dx * Math.cos(a) - dy * Math.sin(a);
        const ry = dx * Math.sin(a) + dy * Math.cos(a);
        barb(x + dx * len * s, y + dy * len * s, rx, ry, len * (0.46 - s * 0.16), level - 1);
      }
    }
  };
  for (const t of barbs) {
    const [px, py] = B(t);
    const [tx, ty] = T(t);
    const tl = Math.hypot(tx, ty) || 1;
    const ux = tx / tl, uy = ty / tl;
    const nx = -uy, ny = ux;
    const len = 13.2 * Math.pow(Math.max(0, Math.sin(Math.PI * (0.12 + 0.8 * t))), 0.9); // 更细长
    for (const side of [-1, 1]) {
      const dx = ux * 0.73 + nx * side * 0.68;             // 羽枝更贴向羽尖，轮廓更修长
      const dy = uy * 0.73 + ny * side * 0.68;
      barb(px, py, dx, dy, len * (side === 1 ? 1 : 0.92), sub);
    }
  }
  return `<path class="shaft" d="M6.5 60.5 Q${C1[0]} ${C1[1]} ${P2[0]} ${P2[1]}"/>${lines.join('')}`;
}
const FEATHER_FULL = buildFeather([0.17, 0.27, 0.37, 0.47, 0.57, 0.67, 0.77, 0.86, 0.94], 1);
const FEATHER_MINI = buildFeather([0.2, 0.34, 0.48, 0.62, 0.76, 0.88], 0);

export const featherIcon = (cls = '') => {
  const mini = /mini|small/.test(cls);
  return `<svg class="feather${mini ? ' feather--mini' : ''}${cls ? ` ${cls}` : ''}" viewBox="0 0 64 64" fill="none" aria-hidden="true"><g class="plume">${mini ? FEATHER_MINI : FEATHER_FULL}</g></svg>`;
};

export const starIcon = (cls = '') => `
<svg class="star-icon ${cls}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
  <path d="M16 3V29M3 16H29" stroke="currentColor" stroke-width="1.1"/>
  <rect x="14.2" y="14.2" width="3.6" height="3.6" fill="currentColor" transform="rotate(45 16 16)"/>
</svg>`;

export const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);

export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value).slice(0, 10) :
    `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

let toastTimer;
export function toast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
}

export function observeReveal() {
  const items = document.querySelectorAll('.reveal:not(.in)');
  if (!('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('in'));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) { entry.target.classList.add('in'); io.unobserve(entry.target); }
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -30px' });
  items.forEach((el) => io.observe(el));
}

/* ---------------- 主题 ---------------- */
function currentTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function applyTheme(mode, persist = true) {
  document.documentElement.dataset.theme = mode;
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute('content', mode === 'dark' ? '#070b14' : '#f5f7fb');
  });
  const btn = document.getElementById('themeToggle');
  if (btn) btn.setAttribute('aria-label', mode === 'dark' ? '切换到浅色主题' : '切换到深色主题');
  if (persist) {
    try { localStorage.setItem(THEME_KEY, mode); } catch { /* 隐私模式忽略 */ }
  }
}

function initTheme() {
  applyTheme(currentTheme(), false);
  document.getElementById('themeToggle')?.addEventListener('click', () => {
    applyTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  });
}

/* ---------------- 头部 ---------------- */
function buildHeader(active) {
  const links = [
    ['home', 'index.html', '首页'],
    ['archive', 'archive.html', '归档'],
    ['about', 'about.html', '关于']
  ];
  return `<header class="site-header" id="siteHeader"><div class="header-inner">
    <a class="brand" href="index.html" aria-label="${SITE}">${starIcon()}<span class="brand-name">freebird<span class="brand-suffix">的自留地</span></span></a>
    <nav class="nav" aria-label="主导航">${links.map(([key, href, label]) =>
      `<a href="${href}" data-nav="${key}" class="${active === key ? 'active' : ''}">${label}</a>`).join('')}</nav>
    <div class="header-actions">
      <button class="icon-btn" id="searchToggle" aria-label="搜索" title="搜索">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7" shape-rendering="crispEdges"/><path d="m20 20-4-4"/></svg>
      </button>
      <button class="icon-btn theme-toggle" id="themeToggle" aria-label="切换到深色主题" title="切换深浅色">
        <svg class="sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="8" y="8" width="8" height="8"/><path d="M12 2.6v2.4M12 19v2.4M4.4 4.4l1.7 1.7M17.9 17.9l1.7 1.7M2.6 12H5M19 12h2.4M4.4 19.6l1.7-1.7M17.9 6.1l1.7-1.7"/></svg>
        <svg class="moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="miter"><path d="M20.6 14.6A8.6 8.6 0 0 1 9.4 3.4a8.7 8.7 0 1 0 11.2 11.2z"/></svg>
      </button>
    </div>
  </div></header>
  <div class="search-panel" id="searchPanel"><div>
    <div class="search-box">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
      <input id="searchInput" type="search" placeholder="搜索文章，按 Esc 关闭…" autocomplete="off" aria-label="搜索文章">
    </div>
    <div class="search-results" id="searchResults"></div>
  </div></div>`;
}

function buildFooter() {
  return `<footer class="site-footer"><div class="footer-inner">
    <div class="footer-brand">
      <a class="brand" href="index.html">${starIcon()}<span class="brand-name">freebird<span class="brand-suffix">的自留地</span></span></a>
      <p>freebird fly in the sky~<br>一块留给风、文字与自由的空地。</p>
    </div>
    <div class="footer-col"><h4>联络</h4>
      <a href="mailto:${EMAIL}">${EMAIL}</a>
      <a href="${REPO}" target="_blank" rel="noopener">个人仓库 · GitHub ↗</a>
      <a href="${CFG.PAGES || 'https://hamfreebird.github.io'}" target="_blank" rel="noopener">站点首页 ↗</a>
    </div>
    <div class="footer-col"><h4>导航</h4>
      <a href="index.html">首页</a><a href="archive.html">归档</a>
      <a href="about.html">关于</a>
      <a href="${RSS_URL}" id="rssLink">RSS 订阅</a>
    </div>
  </div><div class="footer-bottom">© ${new Date().getFullYear()} freebird · 本站由 GitHub Pages 驱动</div></footer>
  <button class="to-top" id="toTop" aria-label="回到顶部" title="回到顶部">${starIcon()}</button>
  <div class="toast" id="toast" role="status" aria-live="polite"></div>`;
}

/* ---------------- 侧栏 ---------------- */
const icons = {
  mail: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="18" height="14"/><path d="m3.4 6.6 8.6 5.9 8.6-5.9"/></svg>',
  github: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.95 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.85-2.34 4.7-4.57 4.95.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2z"/></svg>',
  rss: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16"/><rect x="4" y="17" width="2.4" height="2.4" fill="currentColor" stroke="none"/></svg>'
};

export async function mountSidebar() {
  const aside = document.getElementById('sideCol');
  if (!aside) return;
  aside.innerHTML = `
    <section class="widget profile">
      <span class="avatar-fractal" data-fractal="snowflake" data-level="1" aria-hidden="true"></span>
      <div class="avatar">${featherIcon()}</div>
      <h3>freebird</h3>
      <div class="profile-tag">freebird fly in the sky~</div>
      <p class="profile-bio">一块留给风、文字与自由的空地。偶尔飞行，常常记录。</p>
      <div class="profile-links">
        <a href="mailto:${EMAIL}" title="写信给我" aria-label="邮箱">${icons.mail}</a>
        <a href="${REPO}" target="_blank" rel="noopener" title="GitHub" aria-label="GitHub">${icons.github}</a>
        <a href="${RSS_URL}" title="RSS 订阅" aria-label="RSS">${icons.rss}</a>
      </div>
    </section>
    <section class="widget">
      <h3 class="widget-title"><span>最近文章</span><a href="archive.html">全部</a></h3>
      <div class="recent-list" id="sideRecent"><span class="dim" style="font-size:12px">正在整理…</span></div>
    </section>
    <section class="widget">
      <h3 class="widget-title"><span>标签</span><a href="archive.html">归档</a></h3>
      <div class="tag-cloud" id="sideTags"><span class="dim" style="font-size:12px">—</span></div>
    </section>
    <section class="widget subscribe-widget">
      <h3 class="widget-title"><span>订阅更新</span></h3>
      <p>有新文章时写给你，不打扰。</p>
      <form class="subscribe-form" id="subscribeForm">
        <input class="input" type="email" name="email" placeholder="你的邮箱" required aria-label="订阅邮箱">
        <button class="btn btn-primary" type="submit">订阅</button>
      </form>
    </section>`;
  hydrateFractals(aside);

  const recent = document.getElementById('sideRecent');
  const tags = document.getElementById('sideTags');
  try {
    const [latest, tagList] = await Promise.all([
      api.listPosts({ page: 1, limit: 5 }),
      api.tags()
    ]);
    recent.innerHTML = latest.items.length
      ? latest.items.map((p) => `<a href="post.html?slug=${encodeURIComponent(p.slug)}">
          <strong>${escapeHtml(p.title)}</strong><time>${formatDate(p.publishedAt)}</time></a>`).join('')
      : '<span class="dim" style="font-size:12px">还没有文章。</span>';
    tags.innerHTML = tagList.length
      ? tagList.slice(0, 14).map((t) => `<a class="tag" href="archive.html?tag=${encodeURIComponent(t.name)}">#${escapeHtml(t.name)}</a>`).join('')
      : '<span class="dim" style="font-size:12px">还没有标签。</span>';
  } catch {
    recent.innerHTML = '<span class="dim" style="font-size:12px">暂时无法加载。</span>';
    tags.innerHTML = '<span class="dim" style="font-size:12px">—</span>';
  }

  const form = document.getElementById('subscribeForm');
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!await api.backendAvailable()) return toast('静态站点暂不支持订阅，连接后端后即可使用');
    try {
      const data = await api.subscribe(form.email.value);
      toast(data.message || '订阅成功');
      form.reset();
    } catch (error) { toast(error.message); }
  });
}

/* ---------------- 初始化 ---------------- */
function initLoader() {
  const loader = document.getElementById('loader');
  if (!loader) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finish = () => {
    loader.classList.add('done');
    document.body.classList.remove('loading');
    observeReveal();
  };
  if (reduced || sessionStorage.getItem('freebird-loaded')) {
    finish();
  } else {
    sessionStorage.setItem('freebird-loaded', '1');
    setTimeout(finish, 1000);
  }
}

function initSearch() {
  const toggle = document.getElementById('searchToggle');
  const panel = document.getElementById('searchPanel');
  const input = document.getElementById('searchInput');
  const results = document.getElementById('searchResults');
  if (!toggle || !panel) return;
  let timer;
  const close = () => panel.classList.remove('open');
  toggle.addEventListener('click', () => {
    panel.classList.toggle('open');
    if (panel.classList.contains('open')) input.focus();
  });
  document.addEventListener('click', (e) => {
    if (!panel.contains(e.target) && e.target !== toggle && !toggle.contains(e.target)) close();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (!q) { results.innerHTML = ''; return; }
    timer = setTimeout(async () => {
      const data = await api.listPosts({ q, limit: 8 });
      results.innerHTML = data.items.length
        ? data.items.map((p) => `<a href="post.html?slug=${encodeURIComponent(p.slug)}">${escapeHtml(p.title)} <span class="dim">· ${formatDate(p.publishedAt)}</span></a>`).join('')
        : '<div style="padding:12px;color:var(--dim);font-size:13px">暂无匹配内容</div>';
    }, 260);
  });
}

function initPageTransitions() {
  const overlay = document.getElementById('pageTransition');
  if (!overlay) return;
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    const href = link.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || link.target === '_blank') return;
    if (!/\.html($|\?)/.test(href) || link.origin && link.origin !== location.origin) return;
    event.preventDefault();
    overlay.classList.add('active');
    setTimeout(() => { location.href = link.href; }, 340);
  });
  window.addEventListener('pageshow', () => overlay.classList.remove('active'));
}

/* 鼠标拖尾：几何碎片（菱形 / 三角 / 方块），替代原来的羽毛 */
function initShardCursor() {
  const canvas = document.getElementById('featherCanvas');
  if (!canvas || !matchMedia('(pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let w, h, dpr;
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.width = innerWidth * dpr;
    h = canvas.height = innerHeight * dpr;
    canvas.style.width = `${innerWidth}px`;
    canvas.style.height = `${innerHeight}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  addEventListener('resize', resize);

  const readPalette = () => {
    const cs = getComputedStyle(document.documentElement);
    return [
      cs.getPropertyValue('--accent').trim() || '#5e72e4',
      cs.getPropertyValue('--accent-2').trim() || '#11b8d4'
    ];
  };
  let colors = readPalette();
  let frame = 0;

  const points = [];
  let last = { x: -100, y: -100 };
  addEventListener('pointermove', (e) => {
    const mouse = { x: e.clientX, y: e.clientY };
    const speed = Math.hypot(mouse.x - last.x, mouse.y - last.y);
    if (speed > 3 && points.length < 30) {
      points.push({
        x: mouse.x, y: mouse.y, life: 1,
        size: 2 + Math.min(speed / 12, 4.5),
        angle: Math.atan2(mouse.y - last.y, mouse.x - last.x),
        spin: (Math.random() - 0.5) * 0.18,
        shape: Math.floor(Math.random() * 3)
      });
    }
    last = mouse;
  }, { passive: true });

  const drawShard = (x, y, angle, size, alpha, color, shape) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    if (shape === 0) {
      ctx.moveTo(0, -size); ctx.lineTo(size * 0.72, 0); ctx.lineTo(0, size); ctx.lineTo(-size * 0.72, 0); ctx.closePath();
    } else if (shape === 1) {
      ctx.moveTo(size, 0); ctx.lineTo(-size * 0.68, -size * 0.78); ctx.lineTo(-size * 0.68, size * 0.78); ctx.closePath();
    } else {
      ctx.rect(-size * 0.55, -size * 0.55, size * 1.1, size * 1.1);
    }
    ctx.fill();
    ctx.restore();
  };

  const tick = () => {
    if (++frame % 60 === 0) colors = readPalette();
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (let i = points.length - 1; i >= 0; i--) {
      const p = points[i];
      p.life -= 0.02;
      p.x += Math.sin(p.life * 8 + i) * 0.2;
      p.y -= 0.24;
      p.angle += p.spin;
      if (p.life <= 0) { points.splice(i, 1); continue; }
      drawShard(p.x, p.y, p.angle, p.size, p.life * 0.5, colors[i % 3 === 0 ? 1 : 0], p.shape);
    }
    requestAnimationFrame(tick);
  };
  tick();
}

function initMisc() {
  const header = document.getElementById('siteHeader');
  const toTop = document.getElementById('toTop');
  const update = () => {
    if (header) header.classList.toggle('scrolled', scrollY > 12);
    if (toTop) toTop.classList.toggle('show', scrollY > 420);
  };
  addEventListener('scroll', update, { passive: true });
  update();
  toTop?.addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));

  const heroVisual = document.querySelector('.hero-visual');
  if (heroVisual && matchMedia('(pointer: fine)').matches) {
    addEventListener('pointermove', (e) => {
      heroVisual.style.setProperty('--px', ((e.clientX / innerWidth) - 0.5).toFixed(3));
      heroVisual.style.setProperty('--py', ((e.clientY / innerHeight) - 0.5).toFixed(3));
    }, { passive: true });
  }

  if (document.querySelector('.article-body:not(.preview-body)')) {
    const bar = document.createElement('div');
    bar.className = 'progress';
    bar.innerHTML = '<span class="progress-mark"></span>';
    document.body.prepend(bar);
    addEventListener('scroll', () => {
      const height = document.documentElement.scrollHeight - innerHeight;
      bar.style.width = `${height > 0 ? Math.min(100, (scrollY / height) * 100) : 0}%`;
    }, { passive: true });
  }
}

export function mountShell(activePage = '') {
  document.body.insertAdjacentHTML('afterbegin', '<a class="skip-link" href="#main">跳到主内容</a>');
  const headerSlot = document.getElementById('shell-header');
  const footerSlot = document.getElementById('shell-footer');
  if (headerSlot) headerSlot.outerHTML = buildHeader(activePage) + `
    <div class="loader" id="loader"><div class="loader-inner">
      <span class="loader-snow" aria-hidden="true">${ornamentSVG('snowflake', 1)}</span>
      ${featherIcon('loader-feather')}
      <div class="loader-title">${SITE}</div><div class="loader-line"></div>
    </div></div>
    <div class="page-transition" id="pageTransition"><span class="transition-mark">${starIcon()}</span></div>
    <canvas id="featherCanvas" aria-hidden="true"></canvas>`;
  if (footerSlot) footerSlot.outerHTML = buildFooter();
  else document.body.insertAdjacentHTML('beforeend', buildFooter());

  initTheme();
  initLoader();
  initSearch();
  initPageTransitions();
  initShardCursor();
  initMisc();
  hydrateFractals(document);
  observeReveal();
  document.documentElement.dataset.booted = '1';
}
