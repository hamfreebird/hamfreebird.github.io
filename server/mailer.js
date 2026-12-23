// Mailgun 发信模块：零第三方依赖，使用 HTTP API。
// 配置优先级：环境变量 > data/mail.config.json（本地/部署文件，已被 .gitignore 与静态服务屏蔽）。
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, getSettings } from './db.js';

const CONFIG_FILE = process.env.MAIL_CONFIG_FILE || path.join(ROOT, 'data', 'mail.config.json');

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);

function fileConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch { return {}; }
}

export function mailConfig() {
  const file = fileConfig();
  const domain = String(process.env.MAILGUN_DOMAIN || file.domain || '').trim();
  const settings = getSettings();
  const from = String(process.env.MAILGUN_FROM || file.from || '').trim()
    || (domain ? `${settings.name || 'freebird的自留地'} <postmaster@${domain}>` : '');
  return {
    apiKey: String(process.env.MAILGUN_API_KEY || file.apiKey || '').trim(),
    domain,
    from,
    apiBase: String(process.env.MAILGUN_API_BASE || file.apiBase || 'https://api.mailgun.net').replace(/\/+$/, ''),
    site: String(process.env.SITE_URL || file.site || settings.pages || 'https://hamfreebird.github.io').replace(/\/+$/, ''),
    publicUrl: String(process.env.API_PUBLIC_URL || file.publicUrl || 'https://freebird-blog-backend.app.workbuddy.host').replace(/\/+$/, ''),
    sharecode: String(process.env.API_SHARECODE || file.sharecode || 'APC5TNO3YU').trim()
  };
}

export function mailConfigured() {
  const cfg = mailConfig();
  return Boolean(cfg.apiKey && cfg.domain && cfg.from);
}

export function mailSummary() {
  const cfg = mailConfig();
  return {
    configured: mailConfigured(),
    domain: cfg.domain || '',
    from: cfg.from || '',
    hasKey: Boolean(cfg.apiKey),
    publicUrl: cfg.publicUrl
  };
}

export async function sendMail({ to, subject, html, text, unsubscribeUrl }) {
  const cfg = mailConfig();
  if (!cfg.apiKey || !cfg.domain || !cfg.from) {
    throw Object.assign(new Error('邮件服务未配置'), { code: 'MAIL_NOT_CONFIGURED' });
  }
  const form = new URLSearchParams({ from: cfg.from, to, subject, html, text });
  if (unsubscribeUrl) {
    form.set('h:List-Unsubscribe', `<${unsubscribeUrl}>`);
    form.set('h:List-Unsubscribe-Post', 'List-Unsubscribe=One-Click');
  }
  const authorization = `Basic ${Buffer.from(`api:${cfg.apiKey}`).toString('base64')}`;
  const response = await fetch(`${cfg.apiBase}/v3/${cfg.domain}/messages`, {
    method: 'POST',
    headers: { Authorization: authorization, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
    signal: AbortSignal.timeout(12000)
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { /* 非 JSON 响应按原文处理 */ }
  if (!response.ok) {
    const detail = (data?.message || raw || '').slice(0, 300);
    throw Object.assign(new Error(`Mailgun ${response.status}: ${detail || '发送失败'}`), { status: response.status });
  }
  return data || { ok: true };
}

export function newsletterContent(post, subscriber) {
  const cfg = mailConfig();
  const siteName = getSettings().name || 'freebird的自留地';
  const url = `${cfg.site}/post.html?slug=${encodeURIComponent(post.slug)}`;
  const share = cfg.sharecode ? `&sharecode=${encodeURIComponent(cfg.sharecode)}` : '';
  const unsubscribeUrl = `${cfg.publicUrl}/unsubscribe?token=${encodeURIComponent(subscriber.token)}${share}`;
  const title = escapeHtml(post.title || '新文章');
  const excerpt = escapeHtml(post.excerpt || '');
  const subject = `新文章：${post.title || '来自 freebird 的更新'}`;
  const text = [
    `新文章：${post.title || ''}`,
    '',
    post.excerpt || '',
    '',
    `阅读全文：${url}`,
    '',
    `你收到这封邮件，是因为在 ${siteName} 留下了邮箱。`,
    `退订：${unsubscribeUrl}`
  ].join('\n');
  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#eef2f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;color:#16223a;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid #e3e9f4;border-radius:16px;border-collapse:separate;overflow:hidden;">
        <tr><td style="padding:28px 32px 4px;">
          <div style="font-size:11px;font-weight:700;letter-spacing:.16em;color:#5e72e4;">FREEBIRD · 新文章</div>
          <h1 style="margin:12px 0 10px;font-size:24px;line-height:1.45;font-weight:800;color:#16223a;">${title}</h1>
          <p style="margin:0 0 22px;font-size:14px;line-height:1.85;color:#5f6e88;">${excerpt}</p>
          <a href="${escapeHtml(url)}" style="display:inline-block;padding:11px 22px;border-radius:10px;background:#5e72e4;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;">阅读全文 →</a>
        </td></tr>
        <tr><td style="padding:26px 32px 28px;">
          <div style="border-top:1px solid #e8eef8;padding-top:16px;font-size:12px;line-height:1.8;color:#94a1b6;">
            你收到这封邮件，是因为在 <a href="${escapeHtml(cfg.site)}" style="color:#5e72e4;text-decoration:none;">${escapeHtml(siteName)}</a> 留下了邮箱。<br>
            <a href="${escapeHtml(unsubscribeUrl)}" style="color:#94a1b6;text-decoration:underline;">退订更新</a>
          </div>
        </td></tr>
      </table>
      <div style="max-width:560px;margin:14px auto 0;font-size:11px;line-height:1.7;color:#94a1b6;text-align:center;">${escapeHtml(siteName)} · freebird fly in the sky~</div>
    </td></tr>
  </table>
</body></html>`;
  return { subject, html, text, url, unsubscribeUrl };
}
