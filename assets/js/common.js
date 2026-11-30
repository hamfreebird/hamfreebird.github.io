import { api } from './api.js?v=20261130b';

const CFG = window.FREEBIRD_CONFIG || {};
export const EMAIL = CFG.EMAIL || 'freebirdflyinthesky@outlook.com';
export const REPO = CFG.REPO || 'https://github.com/hamfreebird/hamfreebird.github.io';
export const SITE = CFG.SITE_NAME || 'freebird的自留地';
const RSS_URL = CFG.API_BASE
  ? `${CFG.API_BASE}/rss.xml${CFG.API_SHARECODE ? `?sharecode=${encodeURIComponent(CFG.API_SHARECODE)}` : ''}`
  : 'rss.xml';
const THEME_KEY = 'freebird-theme';

export const birdIcon = (cls = '') => `
<svg class="bird ${cls}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
  <g class="wing left"><path d="M15.4 17.6C11.5 9.3 5.6 6.9 2.7 8.4c3.4.6 5.9 3.7 7.3 7.6.7 2 2.4 3.2 5.4 3.4z" fill="currentColor"/></g>
  <g class="wing right"><path d="M16.6 17.6c3.9-8.3 9.8-10.7 12.7-9.2-3.4.6-5.9 3.7-7.3 7.6-.7 2-2.4 3.2-5.4 3.4z" fill="currentColor" opacity=".68"/></g>
  <path d="M13.8 17.2c1-3.1 3.2-4.1 4.5-1.5 1.3 2.6-.2 7.2-3.3 7.2-2.4 0-3.4-2.1-1.2-5.7z" fill="currentColor"/>
  <circle cx="17.2" cy="14.8" r=".8" fill="currentColor" opacity=".25"/>
</svg>`;

export const starIcon = (cls = '') => `
<svg class="star-icon ${cls}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
  <path d="M16 3V29M3 16H29" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>
  <circle cx="16" cy="16" r="2.1" fill="currentColor"/>
  <circle cx="16" cy="16" r=".9" fill="currentColor" opacity=".45"/>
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
    meta.setAttribute('content', mode === 'dark' ? '#0a1222' : '#f4f7fd');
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

/* ---------------- 背景 ---------------- */
function buildSky() {
  const stars = Array.from({ length: 64 }, () => {
    const left = Math.random() * 100;
    const top = Math.random() * 100;
    const dur = (2.5 + Math.random() * 5).toFixed(1);
    return `<i class="star" style="left:${left}%;top:${top}%;--dur:${dur}s;animation-delay:${(Math.random() * 5).toFixed(1)}s"></i>`;
  }).join('');
  const wind = Array.from({ length: 8 }, (_, i) =>
    `<i class="wind" style="top:${8 + i * 11}%;--dur:${(9 + i * 2.2).toFixed(1)}s;--delay:-${(i * 2.7).toFixed(1)}s"></i>`).join('');
  return `<div class="sky" aria-hidden="true"><div class="aurora a1"></div><div class="aurora a2"></div><div class="aurora a3"></div><div class="stars">${stars}</div>${wind}</div><div class="grid-overlay" aria-hidden="true"></div>`;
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
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
      </button>
      <button class="icon-btn theme-toggle" id="themeToggle" aria-label="切换到深色主题" title="切换深浅色">
        <svg class="sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.6v2.1M12 19.3v2.1M4.4 4.4l1.5 1.5M18.1 18.1l1.5 1.5M2.6 12h2.1M19.3 12h2.1M4.4 19.6l1.5-1.5M18.1 5.9l1.5-1.5"/></svg>
        <svg class="moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M20.2 14.4A8.3 8.3 0 0 1 9.6 3.8a8.4 8.4 0 1 0 10.6 10.6z"/></svg>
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
      <p>fly free · write true<br>一块留给风、文字与自由的空地。</p>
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
  <button class="to-top" id="toTop" aria-label="回到顶部" title="回到顶部">${birdIcon('bird-small')}</button>
  <div class="toast" id="toast" role="status" aria-live="polite"></div>`;
}

/* ---------------- 侧栏 ---------------- */
const icons = {
  mail: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="18" height="14" rx="2.4"/><path d="m3.4 7.2 8.6 5.7 8.6-5.7"/></svg>',
  github: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.95 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.85-2.34 4.7-4.57 4.95.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2z"/></svg>',
  rss: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1.4" fill="currentColor" stroke="none"/></svg>'
};

export async function mountSidebar() {
  const aside = document.getElementById('sideCol');
  if (!aside) return;
  aside.innerHTML = `
    <section class="widget profile">
      <div class="avatar">${birdIcon()}</div>
      <h3>freebird</h3>
      <div class="profile-tag">fly free · write true</div>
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
    if (!panel.contains(e.target) && e.target !== toggle) close();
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

function initFeatherCursor() {
  const canvas = document.getElementById('featherCanvas');
  if (!canvas || !matchMedia('(pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = canvas.getContext('2d');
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
  const points = [];
  let mouse = { x: -100, y: -100 }, last = { x: -100, y: -100 };
  addEventListener('pointermove', (e) => {
    mouse = { x: e.clientX, y: e.clientY };
    const speed = Math.hypot(mouse.x - last.x, mouse.y - last.y);
    if (speed > 3 && points.length < 30) {
      points.push({ x: mouse.x, y: mouse.y, life: 1, size: 1.5 + Math.min(speed / 14, 3.6), angle: Math.atan2(mouse.y - last.y, mouse.x - last.x) });
    }
    last = mouse;
  }, { passive: true });
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#5e72e4';
  const drawFeather = (x, y, angle, size, alpha, color) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-size, 0);
    ctx.quadraticCurveTo(0, -size * 0.75, size * 1.5, 0);
    ctx.quadraticCurveTo(0, size * 0.75, -size, 0);
    ctx.fill();
    ctx.restore();
  };
  const tick = () => {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (let i = points.length - 1; i >= 0; i--) {
      const p = points[i];
      p.life -= 0.02;
      p.x += Math.sin(p.life * 8 + i) * 0.22;
      p.y -= 0.32;
      if (p.life <= 0) { points.splice(i, 1); continue; }
      drawFeather(p.x, p.y, p.angle, p.size, p.life * 0.32, accent);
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
    bar.innerHTML = birdIcon('bird-small');
    document.body.prepend(bar);
    addEventListener('scroll', () => {
      const height = document.documentElement.scrollHeight - innerHeight;
      bar.style.width = `${height > 0 ? Math.min(100, (scrollY / height) * 100) : 0}%`;
    }, { passive: true });
  }
}

export function mountShell(activePage = '') {
  document.body.insertAdjacentHTML('afterbegin', `<a class="skip-link" href="#main">跳到主内容</a>${buildSky()}`);
  const headerSlot = document.getElementById('shell-header');
  const footerSlot = document.getElementById('shell-footer');
  if (headerSlot) headerSlot.outerHTML = buildHeader(activePage) + `
    <div class="loader" id="loader"><div class="loader-inner">${birdIcon('loader-bird')}
      <div class="loader-title">${SITE}</div><div class="loader-line"></div></div></div>
    <div class="page-transition" id="pageTransition">${birdIcon()}</div>
    <canvas id="featherCanvas" aria-hidden="true"></canvas>`;
  if (footerSlot) footerSlot.outerHTML = buildFooter();
  else document.body.insertAdjacentHTML('beforeend', buildFooter());

  initTheme();
  initLoader();
  initSearch();
  initPageTransitions();
  initFeatherCursor();
  initMisc();
  observeReveal();
  document.documentElement.dataset.booted = '1';
}
