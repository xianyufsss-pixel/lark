# 云雀 Lark

自建的图床与云端相册。参考 [兰空图床 Lsky Pro](https://lsky.pro) 的产品模型，围绕 **驱动 / 储存 / 角色组 / 参数化云处理** 四个抽象构建，图片存在自己的服务器或对象存储里。

![未登录首页](docs/screenshot-home.png)

未登录首页：站点介绍、直接上传与最新公开图片。登录后是图片库：

![图片库](docs/screenshot-dashboard.png)

![管理后台](docs/screenshot-admin.png)

<sub>分享页与后台：`docs/screenshot-share.png`、`docs/screenshot-shares.png`</sub>

![游客上传](docs/screenshot-upload.png)

## 特性

**上传与存储**

- 拖拽、粘贴、多选、队列与进度；MD5 秒传去重
- 本地磁盘 + 任意 S3 兼容对象存储（阿里云 OSS、腾讯云 COS、七牛 Kodo、MinIO、Cloudflare R2、Backblaze B2）
- 存储策略可增删改、测试连通性、绑定角色组、自定义路径模板
- 一键迁移：把整个存储的图片搬到另一个存储（`pnpm migrate`）

**图片管理**

- 瀑布流、搜索、相册、批量操作、回收站（软删 / 恢复 / 彻底删除）
- 私有图片鉴权，仅本人与管理员可见
- 一键复制直链 / Markdown / HTML / BBCode

**图片处理（URL 参数，实时生成）**

| 参数 | 说明 | 示例 |
|---|---|---|
| `w` / `h` | 目标宽高，16–4096 | `?w=800` |
| `fit` | `cover` / `contain` / `inside` / `fill` | `?w=800&h=600&fit=cover` |
| `q` | 质量 40–100 | `?q=90` |
| `f` | `webp` / `avif` / `jpeg` / `png` | `?f=avif` |
| `p` | 预设 `thumb` / `sm` / `md` / `lg` | `?p=thumb` |
| `blur` | 高斯模糊 0.3–50 | `?blur=8` |
| `sharpen` | 锐化 0.5–10 | `?sharpen=2` |
| `rotate` | 90 / 180 / 270 | `?rotate=90` |
| `gray` | 去色 | `?gray=1` |
| `gravity` | cover 裁剪重心 | `?fit=cover&gravity=north` |

变体首次访问时生成并落盘，响应带 `immutable` 缓存头，CDN 可直接缓存。

**广场与公开主页**

- 广场 `/explore`：公开图片瀑布流，支持搜索、最新 / 随机排序、滚动加载
- 图片详情 `/p/[id]`：大图、作者、尺寸与直链 / Markdown / HTML / BBCode，附作者其他作品
- 用户主页 `/u/[id]`：公开图片与公开相册，未登录可浏览
- 隐私规则：私有图片、私有相册与加密相册中的图片都不进入广场；作者可随时把图片改为私有
- 广场开关在后台「设置 → 站点」中，可整体关闭或只关首页展示

**游客上传**

- 公开页 `/upload`：拖拽、粘贴、多选，传完直接复制直链 / Markdown / HTML
- 内置独立访客账号，图片可在后台「用户 → 游客 → 查看图片」集中管理
- 按 IP 限流与每日次数、单张大小、格式白名单、保留期，全部复用角色组配置
- 可选算术验证码（一次验证可传 5 张），默认不开，被刷时再开

**分享与防护**

- 分享链接：图片或整本相册，支持访问密码、有效期、访问次数上限、随时停用
- 独立分享页，含下载按钮；私有图片也能安全分享
- 防盗链：Referer 白名单（支持 `*.example.com`），可设置是否放行空 Referer
- 签名直链：`?e=<过期时间>&s=<HMAC>`，适合开启防盗链后给外部站点引用
- 水印：文字或图片水印，支持位置、透明度、尺寸、边距、平铺；GIF 自动跳过

**多用户与后台**

- 角色组控制容量、单文件大小、每分钟/每日上传次数、格式白名单、可用存储
- 用户管理：改角色组、停用、设为管理员、重置密码
- 系统设置：站点名称、开放注册、默认角色组、防盗链、水印
- 后台概览：图片/容量/用户/分享统计、近 7 天趋势、存储分布、审计日志
- 开放 API：Bearer 令牌；上传接口响应结构与兰空 v2 对齐，PicGo / Typora / Obsidian 可直接接入

**安全**

magic number 校验、像素炸弹防护（1 亿像素上限）、EXIF 剥离、私有图鉴权、令牌只存哈希、存储凭据 AES-256-GCM 加密落库、密码 scrypt 加盐。

## 技术栈

Next.js 15（App Router）· TypeScript · Tailwind CSS 4 · SQLite + Drizzle ORM · sharp（libvips）· S3 SDK

单机自托管设计：不依赖 Redis 和外部队列，`docker compose up` 即可跑起来。

## 快速开始

```bash
pnpm install
cp .env.example .env      # 可选，不配置也能跑
pnpm dev
```

打开 http://localhost:3000 ，使用初始管理员登录：

```
邮箱：admin@lark.local
密码：lark1234
```

> 首次启动会自动建库、建默认角色组、本地存储与管理员账号，无需手动迁移。**登录后请先在设置里改密码。**

### 环境变量

| 变量 | 说明 |
|---|---|
| `LARK_SECRET` | 会话签名与凭据加密密钥。不设置会在 `data/.secret` 自动生成，**迁移服务器时务必一起带走** |
| `LARK_DATA_DIR` | 数据目录，默认 `./data` |
| `LARK_PUBLIC_URL` | 图片对外基地址，例如 `https://img.example.com` |
| `LARK_X_ACCEL` | 设为 `1` 时本地存储改用 Nginx `X-Accel-Redirect` 直发文件 |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | 首次启动创建的管理员账号 |
| `DATABASE_PATH` | 兼容旧配置，一般不用改 |
| `DATABASE_URL` / `LARK_DB_ENGINE` | 目标数据库引擎（sqlite/postgres/mysql），用于配置识别与迁移导出；运行时默认仍是嵌入式 SQLite，详见下方「多数据库引擎」 |
| `LARK_WORKER_POLL_MS` | Worker 轮询间隔，默认 1500ms |
| `LARK_KEEP_BACKUPS` | 调度器保留的每日备份份数，默认 7 |

### Docker

```bash
docker compose up -d --build
```

Compose 启动三个服务：`lark`（Web）、`worker`（队列消费）、`scheduler`（计划任务）。`data/` 通过 volume 持久化，升级只需重建镜像。Worker 可水平扩容：`docker compose up -d --scale worker=3`。

### 队列与计划任务

Web 进程只负责收流与写元数据，重活交给独立进程（基于 SQLite 的轻量队列，零 Redis 依赖）：

```bash
pnpm worker            # 常驻消费 jobs 表：变体预热 / 异步审核 / AI 标签 / Webhook 投递
pnpm worker:once       # 跑一轮即退出（可由系统 cron 每分钟触发）
pnpm scheduler         # 常驻调度：清理(30min) / 存储巡检(10min) / 队列回收(1h) / 每日备份
pnpm scheduler:once    # 立即执行一轮全部计划任务
```

管理员可在后台「队列」面板查看待处理/运行中/失败任务，手动入队或回收超时任务。

### 多数据库引擎

运行时主引擎为嵌入式 SQLite（零配置、同步 API、单机自托管）。需要迁移到 PostgreSQL / MySQL 时：

```bash
pnpm db:migrate-engine postgres   # 生成 data/migrate-postgres-*.sql
pnpm db:migrate-engine mysql      # 生成 data/migrate-mysql-*.sql
```

脚本以运行时 DDL 为唯一事实来源，转译出目标方言建表语句（自增主键、类型、索引、增量列全部适配），并导出全部数据为 INSERT。生成后用目标库客户端执行即可：

```bash
psql "$DATABASE_URL" -f data/migrate-postgres-*.sql
mysql -u <user> -p <db> < data/migrate-mysql-*.sql
```

> 架构取舍：应用层查询层保持 SQLite 同步 API（112 个模块依赖），因此 PostgreSQL/MySQL 作为「完整数据迁移目标」支持，而非运行时热切换。需要运行时切换的项目可基于生成的方言 DDL + drizzle 异步驱动做二次适配。

## 生产部署要点

**1. 让 Nginx 直发本地图片**

Node 进程搬运大文件会拖垮并发。开启 `LARK_X_ACCEL=1` 后，应用只做鉴权并返回内部重定向：

```nginx
location /__storage/ {
    internal;
    alias /app/data/storage/;
}

location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $host;
}
```

**2. 缓存**

`/i/` 下的原图带 `max-age=604800`，带参数的变体带 `immutable`。可在 Nginx 或 CDN 上再加一层，命中后不落到应用。

**3. 备份**

备份 `data/` 目录即可（含 SQLite 数据库、原图、变体缓存、密钥）。对象存储上的图片由云厂商负责。

**4. 图片链接的域名**

应用按 `X-Forwarded-Host` → `Host` → `Referer` 的顺序推断对外地址，并自动跳过 `127.0.0.1`、`10.x`、`192.168.x` 等内网地址。若反代把 Host 全改写成内网地址，建议直接固定域名：

```bash
LARK_PUBLIC_URL=https://img.example.com
```

**5. 演示模式（不要用于生产）**

`LARK_DEMO=1` 会让所有请求自动以管理员身份通过，用于在无法携带 Cookie 的场景（如带访问码的预览代理）里公开展示。开启后任何人都能读写该实例，请勿用于正式环境。

## 存储迁移

后台可以随时新增存储并切换默认值，历史图片留在原存储。需要整体搬迁时：

```bash
pnpm migrate --from 1 --to 2 --dry-run   # 先看清单
pnpm migrate --from 1 --to 2             # 执行
```

脚本逐张「读取 → 写入目标 → 更新数据库 → 删除旧文件」，中途失败可重复执行。

## API

完整文档见站内 `/docs`，要点：

- 认证：`Authorization: Bearer 1|xxx`，令牌在「设置 → API 令牌」创建
- 上传：`POST /api/v2/upload`，字段 `file`，可选 `album_id`、`storage_id`、`is_public`
- 图片：`GET/PATCH/DELETE /api/v2/images[/:id]`，批量 `DELETE /api/v2/images`
- 分享：`POST /api/v2/shares`（`image_id` 或 `album_id`、`password`、`expires_in`、`max_views`）
- 签名：`POST /api/v2/sign`（`image_id`、`ttl`）
- 兼容 v1：`POST /api/v1/tokens` 用邮箱密码换令牌

```bash
curl -X POST http://localhost:3000/api/v2/upload \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@photo.jpg"
```

## 目录结构

```
src/
  app/
    (app)/            控制台：图片库、设置、管理后台
    api/v2/           业务接口（上传、图片、相册、分享、签名、后台）
    api/v1/tokens     兰空 v1 兼容的换 token 接口
    i/[...key]        图片出口（鉴权、防盗链、变体渲染）
    s/[token]/        分享页与图片 / 下载出口
    docs/             接口文档页
  lib/
    drivers.ts        存储驱动（本地 / S3）
    imaging.ts        参数解析与变体渲染
    watermark.ts      水印合成
    signing.ts        签名 URL 与 Referer 校验
    settings.ts       站点设置（带短缓存）
    shares.ts         分享令牌与密码校验
    guest.ts          游客身份、角色组与验证码
    upload-core.ts    上传主流程（鉴权后共用）
    gallery.ts        广场可见性规则与公开列表查询
  scripts/
    seed.ts           初始化数据
    migrate.ts        存储迁移
```

## 路线图

已完成：

- [x] 存储驱动抽象与多存储管理（本地 + S3 兼容：OSS / COS / MinIO / R2 / B2）
- [x] 参数化云处理 + 变体缓存（w/h/fit/q/f/blur/sharpen/rotate/gray/gravity/预设）
- [x] 角色组、配额、上传频率、格式白名单、可用存储
- [x] 分享链接（密码 / 有效期 / 次数）、相册分享
- [x] 相册公开页与访问密码（/a/[id]）
- [x] 打包下载（相册 / 选中图片 / 按用户导出 zip）
- [x] 图片保留期与到期清理（进程内定时 + pnpm cleanup）
- [x] 角色组权限开关（公开图 / 相册密码 / 下载原图）
- [x] 游客上传（公开页 /upload、独立访客账号、IP 限流、可选验证码）
- [x] 图片广场、图片详情页、用户主页与未登录首页
- [x] 防盗链与 HMAC 签名直链
- [x] 水印（文字 / 图片 / 平铺）
- [x] 存储迁移、回收站、审计日志

待补（自用 / 团队场景优先）：

- [x] WebDAV / SFTP / FTP 驱动（NAS、家庭服务器场景）
- [x] 七牛 / 又拍云驱动（非 S3 协议）
- [x] 异步处理队列（pnpm worker，变体预热 / 异步审核 / AI 标签 / Webhook）
- [x] 已有图片批量重新处理（含云处理参数）
- [x] 邮箱验证与找回密码
- [x] 每小时 / 每周 / 每月上传限额、并发上传数

待补（对外运营才需要）：

- [ ] 内容审核（阿里云 / 腾讯云 / 百度 / NSFW.js / ModerateContent）
- [ ] 细粒度权限开关（公开图、重新处理、相册密码）
- [ ] 游客组与角色组绑定多个邮件 / 短信 / 支付驱动
- [ ] 社会化登录（GitHub / QQ / OAuth2 / OIDC）
- [ ] 套餐、订单、优惠券、在线支付
- [ ] 工单、反馈、举报、违规记录、公告、独立页面
- [ ] 主题系统
- [ ] OpenAPI 规范与接口补齐（兰空 100+，当前 22 个路由）

不做：

- [ ] AI 图片润色 / 自动打标 / 自动描述（需外部模型账单，与自用场景无关）
- [ ] 多实例水平扩展（当前单机 SQLite + 进程内限流，够用到数千张/日）

## 许可

MIT
