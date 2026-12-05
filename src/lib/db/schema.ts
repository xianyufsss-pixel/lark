import { sqliteTable, integer, text, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const roleGroups = sqliteTable('role_groups', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  isDefault: integer('is_default').notNull().default(0),
  /** 容量上限（字节），0 表示不限 */
  maxCapacity: integer('max_capacity').notNull().default(0),
  /** 单文件上限（字节），0 表示不限 */
  maxFileSize: integer('max_file_size').notNull().default(0),
  /** 允许的后缀，逗号分隔 */
  allowedExt: text('allowed_ext').notNull().default('jpg,jpeg,png,gif,webp,avif'),
  /** 每分钟上传次数，0 表示不限 */
  ratePerMin: integer('rate_per_min').notNull().default(0),
  /** 每小时上传次数，0 表示不限 */
  ratePerHour: integer('rate_per_hour').notNull().default(0),
  /** 每日上传次数，0 表示不限 */
  ratePerDay: integer('rate_per_day').notNull().default(0),
  /** 同一账号同时进行的上传数，0 表示不限 */
  maxConcurrent: integer('max_concurrent').notNull().default(0),
  /** 图片尺寸限制，0 表示不限 */
  minWidth: integer('min_width').notNull().default(0),
  maxWidth: integer('max_width').notNull().default(0),
  minHeight: integer('min_height').notNull().default(0),
  maxHeight: integer('max_height').notNull().default(0),
  /** 是否允许未登录上传 */
  allowGuest: integer('allow_guest').notNull().default(0),
  /** 图片保留天数，0 表示永久；仅对修改后新上传的图片生效 */
  retentionDays: integer('retention_days').notNull().default(0),
  /** 上传后重编码质量 1-100，0 表示原样存储不重编码 */
  compressQuality: integer('compress_quality').notNull().default(0),
  /** 长边上限，超过则等比缩小；0 表示不限 */
  maxEdge: integer('max_edge').notNull().default(0),
  /** 是否统一转成 WebP */
  convertWebp: integer('convert_webp').notNull().default(0),
  /** 是否清除 EXIF / 拍摄信息 */
  stripExif: integer('strip_exif').notNull().default(0),
  /** 上传后是否需管理员审核才公开 */
  needReview: integer('need_review').notNull().default(0),
  /** 分组绑定的独立展示域名（链接将使用该域名） */
  bindDomain: text('bind_domain').notNull().default(''),
  /** 细粒度权限开关，JSON */
  permissions: text('permissions').notNull().default('{}'),
  createdAt: integer('created_at').notNull(),
});

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email').notNull().unique(),
  password: text('password').notNull(),
  name: text('name').notNull(),
  roleGroupId: integer('role_group_id').notNull().default(1),
  capacityUsed: integer('capacity_used').notNull().default(0),
  isAdmin: integer('is_admin').notNull().default(0),
  /** 内置访客账号：承接游客上传，不能登录 */
  isGuest: integer('is_guest').notNull().default(0),
  /** 头像地址：为空显示首字母，支持 http(s) 或本站相对路径 */
  avatar: text('avatar'),
  /** TOTP 密钥（Base32），为空表示未开启两步验证 */
  totpSecret: text('totp_secret'),
  /** 备用恢复码，JSON 数组存 sha256 摘要 */
  totpBackup: text('totp_backup'),
  status: text('status').notNull().default('active'),
  lastLoginAt: integer('last_login_at'),
  /** 主题偏好：system/light/dark */
  theme: text('theme').notNull().default('system'),
  /** 会员到期时间 */
  vipExpiresAt: integer('vip_expires_at'),
  createdAt: integer('created_at').notNull(),
});

export const storages = sqliteTable('storages', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  driver: text('driver').notNull().default('local'),
  /** 加密后的 JSON 配置 */
  config: text('config').notNull().default('{}'),
  /** 公开访问域名，本地驱动留空即可 */
  publicUrl: text('public_url').notNull().default(''),
  pathTemplate: text('path_template').notNull().default('{Y}/{m}/{d}/{hash}.{ext}'),
  isDefault: integer('is_default').notNull().default(0),
  enabled: integer('enabled').notNull().default(1),
  createdAt: integer('created_at').notNull(),
});

export const storageRoleGroup = sqliteTable(
  'storage_role_group',
  {
    storageId: integer('storage_id').notNull(),
    roleGroupId: integer('role_group_id').notNull(),
  },
  (t) => [uniqueIndex('uq_storage_group').on(t.storageId, t.roleGroupId)],
);

