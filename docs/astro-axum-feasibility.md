# Astro + Axum 重写博客可行性验证

**结论：技术上可行，但不建议现在做整体重写。** 两个原型都能跑通，真正的阻塞点不在代码，而在架构与运维：Astro 的按请求 SSR 依赖 JavaScript 运行时，Axum 无法在请求时渲染 Astro；同时现有发布平台只支持 Node.js / Python / Go / 静态站点，不能直接托管 Rust 服务。

## 一、验证方法

在仓库之外的临时目录搭建了两个最小原型，不改动现有站点：

| 原型 | 路径 | 覆盖范围 |
| --- | --- | --- |
| Astro 静态站 | `H:/Dev/_poc_astro_axum/astro-poc` | 首页、归档、文章详情、关于；Markdown 渲染；构建产物 |
| Axum API | `H:/Dev/_poc_astro_axum/axum-api` | SQLite、健康检查、文章列表/详情、登录、发文、留言；同时托管 Astro 产物 |

版本：Astro 6.4.8、marked 18.3.0、axum 0.8.9、rusqlite 0.43（bundled）、Rust 1.99.1、Node 22.22.2。

> Astro 7 要求 Node ≥ 22.23.4，当前本机 22.22.2 无法启动，因此原型固定在 Astro 6；GitHub Actions 使用 Node 24 则不受影响。

### 原型边界（重要）

原型只验证“能否跑通”，**不是生产实现**：

- Axum 端登录使用环境变量明文比对、会话存在内存、无令牌签名/过期、无限流；
- 未实现备份导出/导入、自动快照、留言审核、设置、订阅、阅读统计；
- Astro 端只迁移了 4 类页面，样式为最小化版本，未迁移搜索、动效与后台编辑器；
- 因此下表的时间估算针对“功能对等”，不能按原型代码量直接推算。

## 二、实测数据

### Astro

- 构建 5 个页面耗时 **1.81 秒**（含 Vite 打包）。
- 构建产物 **32 KB / 6 个文件**，公开页面 **0 个 `<script>`**。
- 文章正文已写入静态 HTML：`dist/post/良友电台.html` 中直接包含 `<h1>` 与正文段落，无需 JS 即可被爬虫读取。
- 构建命令在 CI 中执行即可，产物是纯静态文件，GitHub Pages 可直接托管。

### Axum

- `cargo build --release` 冷编译 **52.79 秒**。
- 单文件二进制 **3.5 MB**（含 bundled SQLite）。
- 运行内存：**13.9 MB** 工作集；同机现有 Node 服务实测 **53.2 MB**，约为其 1/4。
- 实测通过：`/api/health`、`/api/posts` 列表/详情、登录、请求体令牌发文（未登录 401）、留言写入、以及用 `ServeDir` 直接托管 Astro 产物（`/` 与文章页均 200）。

### 现有系统规模（迁移面）

- **19 个 API 路由**：文章 CRUD、留言审核、设置、统计、标签、订阅、改密、备份导出/导入、快照生成/恢复、RSS。
- **5 张表**：`posts`、`comments`、`admins`、`settings`、`subscribers`。
- 前端 10 个 JS 模块，含自研 Markdown 渲染器、三模式编辑器、搜索、主题动效。

## 三、关键架构冲突

### 1. Astro SSR 与 Axum 不能直接组合

Astro 的服务端渲染适配器只覆盖 Node、Deno、Cloudflare、Netlify、Vercel、AWS Lambda 等 JS 运行时，**没有 Axum/Rust 适配器**。因此 `Astro + Axum` 只有两种形态：

- **Astro 静态构建（SSG）+ Axum 只提供 API**：可行，但文章页在构建时固化；
- **Astro 客户端渲染 + Axum API**：等价于现在的架构，只是换了模板引擎，SEO 收益消失。

若坚持请求时 SSR，就必须保留 Node/边缘运行时，Axum 无法替代它。

### 2. 发布即生效会变成“发布后等构建”

当前 `post.html?slug=` 是壳页面，发布后立刻通过 API 读取新文章。Astro 预渲染后，新文章没有对应 HTML，必须：

- 发布成功后触发 GitHub Actions 重建（`repository_dispatch`，需长期 PAT），延迟约 1–2 分钟；或
- 保留一个客户端渲染的兜底文章页，但新文章在重建前没有 SEO 收益。

