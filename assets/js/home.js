import { api } from './api.js?v=20261130c';
import { mountShell, mountSidebar, birdIcon, escapeHtml, formatDate, observeReveal } from './common.js?v=20261130c';

mountShell('home');
mountSidebar();
document.getElementById('emptyBird').innerHTML = birdIcon();

const grid = document.getElementById('postGrid');
const empty = document.getElementById('emptyState');
const chip = document.getElementById('sourceChip');
const tagBar = document.getElementById('tagBar');
let activeTag = '';

function card(p, index) {
  const cover = ['dawn', 'night', 'code', 'autumn'].includes(p.cover) ? p.cover : 'default';
  const url = `post.html?slug=${encodeURIComponent(p.slug)}`;
  return `<article class="post-card reveal" data-delay="${index % 3}">
    <a href="${url}" class="cover" data-cover="${cover}" aria-hidden="true" tabindex="-1">
      <span class="cover-bird">${birdIcon('bird-small')}</span>
    </a>
    <div class="post-body">
      <div class="post-meta">
        ${p.featured ? '<span class="pin">置顶</span>' : ''}
        <span class="cat">${escapeHtml(p.category || '随笔')}</span><i class="dot"></i>
        <time>${formatDate(p.publishedAt)}</time><i class="dot"></i>
        <span>${p.readMinutes || 3} 分钟</span>
      </div>
      <h3><a href="${url}">${escapeHtml(p.title)}</a></h3>
      <p>${escapeHtml(p.excerpt || '暂无摘要')}</p>
      <div class="post-foot">
        <div class="post-tags">${(p.tags || []).slice(0, 3).map((t) =>
          `<a class="tag" href="archive.html?tag=${encodeURIComponent(t)}">#${escapeHtml(t)}</a>`).join('')}</div>
        <a class="read-more" href="${url}">读下去
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
        </a>
      </div>
    </div>
  </article>`;
}

async function loadPosts() {
  const params = { page: 1, limit: 6 };
  if (activeTag) params.tag = activeTag;
  const data = await api.listPosts(params);
  grid.innerHTML = data.items.map(card).join('');
  empty.hidden = data.items.length > 0;
  chip.innerHTML = data.source === 'backend'
    ? '<span class="status-chip live"><i></i> 实时数据</span>'
    : '<span class="status-chip">静态快照</span>';
  observeReveal();
}

function countUp(el, target) {
  if (!el) return;
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / 900);
    el.textContent = Math.round(target * (1 - Math.pow(1 - t, 3))).toLocaleString();
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

(async () => {
  await loadPosts();
  const [stats, tags] = await Promise.all([api.stats(), api.tags()]);
  if (stats) {
    countUp(document.getElementById('statPosts'), stats.posts);
    countUp(document.getElementById('statViews'), stats.views);
    countUp(document.getElementById('statComments'), stats.approvedComments);
  } else {
    ['statPosts', 'statViews', 'statComments'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = '—';
    });
  }
  if (tags.length) {
    tagBar.innerHTML = `<span class="muted" style="font-size:11.5px;letter-spacing:.04em">标签</span>` +
      tags.slice(0, 6).map((t) => `<button class="tag ${activeTag === t.name ? 'active' : ''}" data-tag="${escapeHtml(t.name)}">#${escapeHtml(t.name)} · ${t.count}</button>`).join('') +
      (activeTag ? '<button class="tag" data-tag="">全部</button>' : '');
    tagBar.querySelectorAll('[data-tag]').forEach((btn) => btn.addEventListener('click', () => {
      activeTag = btn.dataset.tag;
      tagBar.querySelectorAll('[data-tag]').forEach((b) => b.classList.toggle('active', b.dataset.tag === activeTag));
      loadPosts();
    }));
  } else {
    tagBar.innerHTML = '';
  }
})();
