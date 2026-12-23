# freebird的自留地

一个现代化的双主题个人博客项目：**GitHub Pages 静态前端 + 零依赖 Node.js 后端**。视觉层为数学艺术极简主题（Calculus Paper）：以分形递归（龙曲线 / H 树 / 科赫雪花）为母题的线稿与靛蓝→青渐变面、全站直角、全局等宽字体栈；浅色为冷白纸面、深色为夜蓝墨黑，两套主题均由 CSS 变量驱动。

- 线上站点：<https://hamfreebird.github.io>
- 个人仓库：<https://github.com/hamfreebird/hamfreebird.github.io>
- 联系邮箱：freebirdflyinthesky@outlook.com

> 仓库**不包含任何博客文章内容**。文章、留言与订阅数据由后端保存在运行环境的 `data/blog.db` 中，不会随代码提交到 GitHub。仓库内的 `content/posts.json` 仅保存站点配置，其 `posts` 数组为空，用作未连接后端时的静态快照回退。

## 功能

**前端（GitHub Pages 托管）**

- 首页、文章页、归档页、关于页、后台管理页、404 页
- 浅色 / 深色双主题（默认跟随系统，可手动切换并记忆）、响应式布局、系统级「减少动态效果」适配
- 布局：直角导航、横幅与卡片叠压、主栏文章列表 + 粘性侧栏（作者卡、最近文章、标签云、订阅）；全站装饰短条为中性灰
- 主题动效：首屏荧光点群（132 个「2px 实心点 + 1px 荧光圈」的多色点：靛蓝 / 青 / 亮白，浅色主题为靛蓝 / 青 / 深蓝；在圆形范围内中心密集、边缘稀疏，各自缓慢漂移且整体不旋转；鼠标靠近时附近点变亮并轻微聚拢，远离恢复）、极淡的方格纸面背景（无光晕、无其它背景图形与风线）、几何碎片拖尾、菱形页面转场、阅读进度条、滚动渐入与数字滚动
- Markdown 正文渲染（标题、列表、任务项、引用、代码块、表格、链接与图片），兼容既有 HTML 文章
- 全局搜索、标签筛选、分页、留言、RSS、邮箱订阅（Mailgun 通知 + 一键退订）
- 「freebird / 分形」主题视觉贯穿品牌标识、文案、动效与交互反馈：递归羽枝线稿构成的分形羽毛图标（全站统一替换原飞鸟图标：头像、载入、空状态、留言标题、后台登录等）；分类纯色封面块（dawn 暖白、night 墨蓝、code 青灰、autumn 米棕、default 冷蓝灰）+ 右上角极淡单色分形线稿（dawn→H 树、night→龙曲线、code→H 树网格、autumn→科赫雪花、default→递归路径；放大裁切只露约 1/4，悬停略加深并展开下一层递归），文章详情页头图同步；侧栏雪花与关于页装饰在悬停时展开下一层递归

**后端（Node.js 独立服务）**

- `node:http` + `node:sqlite`，**零第三方依赖**，Node.js ≥ 22.5 即可运行
- 管理员登录（scrypt 密码哈希 + HMAC 签名令牌）、修改密码
- 文章增删改查、草稿/发布切换、搜索、标签、阅读计数
- 后台完整编辑器：可视化 / Markdown / HTML 源码三模式互转、格式工具栏、实时预览、字数与阅读时间统计、Slug 与摘要自动生成、本地草稿自动保存
- 文章正文格式（`markdown` / `html`）随文章持久化，Markdown 渲染器零依赖且对原始 HTML 做转义处理
- 文章列表支持搜索、状态筛选与分页；留言支持状态筛选、全选与批量通过 / 删除
- 留言提交、审核（通过 / 待审 / 删除）、IP 限流与简单内容过滤
- 站点设置、订阅者、统计、RSS 输出、JSON 数据备份与一键恢复
- 同源静态资源托管，因此本地一条命令即可运行完整全栈应用

## 本地运行

```bash
# Node.js >= 22.5
ADMIN_PASSWORD='your-strong-password' npm start
# 打开 http://localhost:8787
```