export const albums = sqliteTable('albums', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  name: text('name').notNull(),
  password: text('password').notNull().default(''),
  isPublic: integer('is_public').notNull().default(0),
  /** 封面图 ID，空则取相册内最新一张 */
  coverImageId: integer('cover_image_id'),
  createdAt: integer('created_at').notNull(),
});

export const images = sqliteTable(
  'images',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id').notNull(),
    storageId: integer('storage_id').notNull(),
    albumId: integer('album_id'),
    filename: text('filename').notNull(),
    pathname: text('pathname').notNull(),
    mimetype: text('mimetype').notNull(),
    extension: text('extension').notNull(),
    size: integer('size').notNull(),
    width: integer('width').notNull().default(0),
    height: integer('height').notNull().default(0),
    md5: text('md5').notNull(),
    sha1: text('sha1').notNull().default(''),
    isPublic: integer('is_public').notNull().default(1),
    status: text('status').notNull().default('active'),
    createdAt: integer('created_at').notNull(),
    /** 到期时间；为空表示永久保存。到期后由清理任务删除 */
    expiresAt: integer('expires_at'),
    deletedAt: integer('deleted_at'),
    /** 审核状态：approved 通过 / pending 待审 / rejected 拒绝；非审核模式一律 approved */
    reviewStatus: text('review_status').notNull().default('approved'),
    reviewedBy: integer('reviewed_by'),
    reviewedAt: integer('reviewed_at'),
    /** 重编码前的原始体积，用于统计节省空间；等于 size 表示未处理 */
    originalSize: integer('original_size').notNull().default(0),
    /** 直链访问次数 */
    views: integer('views').notNull().default(0),
    /** 生成该文件时的处理管线签名；策略变了就不复用旧文件 */
    pipeline: text('pipeline').notNull().default(''),
    /** 用户备注 */
    description: text('description').notNull().default(''),
    /** 所属文件夹 */
    folderId: integer('folder_id'),
    /** 感知哈希（dHash），用于相似图检索 */
    dhash: text('dhash').notNull().default(''),
    /** 主色调 hex，用于按颜色检索 */
    dominantColor: text('dominant_color').notNull().default(''),
    /** EXIF 元数据 JSON（相机/参数/GPS/拍摄时间） */
    exif: text('exif').notNull().default(''),
    /** 星标数 */
    favorites: integer('favorites').notNull().default(0),
  },
  (t) => [
    index('idx_images_user_created').on(t.userId, t.createdAt),
    index('idx_images_md5').on(t.md5),
    index('idx_images_album').on(t.albumId),
    index('idx_images_pathname').on(t.pathname),
    index('idx_images_review').on(t.reviewStatus),
  ],
);

export const tokens = sqliteTable(
  'tokens',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id').notNull(),
    name: text('name').notNull(),
    tokenHash: text('token_hash').notNull(),
    prefix: text('prefix').notNull().default(''),
    abilities: text('abilities').notNull().default('*'),
    expiresAt: integer('expires_at'),
    lastUsedAt: integer('last_used_at'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [uniqueIndex('uq_tokens_hash').on(t.tokenHash)],
);

/**
 * 分享：图片或整本相册的对外链接。
 * password 存哈希；expiresAt 为空表示永久；maxViews 为 0 表示不限次数。
 */
export const shares = sqliteTable(
  'shares',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    token: text('token').notNull(),
    userId: integer('user_id').notNull(),
    imageId: integer('image_id'),
    albumId: integer('album_id'),
    password: text('password').notNull().default(''),
    expiresAt: integer('expires_at'),
    maxViews: integer('max_views').notNull().default(0),
    views: integer('views').notNull().default(0),
    enabled: integer('enabled').notNull().default(1),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [uniqueIndex('uq_shares_token').on(t.token), index('idx_shares_user').on(t.userId)],
);

export const auditLogs = sqliteTable('audit_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id'),
  action: text('action').notNull(),
  target: text('target').notNull().default(''),
  ip: text('ip').notNull().default(''),
  createdAt: integer('created_at').notNull(),
});

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export type User = typeof users.$inferSelect;
export type ImageRow = typeof images.$inferSelect;
export type Album = typeof albums.$inferSelect;
export type StorageRow = typeof storages.$inferSelect;
export type RoleGroup = typeof roleGroups.$inferSelect;
export type Share = typeof shares.$inferSelect;

/** 邮箱验证与找回密码用的一次性凭据：token 用于链接，code 用于验证码 */
export const emailTokens = sqliteTable('email_tokens', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  /** 目标邮箱：注册场景尚无用户，靠它定位 */
  email: text('email').notNull().default(''),
  type: text('type').notNull(),
  tokenHash: text('token_hash').notNull(),
  code: text('code'),
  expiresAt: integer('expires_at').notNull(),
  usedAt: integer('used_at'),
  createdAt: integer('created_at').notNull(),
});

