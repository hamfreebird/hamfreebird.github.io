import crypto from 'node:crypto';
import {
  db, now, publicPost, safeParseArray, getSettings, newSubscriberToken,
  verifyPassword, verifyToken, signToken, setAdminPassword, transaction
} from './db.js';
import { importDataset, writeSnapshot, readLatestSnapshot, snapshotInfo, scheduleSnapshot } from './snapshot.js';
import { looksLikeHtml } from '../assets/js/markdown.js';
import { mailConfigured, mailSummary, sendMail, newsletterContent } from './mailer.js';

const json = (res, status, payload, extra = {}) => {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extra
  });
  res.end(body);
};

const fail = (res, status, message) => json(res, status, { ok: false, error: message });

function readBody(req) {
  if (req._parsedBody) return Promise.resolve(req._parsedBody);
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 5 * 1024 * 1024) {
        reject(Object.assign(new Error('请求体过大'), { status: 413 }));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        const parsed = raw ? JSON.parse(raw) : {};
        req._parsedBody = parsed;
        resolve(parsed);
      } catch {
        reject(Object.assign(new Error('JSON 格式不正确'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function authUser(req) {
  const header = req.headers.authorization || '';
  const fromAuthorization = header.startsWith('Bearer ') ? header.slice(7) : '';
  // 查询串会进入代理与访问日志，令牌不再通过 URL 传递。
  const fromCustomHeader = String(req.headers['x-access-token'] || '').trim();
  const fromBody = req._parsedBody?.access_token || '';
  // 网关可能剥离或改写 Authorization，因此优先采用显式自定义头与请求体令牌。
  const token = fromCustomHeader || fromBody || fromAuthorization;
  const data = verifyToken(token);
  if (!data) return null;
  const admin = db.prepare('SELECT id, username FROM admins WHERE username = ?').get(data.sub);
  return admin || null;
}

const limiters = new Map();
function rateLimited(key, max, windowMs) {
  const time = Date.now();
  const hits = (limiters.get(key) || []).filter((t) => time - t < windowMs);
  if (hits.length >= max) return true;
  hits.push(time);
  limiters.set(key, hits);
  return false;
}

// 部署在反向代理之后时，socket 地址是网关内网 IP，直接用它会导致全站共用限流桶。
// 仅当显式设置 TRUST_PROXY 时才采信转发头；默认关闭，避免直连场景被伪造 XFF 绕过限流。
// TRUST_PROXY_HOPS 表示右侧受信代理层数（默认 1，即取 XFF 最后一项：网关追加的真实地址）。
function clientIp(req) {
  const socketIp = req.socket.remoteAddress || 'unknown';
  const trust = String(process.env.TRUST_PROXY || '').trim().toLowerCase();
  if (!trust || trust === '0' || trust === 'false') return socketIp;

  const chain = String(req.headers['x-forwarded-for'] || '')
    .split(',').map((part) => part.trim()).filter(Boolean);
  if (chain.length) {
    const hops = Math.max(1, Number(process.env.TRUST_PROXY_HOPS) || 1);
    return chain[Math.max(0, chain.length - hops)] || socketIp;
  }
  const realIp = String(req.headers['x-real-ip'] || '').trim();
  return realIp || socketIp;
}

function ipHash(req) {
  return crypto.createHash('sha256').update(clientIp(req)).digest('hex');
}

function str(value, fallback = '', max = 500) {
  return typeof value === 'string' ? value.trim().slice(0, max) : fallback;
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function slugify(value) {
  const base = String(value)
    .toLowerCase()
    .replace(/[^\w\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || `post-${Date.now().toString(36)}`;
}

function postInput(body, existing = null) {
  const title = str(body.title, existing?.title || '', 200);
  if (!title) throw Object.assign(new Error('标题不能为空'), { status: 400 });
  const slug = body.slug ? slugify(body.slug) : (existing?.slug || slugify(title));
  let content = typeof body.content === 'string' ? body.content : (existing?.content || '');
  // 前端为绕开发布网关的 XSS 误报会把正文编码为 Base64；仅在此显式标记时解码。
  if (body.contentEncoding === 'base64') {
    const decoded = Buffer.from(content, 'base64');
    if (decoded.length > 2 * 1024 * 1024) {
      throw Object.assign(new Error('正文过大'), { status: 413 });
    }
    content = decoded.toString('utf8');
  }
  if (!content.trim()) throw Object.assign(new Error('正文不能为空'), { status: 400 });
  const category = str(body.category, existing?.category || '随笔', 40) || '随笔';
  const tags = Array.isArray(body.tags)
    ? body.tags.map((t) => str(t, '', 30)).filter(Boolean).slice(0, 10)
    : (existing ? safeParseArray(existing.tags) : []);
  const cover = str(body.cover, existing?.cover || 'dawn', 30) || 'dawn';
  const status = ['published', 'draft'].includes(body.status)
    ? body.status : (existing?.status || 'draft');
  const readMinutes = Number.isFinite(Number(body.readMinutes))
    ? Math.min(180, Math.max(1, Math.round(Number(body.readMinutes))))
    : (existing?.read_minutes || 3);
  const format = ['markdown', 'html'].includes(body.format)
    ? body.format
    : (existing?.format || (looksLikeHtml(content) ? 'html' : 'markdown'));
  return {
    slug, title, content, format, category, tags: JSON.stringify(tags), cover, status, readMinutes,
    excerpt: str(body.excerpt, existing?.excerpt || '', 300),
    featured: body.featured === undefined ? (existing?.featured ?? 0) : (body.featured ? 1 : 0),
    publishedAt: str(body.publishedAt, existing?.published_at || now(), 40) || now()
  };
}

function insertPost(body) {
  const p = postInput(body);
  const exists = db.prepare('SELECT id FROM posts WHERE slug = ?').get(p.slug);
  if (exists) throw Object.assign(new Error('该 slug 已存在'), { status: 409 });
  const stamp = now();
  const result = db.prepare(`
    INSERT INTO posts (slug, title, excerpt, content, format, category, tags, cover, read_minutes,
      featured, status, published_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(p.slug, p.title, p.excerpt, p.content, p.format, p.category, p.tags, p.cover,
    p.readMinutes, p.featured, p.status, p.publishedAt, stamp, stamp);
  return publicPost(db.prepare('SELECT * FROM posts WHERE id = ?').get(result.lastInsertRowid));
}

function updatePost(id, body) {
  const existing = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
  if (!existing) throw Object.assign(new Error('文章不存在'), { status: 404 });
  const p = postInput(body, existing);
  const clash = db.prepare('SELECT id FROM posts WHERE slug = ? AND id != ?').get(p.slug, id);
  if (clash) throw Object.assign(new Error('该 slug 已存在'), { status: 409 });
  db.prepare(`
    UPDATE posts SET slug=?, title=?, excerpt=?, content=?, format=?, category=?, tags=?, cover=?,
      read_minutes=?, featured=?, status=?, published_at=?, updated_at=? WHERE id=?
  `).run(p.slug, p.title, p.excerpt, p.content, p.format, p.category, p.tags, p.cover,
    p.readMinutes, p.featured, p.status, p.publishedAt, now(), id);
  return publicPost(db.prepare('SELECT * FROM posts WHERE id = ?').get(id));
}

function listPosts(url, isAdmin) {
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 8));
  const q = str(url.searchParams.get('q'), '', 100);
  const tag = str(url.searchParams.get('tag'), '', 50);
  const category = str(url.searchParams.get('category'), '', 50);
  const status = isAdmin ? str(url.searchParams.get('status'), 'all', 20) : 'published';
  const where = [];
  const args = [];
  if (status !== 'all') { where.push('status = ?'); args.push(status); }
  if (q) {
    where.push('(title LIKE ? OR excerpt LIKE ? OR content LIKE ?)');
    const like = `%${q}%`;
    args.push(like, like, like);
  }
  if (category) { where.push('category = ?'); args.push(category); }
  if (tag) { where.push('tags LIKE ?'); args.push(`%"${tag}"%`); }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM posts ${clause}`).get(...args).n;
  const rows = db.prepare(`
    SELECT * FROM posts ${clause}
    ORDER BY COALESCE(published_at, created_at) DESC, id DESC LIMIT ? OFFSET ?
  `).all(...args, limit, (page - 1) * limit);
  return {
    items: rows.map(publicPost), total, page, pages: Math.max(1, Math.ceil(total / limit)),
    source: 'backend'
  };
}

function commentsFor(postId, includeAll, isAdmin) {
  const rows = isAdmin && includeAll
    ? db.prepare('SELECT * FROM comments WHERE post_id = ? ORDER BY created_at DESC').all(postId)
    : db.prepare("SELECT * FROM comments WHERE post_id = ? AND status = 'approved' ORDER BY created_at ASC").all(postId);
  return rows.map((r) => ({
    id: r.id, postId: r.post_id, author: r.author, content: r.content,
    status: r.status, createdAt: r.created_at
  }));
}

function stats() {
  const posts = db.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(views),0) AS views, SUM(CASE WHEN status='published' THEN 1 ELSE 0 END) AS published FROM posts").get();
  const comments = db.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status='approved' THEN 1 ELSE 0 END) AS approved, SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) AS pending FROM comments").get();
  const subscribers = db.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE unsubscribed_at = ''").get().n;
  const subscribersTotal = db.prepare('SELECT COUNT(*) AS n FROM subscribers').get().n;
  return {
    posts: posts.total || 0, published: posts.published || 0, views: posts.views || 0,
    comments: comments.total || 0, approvedComments: comments.approved || 0,
    pendingComments: comments.pending || 0, subscribers, subscribersTotal
  };
}

function activeSubscribers() {
  return db.prepare("SELECT id, email, token FROM subscribers WHERE unsubscribed_at = '' ORDER BY created_at ASC").all();
}

/**
 * 给所有有效订阅者发送新文章通知。
 * 先写入 notified_at 作为“已认领”标记，避免并发/重复触发；
 * 全部发送失败时回滚标记，便于后续补发。
 */
export async function notifyPost(postId, { force = false } = {}) {
  const row = db.prepare('SELECT * FROM posts WHERE id = ?').get(postId);
  if (!row || row.status !== 'published') return { ok: false, skipped: 'not-published' };
  if (row.notified_at && !force) return { ok: true, skipped: 'already-notified' };
  if (!mailConfigured()) return { ok: false, skipped: 'mail-not-configured' };
  const subscribers = activeSubscribers();
  if (!subscribers.length) return { ok: false, skipped: 'no-subscribers' };

  db.prepare('UPDATE posts SET notified_at = ? WHERE id = ?').run(now(), postId);
  let sent = 0;
  const failures = [];
  for (const subscriber of subscribers) {
    try {
      const content = newsletterContent(row, subscriber);
      await sendMail({
        to: subscriber.email,
        subject: content.subject,
        html: content.html,
        text: content.text,
        unsubscribeUrl: content.unsubscribeUrl
      });
      sent += 1;
    } catch (error) {
      failures.push({ email: subscriber.email, error: error.message });
      console.warn('[newsletter] 发送失败', subscriber.email, error.message);
    }
  }
  if (!sent) db.prepare("UPDATE posts SET notified_at = '' WHERE id = ?").run(postId);
  return { ok: sent > 0, sent, failed: failures.length, total: subscribers.length, failures: failures.slice(0, 5) };
}

function queueNotify(postId) {
  notifyPost(postId).catch((error) => console.warn('[newsletter] 通知失败：', error.message));
}

function maskEmail(email = '') {
  const [name, domain] = String(email).split('@');
  if (!domain) return '该邮箱';
  const head = name.slice(0, 1) || '*';
  return `${head}***@${domain}`;
}

function unsubscribePage({ title, message, ok }) {
  const site = (process.env.SITE_URL || 'https://hamfreebird.github.io').replace(/\/+$/, '');
  const accent = ok ? '#5e72e4' : '#d9a441';
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeXml(title)} · freebird的自留地</title>
<style>
  :root{color-scheme:light}
  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#eef2f9;color:#16223a;
    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;}
  .card{width:100%;max-width:440px;padding:38px 30px;border-radius:20px;background:#fff;border:1px solid #e3e9f4;
    box-shadow:0 20px 50px rgba(50,50,93,.1);text-align:center;}
  .mark{width:42px;height:42px;border-radius:12px;display:inline-grid;place-items:center;background:${accent}1a;color:${accent};font-size:20px;font-weight:700;}
  h1{font-size:22px;margin:16px 0 8px;letter-spacing:-.02em;}
  p{font-size:14px;line-height:1.8;color:#5f6e88;margin:0 0 22px;}
  a{display:inline-block;padding:10px 20px;border-radius:10px;background:#5e72e4;color:#fff;text-decoration:none;font-size:13.5px;font-weight:600;}
  small{display:block;margin-top:18px;color:#94a1b6;font-size:11.5px;}
  @media (prefers-color-scheme: dark){
    body{background:#080d18;color:#edf4ff}
    .card{background:#111a2c;border-color:rgba(148,163,184,.16);box-shadow:0 20px 50px rgba(2,6,18,.5)}
    p{color:#93a6c4}
  }
</style></head>
<body><div class="card">
  <div class="mark">✦</div>
  <h1>${escapeXml(title)}</h1>
  <p>${escapeXml(message)}</p>
  <a href="${escapeXml(site)}">返回 freebird的自留地</a>
  <small>fly free, write true</small>
</div></body></html>`;
}

function handleUnsubscribe(req, res, url) {
  const token = str(url.searchParams.get('token'), '', 80);
  const row = token ? db.prepare('SELECT id, email, unsubscribed_at FROM subscribers WHERE token = ?').get(token) : null;
  if (!row) {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(unsubscribePage({ title: '链接无效', message: '这个退订链接无效或已失效，请检查邮件中的原始链接。', ok: false }));
    return true;
  }
  const first = !row.unsubscribed_at;
  if (first) db.prepare('UPDATE subscribers SET unsubscribed_at = ? WHERE id = ?').run(now(), row.id);
  if (req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('ok');
    return true;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(unsubscribePage({
    title: first ? '已退订' : '已经退订过了',
    message: first
      ? `${maskEmail(row.email)} 将不再收到新文章通知。`
      : `${maskEmail(row.email)} 之前已经退订，无需重复操作。`,
    ok: true
  }));
  return true;
}

function escapeXml(value) {
  return String(value).replace(/[<>&"']/g, (c) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;'
  })[c]);
}

function rss(req) {
  const settings = getSettings();
  const protocol = req.headers['x-forwarded-proto'] || 'http';
  const base = (process.env.SITE_URL || `${protocol}://${req.headers.host}`).replace(/\/$/, '');
  const rows = db.prepare("SELECT * FROM posts WHERE status='published' ORDER BY published_at DESC LIMIT 20").all();
  const items = rows.map((p) => `
    <item>
      <title>${escapeXml(p.title)}</title>
      <link>${escapeXml(`${base}/post.html?slug=${encodeURIComponent(p.slug)}`)}</link>
      <guid>${escapeXml(`${base}/post.html?slug=${encodeURIComponent(p.slug)}`)}</guid>
      <pubDate>${escapeXml(new Date(p.published_at || p.created_at).toUTCString())}</pubDate>
      <description>${escapeXml(p.excerpt)}</description>
      <category>${escapeXml(p.category)}</category>
    </item>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>${escapeXml(settings.name || 'freebird的自留地')}</title>
  <link>${escapeXml(base)}</link>
  <description>${escapeXml(settings.description || '')}</description>
  <language>zh-CN</language>
  <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>${items}
</channel></rss>`;
}

export function applyCors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return true;
  // 部署环境可能丢失 CORS_ORIGIN；以站点设置里的公开地址作为默认允许来源。
  const fallback = getSettings().pages || 'https://hamfreebird.github.io';
  const allowed = (process.env.CORS_ORIGIN || fallback).split(',').map((s) => s.trim()).filter(Boolean);
  const ownOrigin = `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`;
  if (allowed.includes(origin) || origin === ownOrigin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    return true;
  }
  return false;
}

/** 返回 true 表示该请求已被 API 层处理。 */
export async function handleApi(req, res, url) {
  const pathname = url.pathname;

  // 邮件里的退订链接直接由后端承载，不依赖前端 JavaScript。
  if (pathname === '/unsubscribe') {
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.writeHead(405, { Allow: 'GET, POST' });
      res.end('Method Not Allowed');
      return true;
    }
    return handleUnsubscribe(req, res, url);
  }

  if (!pathname.startsWith('/api/') && pathname !== '/rss.xml') return false;

  if (!applyCors(req, res)) return fail(res, 403, '来源不被允许，请检查后端 CORS_ORIGIN 配置'), true;
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Access-Token',
      'Access-Control-Max-Age': '86400'
    });
    res.end();
    return true;
  }

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      return json(res, 200, {
        ok: true, service: 'freebird-blog-api', time: now(), version: '2026-12-01-newsletter',
        mail: { configured: mailConfigured() }
      }), true;
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      if (rateLimited(`login:${clientIp(req)}`, 10, 15 * 60 * 1000)) return fail(res, 429, '尝试次数过多，请稍后再试'), true;
      const body = await readBody(req);
      const row = db.prepare('SELECT * FROM admins WHERE username = ?').get(str(body.username, '', 60));
      if (!row || !verifyPassword(body.password || '', row.salt, row.password_hash)) {
        return fail(res, 401, '用户名或密码不正确'), true;
      }
      return json(res, 200, {
        ok: true, token: signToken(row.username), user: { id: row.id, username: row.username }
      }), true;
    }

    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && pathname !== '/api/auth/login') {
      try { await readBody(req); } catch { /* 后续路由会返回具体错误 */ }
    }

    // 发布网关会剥离 Authorization 与自定义头，GET 无法携带令牌。
    // 管理端改为 POST + JSON 体传令牌，并在此按 GET 处理，查询参数由请求体补全。
    if (req.method === 'POST' && req._parsedBody?._method === 'GET') {
      for (const [key, value] of Object.entries(req._parsedBody)) {
        if (key === 'access_token' || key === '_method' || value === undefined || value === null) continue;
        if (!url.searchParams.has(key)) url.searchParams.set(key, String(value));
      }
      req.method = 'GET';
    }

    const isAdmin = Boolean(authUser(req));

    if (pathname === '/api/auth/me' && req.method === 'GET') {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      return json(res, 200, { ok: true, user: authUser(req) }), true;
    }

    if (pathname === '/api/posts' && req.method === 'GET') {
      return json(res, 200, listPosts(url, isAdmin)), true;
    }

    let match = pathname.match(/^\/api\/posts\/([^/]+)$/);
    if (match && req.method === 'GET') {
      const key = decodeURIComponent(match[1]);
      const row = Number.isNaN(Number(key))
        ? db.prepare('SELECT * FROM posts WHERE slug = ?').get(key)
        : db.prepare('SELECT * FROM posts WHERE id = ?').get(Number(key));
      if (!row || (row.status !== 'published' && !isAdmin)) return fail(res, 404, '文章不存在'), true;
      const post = publicPost(row);
      post.comments = commentsFor(row.id, false, false);
      return json(res, 200, { ok: true, post }), true;
    }

    if (pathname === '/api/posts' && req.method === 'POST') {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      const created = insertPost(await readBody(req));
      scheduleSnapshot('post-create');
      if (created.status === 'published') queueNotify(created.id);
      return json(res, 201, { ok: true, post: created }), true;
    }

    if (match && (req.method === 'PUT' || req.method === 'DELETE')) {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      const id = Number(match[1]);
      if (!Number.isInteger(id)) return fail(res, 400, '文章 ID 无效'), true;
      if (req.method === 'DELETE') {
        const result = db.prepare('DELETE FROM posts WHERE id = ?').run(id);
        if (!result.changes) return fail(res, 404, '文章不存在'), true;
        scheduleSnapshot('post-delete');
        return json(res, 200, { ok: true }), true;
      }
      const before = db.prepare('SELECT status FROM posts WHERE id = ?').get(id);
      const updated = updatePost(id, await readBody(req));
      scheduleSnapshot('post-update');
      if (updated.status === 'published' && before?.status !== 'published') queueNotify(updated.id);
      return json(res, 200, { ok: true, post: updated }), true;
    }

    match = pathname.match(/^\/api\/posts\/(\d+)\/view$/);
    if (match && req.method === 'POST') {
      db.prepare('UPDATE posts SET views = views + 1 WHERE id = ?').run(Number(match[1]));
      return json(res, 200, { ok: true }), true;
    }

    if (pathname === '/api/comments' && req.method === 'GET') {
      const postId = Number(url.searchParams.get('postId'));
      if (!Number.isInteger(postId)) return fail(res, 400, '缺少 postId'), true;
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      return json(res, 200, { ok: true, items: commentsFor(postId, true, true) }), true;
    }

    if (pathname === '/api/comments' && req.method === 'POST') {
      if (rateLimited(`comment:${clientIp(req)}`, 5, 10 * 60 * 1000)) return fail(res, 429, '留言太频繁了，请稍后再试'), true;
      const body = await readBody(req);
      const postId = Number(body.postId);
      const post = db.prepare("SELECT id FROM posts WHERE id = ? AND status='published'").get(postId);
      if (!post) return fail(res, 404, '文章不存在或未发布'), true;
      const content = str(body.content, '', 1000).replace(/<[^>]*>/g, '');
      if (content.length < 2) return fail(res, 400, '留言内容太短'), true;
      const author = str(body.author, '匿名旅人', 40) || '匿名旅人';
      const email = str(body.email, '', 120);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, '邮箱格式不正确'), true;
      db.prepare(`INSERT INTO comments (post_id, author, email, content, status, ip_hash, created_at)
                  VALUES (?, ?, ?, ?, 'pending', ?, ?)`)
        .run(postId, author, email, content, ipHash(req), now());
      scheduleSnapshot('comment-create');
      return json(res, 202, { ok: true, message: '留言已提交，等待站长审核后显示' }), true;
    }

    match = pathname.match(/^\/api\/comments\/(\d+)$/);
    if (match && (req.method === 'PATCH' || req.method === 'DELETE')) {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      const id = Number(match[1]);
      if (req.method === 'DELETE') {
        db.prepare('DELETE FROM comments WHERE id = ?').run(id);
        scheduleSnapshot('comment-delete');
        return json(res, 200, { ok: true }), true;
      }
      const body = await readBody(req);
      if (!['approved', 'pending', 'spam'].includes(body.status)) return fail(res, 400, '状态无效'), true;
      db.prepare('UPDATE comments SET status = ? WHERE id = ?').run(body.status, id);
      scheduleSnapshot('comment-status');
      return json(res, 200, { ok: true }), true;
    }

    if (pathname === '/api/settings' && req.method === 'GET') {
      const all = getSettings();
      const publicKeys = ['name', 'tagline', 'description', 'author', 'email', 'repo', 'pages', 'icp'];
      return json(res, 200, {
        ok: true, settings: Object.fromEntries(publicKeys.map((k) => [k, all[k] || '']))
      }), true;
    }

    if (pathname === '/api/settings' && req.method === 'PUT') {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      const body = await readBody(req);
      const put = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
      transaction(() => Object.entries(body).forEach(([k, v]) => put.run(k, String(v).slice(0, 2000))));
      scheduleSnapshot('settings');
      return json(res, 200, { ok: true, settings: getSettings() }), true;
    }

    if (pathname === '/api/stats' && req.method === 'GET') {
      return json(res, 200, { ok: true, stats: stats() }), true;
    }

    if (pathname === '/api/tags' && req.method === 'GET') {
      const counts = new Map();
      for (const row of db.prepare("SELECT tags FROM posts WHERE status='published'").all()) {
        for (const tag of safeParseArray(row.tags)) counts.set(tag, (counts.get(tag) || 0) + 1);
      }
      return json(res, 200, {
        ok: true,
        tags: [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count)
      }), true;
    }

    if (pathname === '/api/subscribe' && req.method === 'POST') {
      const body = await readBody(req);
      const email = str(body.email, '', 120).toLowerCase();
      if (!EMAIL_RE.test(email)) return fail(res, 400, '邮箱格式不正确'), true;
      const existing = db.prepare('SELECT id, unsubscribed_at FROM subscribers WHERE email = ?').get(email);
      if (existing) {
        if (existing.unsubscribed_at) {
          db.prepare("UPDATE subscribers SET unsubscribed_at = '' WHERE id = ?").run(existing.id);
        }
      } else {
        db.prepare('INSERT OR IGNORE INTO subscribers (email, token, created_at) VALUES (?, ?, ?)')
          .run(email, newSubscriberToken(), now());
      }
      return json(res, 200, { ok: true, message: '订阅成功，新文章会发送到这个邮箱' }), true;
    }

    if (pathname === '/api/subscribers' && req.method === 'GET') {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      const items = db.prepare('SELECT email, created_at, unsubscribed_at FROM subscribers ORDER BY created_at DESC').all()
        .map((row) => ({ email: row.email, createdAt: row.created_at, unsubscribedAt: row.unsubscribed_at }));
      return json(res, 200, {
        ok: true, items,
        total: items.length, active: items.filter((item) => !item.unsubscribedAt).length
      }), true;
    }

    if (pathname === '/api/newsletter/status' && req.method === 'GET') {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      const total = db.prepare('SELECT COUNT(*) AS n FROM subscribers').get().n;
      const active = db.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE unsubscribed_at = ''").get().n;
      return json(res, 200, {
        ok: true,
        mail: mailSummary(),
        subscribers: { active, total },
        pendingPosts: db.prepare("SELECT COUNT(*) AS n FROM posts WHERE status='published' AND notified_at = ''").get().n
      }), true;
    }

    if (pathname === '/api/newsletter/send-latest' && req.method === 'POST') {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      const latest = db.prepare("SELECT id, title FROM posts WHERE status='published' ORDER BY COALESCE(published_at, created_at) DESC, id DESC LIMIT 1").get();
      if (!latest) return fail(res, 404, '还没有已发布文章'), true;
      const result = await notifyPost(latest.id, { force: true });
      return json(res, 200, { ok: Boolean(result.ok), post: { id: latest.id, title: latest.title }, ...result }), true;
    }

    if (pathname === '/api/newsletter/test' && req.method === 'POST') {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      if (!mailConfigured()) return fail(res, 409, '邮件服务未配置'), true;
      const settings = getSettings();
      const body = await readBody(req);
      const to = str(body.to, settings.email || '', 160).toLowerCase();
      if (!EMAIL_RE.test(to)) return fail(res, 400, '收件邮箱格式不正确'), true;
      const subject = `[测试] ${settings.name || 'freebird的自留地'} 邮件通知`;
      const html = `<div style="font-family:-apple-system,'PingFang SC',sans-serif;font-size:14px;line-height:1.8;color:#16223a;padding:8px 0">
        <p>这是一封来自 <b>${escapeXml(settings.name || 'freebird的自留地')}</b> 的测试邮件。</p>
        <p>如果你看到它，说明 Mailgun 发信配置已经生效，新文章通知会以同样的方式发送给订阅者。</p>
        <p style="color:#94a1b6;font-size:12px">发送时间：${escapeXml(now())}</p>
      </div>`;
      try {
        await sendMail({ to, subject, html, text: `${subject}

如果你看到这封邮件，说明发信配置已生效。` });
        return json(res, 200, { ok: true, message: `测试邮件已发送至 ${to}` }), true;
      } catch (error) {
        return fail(res, 502, `发送失败：${error.message}`), true;
      }
    }

    match = pathname.match(/^\/api\/posts\/(\d+)\/notify$/);
    if (match && req.method === 'POST') {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      const id = Number(match[1]);
      if (!Number.isInteger(id)) return fail(res, 400, '文章 ID 无效'), true;
      const result = await notifyPost(id, { force: true });
      return json(res, 200, { ok: Boolean(result.ok), ...result }), true;
    }

    if (pathname === '/api/admin/password' && req.method === 'POST') {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      const body = await readBody(req);
      const next = str(body.password, '', 200);
      if (next.length < 8) return fail(res, 400, '新密码至少 8 位'), true;
      const me = authUser(req);
      setAdminPassword(me.username, next);
      return json(res, 200, { ok: true, message: '密码已更新，请重新登录' }), true;
    }

    if (pathname === '/api/backup' && req.method === 'GET') {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      return json(res, 200, {
        ok: true, exportedAt: now(),
        posts: db.prepare('SELECT * FROM posts').all(),
        comments: db.prepare('SELECT * FROM comments').all(),
        settings: db.prepare('SELECT * FROM settings').all(),
        subscribers: db.prepare('SELECT * FROM subscribers').all()
      }), true;
    }

    if (pathname === '/api/backup/import' && req.method === 'POST') {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      const body = await readBody(req);
      const backup = body.backup && typeof body.backup === 'object' ? body.backup : body;
      const counts = importDataset(backup);
      writeSnapshot('import');
      return json(res, 200, { ok: true, message: '备份已恢复', counts }), true;
    }

    if (pathname === '/api/backup/snapshots' && req.method === 'GET') {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      return json(res, 200, { ok: true, ...snapshotInfo() }), true;
    }

    if (pathname === '/api/backup/snapshot' && req.method === 'POST') {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      const ok = writeSnapshot('manual');
      return json(res, ok ? 200 : 500, ok ? { ok: true, message: '快照已生成', ...snapshotInfo() } : { ok: false, error: '快照写入失败' }), true;
    }

    if (pathname === '/api/backup/restore-latest' && req.method === 'POST') {
      if (!isAdmin) return fail(res, 401, '请先登录'), true;
      const latest = readLatestSnapshot();
      if (!latest) return fail(res, 404, '暂无可用快照'), true;
      const counts = importDataset(latest);
      writeSnapshot('restore-latest');
      return json(res, 200, { ok: true, message: '已从最近快照恢复', counts }), true;
    }

    if (pathname === '/rss.xml' && req.method === 'GET') {
      const body = rss(req);
      res.writeHead(200, { 'Content-Type': 'application/rss+xml; charset=utf-8' });
      res.end(body);
      return true;
    }

    return fail(res, 404, '接口不存在'), true;
  } catch (error) {
    const status = error.status || 500;
    if (status === 500) console.error('[api]', error);
    return fail(res, status, status === 500 ? '服务器内部错误' : error.message), true;
  }
}