这是迁移后新增的运维依赖，需要明确接受。

### 3. 现有发布平台不支持 Rust

发布工具运行时仅支持 `node / python / go / static`，Rust 项目会被判定为不支持。Axum 上线需要额外选择 Fly.io、Shuttle、Render 等支持容器/二进制的平台，并处理：

- 跨平台构建（Windows 开发 → Linux 运行）；
- 反向代理与 CORS；
- 数据目录持久化（SQLite 文件不能随实例重建丢失）；
- 现有网关注释：会剥离 `Authorization` 与自定义头，令牌仍需走请求体，这套兼容逻辑要重新实现。

## 四、迁移成本估算

| 工作项 | 内容 | 估算 |
| --- | --- | --- |
| Astro 前端 | 5 个页面、主题样式、搜索、RSS/sitemap、后台编辑器页面 | 3–5 人日 |
| Axum API | 19 个路由、鉴权、限流、备份/快照、RSS、测试 | 6–10 人日 |
| 发布流水线 | 重建触发、快照、回滚、双端 CORS | 2–3 人日 |
| 上线与回归 | 数据迁移、灰度、旧链接兼容 | 2–3 人日 |
| **合计** | 单人 | **约 2–3 周**（不含熟悉 Rust 的学习成本） |

风险溢价建议按 30%–50% 预留，主要来自备份/快照等非标准功能的对等实现。

## 五、收益评估

**能得到的：**

- 公开页面零 JS、首屏更快；文章正文进入静态 HTML，SEO 从“空壳”变为可用。
- Rust 服务内存约为 Node 的 1/4，长期资源占用更低。
- 类型安全、编译期检查，重构时回归风险较低。

**得不到或会失去的：**

- 不会自动获得“请求时 SSR”，除非放弃 Axum。
- 发布即时性下降，需要重建流水线。
- 现有 Node 零依赖、单文件启动的部署便利性消失。
- 备份、快照、编辑器等成熟逻辑需要重写并重新验证。

## 六、建议路径

### 推荐：先 Astro，后 Axum（分两步）

1. **第一阶段（建议先做）**：仅把前端迁移到 Astro 静态站，保留现有 Node API。
   - 收益最大、风险最低：解决 SEO 与首屏，不动数据与鉴权。
   - 后台编辑器可先作为 Astro 页面挂载现有 `editor.js`，无需重写。
   - 需要同时决定新文章的重建触发方式。
2. **第二阶段（可选）**：如果确实需要 Rust 的运行成本或技术栈统一，再按现有 API 契约重写 Axum，部署到支持 Rust 的平台，前端只改 `API_BASE`。
   - API 契约保持不变，可灰度切换、随时回退。

### 不建议

- **一次性大爆炸重写**：前端、后端、部署同时更换，故障定位困难，且当前站点功能已稳定。
- **为了“用 Rust”而保留客户端渲染**：付出重写成本却拿不到 SEO 收益。

## 七、验收标准（若进入实施）

- Astro 构建产物在 GitHub Pages 上 5 个页面 200，文章正文出现在 HTML 源码中。
- 发布文章后 ≤ 2 分钟静态页可访问，旧链接 301/兼容。
- Axum 通过现有 15 项自检的等价用例，含鉴权、限流、备份恢复、快照。
- 网关环境下登录、发文、删除、留言审核全部可用（请求体令牌）。
- 回滚方案：DNS/`API_BASE` 切回 Node 服务，静态站回退上一版产物。

## 八、复现方式

```bash
# Astro：安装并构建（Node 22.12+ 或 24）
cd H:/Dev/_poc_astro_axum/astro-poc
npm install
npm run build          # 5 页，约 1.8s，产物在 dist/

# Axum：编译并运行（Windows 示例）
cd H:/Dev/_poc_astro_axum/axum-api
cargo build --release  # 约 53s，产物 target/release/axum-api.exe
ADMIN_PASSWORD=... DB_PATH=... PORT=8090 ./target/release/axum-api.exe
```

---

验证脚本与原型保留在 `H:/Dev/_poc_astro_axum`，未纳入仓库；如需进入实施，可将原型整理为正式工程。