export type EmailToken = typeof emailTokens.$inferSelect;

/** 点赞：登录用户用 u:id，未登录按 IP 计，同一目标只算一次 */
export const likes = sqliteTable('likes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  imageId: integer('image_id').notNull(),
  voter: text('voter').notNull(),
  createdAt: integer('created_at').notNull(),
});

/** 举报：待处理 / 已下架 / 已驳回 */
export const reports = sqliteTable('reports', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  imageId: integer('image_id').notNull(),
  reason: text('reason').notNull(),
  detail: text('detail').notNull().default(''),
  ip: text('ip').notNull().default(''),
  status: text('status').notNull().default('pending'),
  createdAt: integer('created_at').notNull(),
  handledAt: integer('handled_at'),
  handledBy: integer('handled_by'),
});

export type Like = typeof likes.$inferSelect;
export type Report = typeof reports.$inferSelect;

/** 标签：名字全局唯一 */
export const tags = sqliteTable('tags', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  createdAt: integer('created_at').notNull(),
});

export const imageTags = sqliteTable('image_tags', {
  imageId: integer('image_id').notNull(),
  tagId: integer('tag_id').notNull(),
});

export type Tag = typeof tags.$inferSelect;

/** AI 功能按天用量（标签/润色分别计数） */
export const aiUsage = sqliteTable(
  'ai_usage',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id').notNull(),
    day: text('day').notNull(),
    kind: text('kind').notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [uniqueIndex('uq_ai_usage').on(t.userId, t.day, t.kind)],
);

/* ==================== 超越 Pro 的扩展表 ==================== */

/** 文件夹分类：树形目录，userId 隔离 */
export const folders = sqliteTable('folders', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  parentId: integer('parent_id'),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: integer('created_at').notNull(),
});

/** IP 黑名单：封禁单个 IP 或 CIDR 网段 */
export const ipBlocks = sqliteTable('ip_blocks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  ip: text('ip').notNull(),
  reason: text('reason').notNull().default(''),
  createdAt: integer('created_at').notNull(),
});

/** 登录锁定：按 IP+邮箱记录失败次数与解锁时间 */
export const loginLocks = sqliteTable('login_locks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  key: text('key').notNull().unique(),
  failures: integer('failures').notNull().default(0),
  lockedUntil: integer('locked_until'),
  updatedAt: integer('updated_at').notNull(),
});

/** Webhook 端点配置 */
export const webhooks = sqliteTable('webhooks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  url: text('url').notNull(),
  secret: text('secret').notNull().default(''),
  events: text('events').notNull().default('*'),
  enabled: integer('enabled').notNull().default(1),
  lastStatus: integer('last_status'),
  lastAt: integer('last_at'),
  createdAt: integer('created_at').notNull(),
});

/** Webhook 投递日志 */
export const webhookLogs = sqliteTable('webhook_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  webhookId: integer('webhook_id').notNull(),
  event: text('event').notNull(),
  payload: text('payload').notNull().default(''),
  status: integer('status'),
  error: text('error').notNull().default(''),
  createdAt: integer('created_at').notNull(),
});

/** API 调用日志：按令牌/用户维度 */
export const apiLogs = sqliteTable('api_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id'),
  tokenId: integer('token_id'),
  method: text('method').notNull(),
  path: text('path').notNull(),
  status: integer('status').notNull(),
  ip: text('ip').notNull().default(''),
  createdAt: integer('created_at').notNull(),
});

/** OAuth 社会化登录：绑定外部账号到本地用户 */
export const oauthAccounts = sqliteTable('oauth_accounts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  provider: text('provider').notNull(),
  providerUid: text('provider_uid').notNull(),
  email: text('email').notNull().default(''),
  createdAt: integer('created_at').notNull(),
}, (t) => [uniqueIndex('uq_oauth_provider_uid').on(t.provider, t.providerUid)]);

/** 套餐：可售卖的角色组/容量包 */
export const plans = sqliteTable('plans', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  price: integer('price').notNull(),
  days: integer('days').notNull().default(30),
  roleGroupId: integer('role_group_id'),
  bonusCapacity: integer('bonus_capacity').notNull().default(0),
  enabled: integer('enabled').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: integer('created_at').notNull(),
});