- 未设置 `ADMIN_PASSWORD` 时，首次启动会生成一个随机密码并打印在终端，请立即修改。
- 管理后台：<http://localhost:8787/admin.html>，默认用户名 `freebird`。
- 其他命令：`npm run check`（端到端自检，使用临时数据目录）、`npm run seed`（从 `content/posts.json` 补充种子文章）、`npm run build:static`（拉取已发布文章生成快照与 RSS/sitemap，Pages 工作流会自动执行）、`npm run hash-password -- '密码'`（生成部署用口令哈希）。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `8787` | 后端监听端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `DATA_DIR` | `./data` | SQLite 数据库、密钥与自动快照目录（已加入 .gitignore） |
| `ADMIN_PASSWORD` | 首次启动随机生成 | 管理员初始密码（优先级低于哈希） |
| `ADMIN_PASSWORD_HASH` | 空 | 形如 `scrypt:<salt>:<hash>` 的口令哈希，用 `npm run hash-password -- '密码'` 生成；不能像摘要那样被当作口令重放 |
| `TOKEN_SECRET` | 回退到口令种子 | 令牌签名密钥；多实例部署时建议显式设置 |
| `TRUST_PROXY` | 空（不采信） | 设为 `1` 时采信 `X-Forwarded-For`；仅在服务确实位于反向代理之后时开启 |
| `TRUST_PROXY_HOPS` | `1` | 右侧受信代理层数，默认取 XFF 最后一项（网关追加的真实地址） |
| `CORS_ORIGIN` | 空（仅同源） | 允许访问 API 的站点来源，多个用英文逗号分隔 |
| `SITE_URL` | 请求 Host | 生成 RSS 与邮件正文绝对链接时使用，线上应设为公开站点地址 |
| `MAILGUN_API_KEY` | 空 | Mailgun API Key；也可写入 `data/mail.config.json`（不建议提交到仓库） |
| `MAILGUN_DOMAIN` | 空 | Mailgun 发信域名，当前为已验证的自有域名 `freebirdflyinthesky.de5.net` |
| `MAILGUN_FROM` | `站点名 <postmaster@域名>` | 发件人显示名与地址 |
| `MAILGUN_API_BASE` | `https://api.mailgun.net` | 美国区 API；欧盟区改为 `https://api.eu.mailgun.net` |
| `API_PUBLIC_URL` | `https://freebird-blog-backend.app.workbuddy.host` | 退订链接使用的后端公网地址 |
| `MAIL_CONFIG_FILE` | `./data/mail.config.json` | 邮件配置文件路径 |

## 部署到 GitHub Pages

1. 仓库已包含 `.github/workflows/pages.yml`，推送到 `master` 或 `main` 后会自动构建并部署静态站点。
2. 在仓库 **Settings → Pages → Build and deployment** 中，将 Source 设为 **GitHub Actions**。
3. 站点静态资源位于仓库根目录，工作流只会复制 `index.html` 等页面、`assets/` 与 `content/` 到 Pages；`server/` 与 `data/` 不会发布。
4. 静态 `rss.xml` / `sitemap.xml` 在构建时根据后端数据生成。工作流每天 18:20 UTC（次日 02:20 CST）定时重建一次；若后端不可达，该次定时构建会中止，避免发布空订阅源或空快照。页脚「RSS 订阅」始终指向实时后端 feed，`/rss.xml` 为构建期快照。

### 静态资源缓存与版本号

GitHub Pages 对静态资源有约 10 分钟的缓存（`Cache-Control: max-age=600`）。发布后，浏览器可能仍持有旧版 CSS / JS，与新版 HTML 混用，导致样式错乱或模块导入失败（页面只剩静态骨架）。

因此 HTML 引用与 ES 模块 `import` 均带有统一的版本号（当前 `?v=20261224b`）。**修改 `assets/` 下的样式或脚本后，请同步提升所有 `?v=` 值**，确保新旧文件不会混用：

```bash
grep -rl "20261224b" --include="*.html" --include="*.js" . | xargs sed -i 's/20261224b/20261225a/g'
```

页面另含 `<noscript>` 提示与 2.5 秒启动兜底：若模块未能执行，会显示“页面脚本未能加载”的刷新提示，而不是留下空白版面。

### 动态后端（已启用）

GitHub Pages 只能托管静态文件，动态能力由独立 Node 服务提供。当前已发布后端服务，前端 `assets/js/config.js` 已配置其地址与访问码：

