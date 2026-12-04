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
  status: text('status').notNull().default('active'),
  lastLoginAt: integer('last_login_at'),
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
  },
  (t) => [
    index('idx_images_user_created').on(t.userId, t.createdAt),
    index('idx_images_md5').on(t.md5),
    index('idx_images_album').on(t.albumId),
    index('idx_images_pathname').on(t.pathname),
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