/** 订单 */
export const orders = sqliteTable('orders', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  orderNo: text('order_no').notNull().unique(),
  userId: integer('user_id').notNull(),
  planId: integer('plan_id').notNull(),
  amount: integer('amount').notNull(),
  status: text('status').notNull().default('pending'),
  payDriver: text('pay_driver').notNull().default(''),
  /** 第三方支付交易号（PayPal order id 等） */
  transactionId: text('transaction_id').notNull().default(''),
  couponCode: text('coupon_code').notNull().default(''),
  paidAt: integer('paid_at'),
  createdAt: integer('created_at').notNull(),
});

/** 优惠券 */
export const coupons = sqliteTable('coupons', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  code: text('code').notNull().unique(),
  type: text('type').notNull().default('fixed'),
  value: integer('value').notNull(),
  minAmount: integer('min_amount').notNull().default(0),
  maxUse: integer('max_use').notNull().default(0),
  used: integer('used').notNull().default(0),
  expiresAt: integer('expires_at'),
  enabled: integer('enabled').notNull().default(1),
  createdAt: integer('created_at').notNull(),
});

/** 工单 */
export const tickets = sqliteTable('tickets', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  subject: text('subject').notNull(),
  status: text('status').notNull().default('open'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/** 工单消息 */
export const ticketMessages = sqliteTable('ticket_messages', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  ticketId: integer('ticket_id').notNull(),
  userId: integer('user_id').notNull(),
  isAdmin: integer('is_admin').notNull().default(0),
  body: text('body').notNull(),
  createdAt: integer('created_at').notNull(),
});

/** 意见反馈 */
export const feedbacks = sqliteTable('feedbacks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id'),
  content: text('content').notNull(),
  contact: text('contact').notNull().default(''),
  status: text('status').notNull().default('pending'),
  createdAt: integer('created_at').notNull(),
});

/** 独立页面 */
export const pages = sqliteTable('pages', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  content: text('content').notNull().default(''),
  enabled: integer('enabled').notNull().default(1),
  showInNav: integer('show_in_nav').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/** 图片版本历史：替换文件时保留旧版本 */
export const imageVersions = sqliteTable('image_versions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  imageId: integer('image_id').notNull(),
  pathname: text('pathname').notNull(),
  size: integer('size').notNull(),
  mimetype: text('mimetype').notNull().default(''),
  createdAt: integer('created_at').notNull(),
});

/** 用户收藏/星标 */
export const favorites = sqliteTable('favorites', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  imageId: integer('image_id').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => [uniqueIndex('uq_favorite').on(t.userId, t.imageId)]);

/** 用户会员/套餐订阅状态 */
export const subscriptions = sqliteTable('subscriptions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().unique(),
  planId: integer('plan_id'),
  roleGroupId: integer('role_group_id'),
  bonusCapacity: integer('bonus_capacity').notNull().default(0),
  expiresAt: integer('expires_at'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/** 注册邀请码 */
export const inviteCodes = sqliteTable('invite_codes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  code: text('code').notNull().unique(),
  createdBy: integer('created_by').notNull().default(0),
  usedBy: integer('used_by'),
  usedAt: integer('used_at'),
  expiresAt: integer('expires_at'),
  enabled: integer('enabled').notNull().default(1),
  createdAt: integer('created_at').notNull(),
});

/** 异步任务队列：Worker 进程轮询领取，失败自动重试 */
export const jobs = sqliteTable('jobs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  /** 任务类型：thumb / reprocess / moderate / cdn_purge / webhook / ai_tag 等 */
  type: text('type').notNull(),
  /** JSON 载荷 */
  payload: text('payload').notNull().default('{}'),
  /** queued / running / done / failed */
  status: text('status').notNull().default('queued'),
  /** 优先级，越大越先执行 */
  priority: integer('priority').notNull().default(0),
  attempts: integer('attempts').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(3),
  /** 可执行时间（毫秒时间戳），用于延迟任务 */
  runAt: integer('run_at').notNull().default(0),
  lockedAt: integer('locked_at'),
  lastError: text('last_error').notNull().default(''),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/** 内容审核（违规）记录 */
export const moderationLogs = sqliteTable('moderation_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  imageId: integer('image_id').notNull(),
  label: text('label').notNull(),
  score: integer('score').notNull().default(0),
  provider: text('provider').notNull().default(''),
  detail: text('detail').notNull().default(''),
  /** 审核后的处理动作：pending / approved / rejected / released / deleted */
  action: text('action').notNull().default(''),
  createdAt: integer('created_at').notNull(),
});

export type Folder = typeof folders.$inferSelect;
export type InviteCode = typeof inviteCodes.$inferSelect;
export type ModerationLog = typeof moderationLogs.$inferSelect;
export type Ticket = typeof tickets.$inferSelect;
export type Plan = typeof plans.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type Page = typeof pages.$inferSelect;