- 线上站点访问后端时会自动带上访问码；本地 `localhost` 开发则走同源后端，不依赖线上服务。
- 后端已允许来自 `https://hamfreebird.github.io` 与发布服务自身域名的跨域请求（CORS_ORIGIN）。若更换发布域名，需同步更新部署时的 `CORS_ORIGIN`。
- 部分发布平台的网关会剥离或改写 `Authorization` 头：令牌优先通过 `X-Access-Token` 头传递，写请求同时在请求体附带 `access_token` 作为回退；**不再使用查询串传令牌**，避免进入代理日志。
- 部署在反向代理之后时设置 `TRUST_PROXY=1`，否则限流会把所有访客算作同一个网关 IP；直连部署请保持默认关闭，防止伪造 `X-Forwarded-For` 绕过限流。
- **发布前必须先备份**：发布可能创建新的应用沙箱，旧沙箱 `/workspace/data` 中的 SQLite 数据不会自动迁移。请先在后台「数据管理」导出 JSON，发布后再用「导入备份」恢复；切勿在未备份时重新发布。自建部署可把 `DATA_DIR` 指向项目目录之外，降低同步覆盖风险。线上后台「数据管理」会显示当前数据目录，可用于核对。
- 后端在每次写操作后自动生成快照（保留最近 24 份）：启动时若发现数据库为空而快照中有文章，会自动恢复；后台「数据管理」也提供「立即生成快照 / 从最近快照恢复」。
- 管理员账号 `freebird`，密码由部署环境的 `ADMIN_PASSWORD` 提供，不写入本仓库。本地开发同样可用 `ADMIN_PASSWORD=... npm start` 指定。
- 连接成功后，首页数据源标识显示「实时数据 · 后端已连接」，文章、留言与后台管理全部可用；若后端不可达，站点自动回退到静态快照并显示明确提示。
- 如需更换后端地址或访问码，只修改 `assets/js/config.js` 的 `API_BASE` 与 `API_SHARECODE` 后重新发布静态页面即可。

## 邮件通知（Mailgun）

- 发布新文章时（新建即发布，或草稿转为已发布）自动向所有有效订阅者发送通知邮件；编辑已发布文章不会重复发送。
- 后台「邮件通知」面板显示发信配置、有效订阅者数量与待通知文章数，可发送测试邮件，也可用「发送最新文章」按钮强制向全部有效订阅者推送最新一篇；文章列表中的「邮件通知」按钮可对单篇补发或重发。
- 每封邮件包含 `List-Unsubscribe` / `List-Unsubscribe-Post` 头与正文退订链接；退订页由后端 `/unsubscribe?token=…` 直接渲染，不依赖 JavaScript。重复订阅会重新激活原记录。
- 配置优先级：环境变量 > `data/mail.config.json`。该文件已加入 `.gitignore`，静态服务禁止访问 `/data`，备份与快照也不包含它。
- 发信域名 `freebirdflyinthesky.de5.net` 已在 Mailgun 完成验证（SPF、DKIM `krs._domainkey`、tracking CNAME、收信 MX 均 valid，域名状态 active），可向任意邮箱投递。
- Mailgun 的 sandbox 域名只能投递到 Sandbox → Authorized Recipients 中列出的地址，仅作备用；切换域名时同时修改 `MAILGUN_DOMAIN` 与 `MAILGUN_FROM`。
- 发信失败不会回滚文章发布；错误写入服务端日志，可在后台手动补发。

## 目录结构

```text
index.html / post.html / archive.html / about.html / admin.html / 404.html
assets/css/main.css          双主题设计系统（数学艺术极简：直角、等宽、网格图纸背景）
assets/js/fractal.js         分形几何引擎：龙曲线 / H 树 / 科赫雪花、分类淡线封面、首屏荧光点群
assets/js/config.js          站点与后端地址配置
assets/js/api.js             前端 API 客户端（含静态回退）
assets/js/common.js          全站外壳、主题切换、侧栏、搜索、转场
assets/js/{home,post,archive,about,admin}.js
assets/js/markdown.js        零依赖 Markdown 渲染器（浏览器与 Node 共用）
assets/js/editor.js             后台文章编辑器（三模式、工具栏、预览）
content/posts.json           站点配置（posts 为空数组）
server/db.js                 SQLite 结构、认证与种子逻辑
server/api.js                REST API 路由
server/index.js              服务入口
server/static.js             静态资源托管
server/selftest.js           端到端自检
.github/workflows/pages.yml  GitHub Pages 部署
```

## 安全说明

- `data/` 与密钥文件不会进入版本库；请勿将数据库或密钥提交到公开仓库。
- 留言默认进入待审状态，需管理员审核后才公开显示。
- 前端只保存短时效签名令牌；如需更高安全等级，可进一步接入 HTTPS 与域名级 CORS 白名单。

---

freebird的自留地 · freebird fly in the sky~
