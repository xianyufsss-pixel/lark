# 云雀 Lark

自建的图床与云端相册。参考 [兰空图床 Lsky Pro](https://lsky.pro) 的产品模型，围绕 **驱动 / 储存 / 角色组 / 参数化云处理** 四个抽象构建，图片存在自己的服务器或对象存储里。

![图片库](docs/screenshot-dashboard.png)

## 特性

- **多存储**：本地磁盘 + 任意 S3 兼容对象存储（阿里云 OSS、腾讯云 COS、MinIO、Cloudflare R2、Backblaze B2）
- **参数化图片处理**：`?w=800&f=webp` 按需生成变体，落盘缓存 + CDN 长期缓存，不改原图
- **上传体验**：拖拽、粘贴、多选、队列与进度；MD5 秒传去重
- **图片管理**：瀑布流、搜索、批量操作、相册、回收站
- **外链**：一键复制直链 / Markdown / HTML / BBCode
- **多用户**：角色组控制容量、单文件大小、格式白名单、上传频率
- **开放 API**：Bearer 令牌；上传接口响应结构与兰空 v2 对齐，PicGo / Typora 可直接接入
- **安全**：magic number 校验、像素炸弹防护、EXIF 剥离、私有图鉴权、令牌只存哈希、存储凭据 AES-256-GCM 加密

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

> 首次启动会自动创建数据库、默认角色组、本地存储与管理员账号，无需手动迁移。**登录后请先在设置里改密码。**

生产环境：

```bash
pnpm build && pnpm start
```

### Docker

```bash
docker compose up -d --build
```

数据（数据库、原图、变体缓存）全部落在 `./data`，备份这个目录即可。

## 环境变量

| 变量 | 说明 | 默认 |
| --- | --- | --- |
| `LARK_DATA_DIR` | 数据目录 | `./data` |
| `LARK_PUBLIC_URL` | 图片访问基地址，如 `https://img.example.com` | 当前站点 |
| `LARK_SECRET` | 会话签名与凭据加密密钥，多实例必须一致 | 自动生成到 `data/.secret` |
| `ADMIN_EMAIL` | 初始管理员邮箱 | `admin@lark.local` |
| `ADMIN_PASSWORD` | 初始管理员密码 | `lark1234` |

## API

令牌在「设置 → API 令牌」创建，形如 `1|xxxxxxxx`，请求头携带：

```
Authorization: Bearer 1|xxxxxxxx
```

上传：

```bash
curl -X POST https://your-domain/api/v2/upload \
  -H "Authorization: Bearer 1|xxxxxxxx" \
  -F "file=@photo.jpg" \
  -F "album_id=1" \
  -F "is_public=1"
```

响应（与兰空 v2 字段兼容）：

```json
{
  "status": "success",
  "message": "successful",
  "data": {
    "id": 23,
    "filename": "photo.jpg",
    "pathname": "2026/12/04/6a39702c.jpg",
    "width": 1600,
    "height": 1000,
    "size": 284913,
    "public_url": "https://img.example.com/2026/12/04/6a39702c.jpg",
    "links": { "markdown": "![photo.jpg](...)", "html": "<img ... />" }
  }
}
```

其他接口：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v2/images` | 列表，支持 `page` `per_page` `album_id` `q` `trash` |
| PATCH | `/api/v2/images/:id` | 重命名 / 移动相册 / 切换公开 |
| DELETE | `/api/v2/images/:id` | 软删除，`?force=1` 彻底删除 |
| GET/POST | `/api/v2/albums` | 相册列表 / 新建 |
| GET | `/api/v2/profile` | 用量与配额 |
| GET/POST | `/api/v2/tokens` | 令牌管理 |
| POST | `/api/v1/tokens` | 邮箱密码换令牌（兰空 v1 兼容） |

### 图片地址参数

```
/i/2026/12/04/6a39702c.jpg              # 原图
/i/2026/12/04/6a39702c.jpg?p=thumb      # 预设：thumb / sm / md / lg
/i/2026/12/04/6a39702c.jpg?w=800&f=webp # 即时参数
```

支持 `w` `h` `fit`（cover/contain/inside/fill）`q`（40-100）`f`（webp/avif/jpeg/png）。变体生成后写入 `data/variants` 并返回 `Cache-Control: immutable`，可放心挂 CDN。

## 目录结构

```
src/
  app/
    (app)/            登录后的界面：图片库 / 设置 / 管理
    api/v2/           上传、图片、相册、令牌、存储
    api/v1/tokens     兰空 v1 兼容接口
    i/[...key]/       图片直出与变体生成
  components/         界面组件（上传队列、瀑布流、详情抽屉）
  lib/
    db/               Drizzle schema 与自动建表
    drivers.ts        存储驱动抽象（local / s3）
    imaging.ts        变体规格、渲染与缓存
    auth.ts           会话与令牌鉴权
```

## 设计取舍

- **SQLite 而非 Postgres**：单机图床的场景下足够，备份就是复制一个文件；需要多实例时再换驱动。
- **进程内限流**：省掉 Redis 依赖，多实例部署时应替换 `src/lib/limits.ts` 的实现。
- **变体按需生成**：上传只做校验与落盘，缩略图在首次访问时生成并缓存，避免上传时堆积 CPU 任务。

## 路线图

- [x] 本地 / S3 存储、参数化处理、相册、回收站、令牌、角色组
- [ ] 分享链接（密码 + 有效期）
- [ ] 防盗链签名、Referer 白名单
- [ ] 内容审核（内容安全 / NSFW 模型）
- [ ] 存储迁移 CLI（本地 → S3 批量搬迁）
- [ ] 套餐 / 订单 / 支付（仅在对外运营时需要）

## License

MIT
