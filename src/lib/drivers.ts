import crypto from 'node:crypto';
import fs from 'node:fs';
import { Readable, Writable } from 'node:stream';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { STORAGE_DIR } from './config';
import { decryptJSON } from './crypto';
import type { StorageRow } from './db/schema';

export interface StorageDriver {
  readonly name: string;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  /** 该存储下的公开访问地址；本地驱动返回站内代理路径 */
  publicUrl(key: string): string;
}

/** 防止 key 越界到 storage 目录之外 */
function safeJoin(root: string, key: string) {
  const target = path.resolve(root, key);
  const base = path.resolve(root);
  if (!target.startsWith(base + path.sep)) throw new Error('非法的存储路径');
  return target;
}

export class LocalDriver implements StorageDriver {
  readonly name = 'local';
  constructor(private root = STORAGE_DIR) {}

  async put(key: string, body: Buffer) {
    const file = safeJoin(this.root, key);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, body);
  }

  async get(key: string) {
    return fsp.readFile(safeJoin(this.root, key));
  }

  async delete(key: string) {
    await fsp.rm(safeJoin(this.root, key), { force: true });
  }

  async exists(key: string) {
    try {
      await fsp.access(safeJoin(this.root, key));
      return true;
    } catch {
      return false;
    }
  }

  publicUrl(key: string) {
    return `/i/${key}`;
  }
}

type S3Config = {
  endpoint?: string;
  region?: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
  cdnUrl?: string;
};

export class S3Driver implements StorageDriver {
  readonly name = 's3';
  private clientPromise: Promise<any> | null = null;

  constructor(private cfg: S3Config) {}

  private client() {
    if (!this.clientPromise) {
      this.clientPromise = import('@aws-sdk/client-s3').then(
        ({ S3Client }) =>
          new S3Client({
            region: this.cfg.region || 'auto',
            endpoint: this.cfg.endpoint || undefined,
            forcePathStyle: this.cfg.forcePathStyle ?? true,
            credentials: {
              accessKeyId: this.cfg.accessKeyId,
              secretAccessKey: this.cfg.secretAccessKey,
            },
          }),
      );
    }
    return this.clientPromise;
  }

  async put(key: string, body: Buffer, contentType: string) {
    const { PutObjectCommand } = await import('@aws-sdk/client-s3');
    const client = await this.client();
    await client.send(
      new PutObjectCommand({
        Bucket: this.cfg.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
  }

  async get(key: string) {
    const { GetObjectCommand } = await import('@aws-sdk/client-s3');
    const client = await this.client();
    const res: any = await client.send(new GetObjectCommand({ Bucket: this.cfg.bucket, Key: key }));
    const chunks: Buffer[] = [];
    for await (const chunk of res.Body as AsyncIterable<Uint8Array>) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
  }

  async delete(key: string) {
    const { DeleteObjectCommand } = await import('@aws-sdk/client-s3');
    const client = await this.client();
    await client.send(new DeleteObjectCommand({ Bucket: this.cfg.bucket, Key: key }));
  }

  async exists(key: string) {
    const { HeadObjectCommand } = await import('@aws-sdk/client-s3');
    const client = await this.client();
    try {
      await client.send(new HeadObjectCommand({ Bucket: this.cfg.bucket, Key: key }));
      return true;
    } catch {
      return false;
    }
  }

  publicUrl(key: string) {
    if (this.cfg.cdnUrl) return `${this.cfg.cdnUrl.replace(/\/+$/, '')}/${key}`;
    const base = (this.cfg.endpoint || '').replace(/\/+$/, '');
    return `${base}/${this.cfg.bucket}/${key}`;
  }
}

export function getDriver(storage: StorageRow): StorageDriver {
  if (storage.driver === 's3') {
    const cfg = decryptJSON<S3Config>(storage.config);
    if (!cfg.bucket) throw new Error('S3 存储缺少 bucket 配置');
    return new S3Driver(cfg);
  }
  if (storage.driver === 'ftp') {
    const cfg = decryptJSON<FtpConfig>(storage.config);
    if (!cfg.host) throw new Error('FTP 存储缺少主机地址');
    return new FtpDriver(cfg);
  }
  if (storage.driver === 'sftp') {
    const cfg = decryptJSON<SftpConfig>(storage.config);
    if (!cfg.host) throw new Error('SFTP 存储缺少主机地址');
    return new SftpDriver(cfg);
  }
  if (storage.driver === 'webdav') {
    const cfg = decryptJSON<WebdavConfig>(storage.config);
    if (!cfg.url) throw new Error('WebDAV 存储缺少服务地址');
    return new WebdavDriver(cfg);
  }
  if (storage.driver === 'qiniu') {
    const cfg = decryptJSON<QiniuConfig>(storage.config);
    if (!cfg.bucket) throw new Error('七牛存储缺少 bucket 配置');
    return new QiniuDriver(cfg);
  }
  if (storage.driver === 'upyun') {
    const cfg = decryptJSON<UpyunConfig>(storage.config);
    if (!cfg.bucket) throw new Error('又拍云存储缺少 bucket 配置');
    return new UpyunDriver(cfg);
  }
  return new LocalDriver();
}

export function storageUrl(storage: StorageRow, key: string) {
  if (storage.publicUrl) return `${storage.publicUrl.replace(/\/+$/, '')}/${key}`;
  return getDriver(storage).publicUrl(key);
}

/** 判断某个存储是否可写（启动自检用） */
export function localRootReady() {
  try {
    fs.accessSync(STORAGE_DIR, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/* ---------------- FTP ---------------- */

type FtpConfig = {
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  secure?: boolean;
  basePath?: string;
  publicUrl?: string;
};

export class FtpDriver implements StorageDriver {
  readonly name = 'ftp';
  constructor(private cfg: FtpConfig) {}

  private target(key: string) {
    const base = (this.cfg.basePath || '').replace(/^\/+|\/+$/g, '');
    return base ? `${base}/${key}` : key;
  }

  private async withClient<T>(fn: (client: import('basic-ftp').Client) => Promise<T>) {
    const { Client } = await import('basic-ftp');
    const client = new Client(15_000);
    try {
      await client.access({
        host: this.cfg.host || '',
        port: this.cfg.port || 21,
        user: this.cfg.user || '',
        password: this.cfg.password || '',
        secure: !!this.cfg.secure,
      });
      return await fn(client);
    } finally {
      client.close();
    }
  }

  async put(key: string, body: Buffer) {
    await this.withClient(async (client) => {
      const target = this.target(key);
      await client.ensureDir(path.posix.dirname(target));
      await client.uploadFrom(Readable.from(body), path.posix.basename(target));
    });
  }

  async get(key: string) {
    return this.withClient(async (client) => {
      const chunks: Buffer[] = [];
      const sink = new Writable({
        write(chunk, _enc, cb) {
          chunks.push(Buffer.from(chunk));
          cb();
        },
      });
      await client.downloadTo(sink, this.target(key));
      return Buffer.concat(chunks);
    });
  }

  async delete(key: string) {
    await this.withClient(async (client) => {
      await client.remove(this.target(key)).catch(() => {});
    });
  }

  async exists(key: string) {
    try {
      await this.get(key);
      return true;
    } catch {
      return false;
    }
  }

  publicUrl(key: string) {
    if (!this.cfg.publicUrl) return '';
    return `${this.cfg.publicUrl.replace(/\/+$/, '')}/${this.target(key)}`;
  }
}

/* ---------------- SFTP ---------------- */

/** ssh2-sftp-client 没有自带类型，这里只声明用到的部分 */
type SftpLike = {
  connect(options: Record<string, unknown>): Promise<unknown>;
  put(buffer: Buffer, remotePath: string): Promise<unknown>;
  get(remotePath: string): Promise<Buffer | string>;
  delete(remotePath: string, noErrorOK?: boolean): Promise<unknown>;
  mkdir(remotePath: string, recursive?: boolean): Promise<unknown>;
  exists(remotePath: string): Promise<unknown>;
  end(): Promise<unknown>;
};

type SftpConfig = {
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  privateKey?: string;
  basePath?: string;
  publicUrl?: string;
};

export class SftpDriver implements StorageDriver {
  readonly name = 'sftp';
  constructor(private cfg: SftpConfig) {}

  private remotePath(key: string) {
    const base = (this.cfg.basePath || '').replace(/\/+$/, '');
    return base ? `${base}/${key}` : key;
  }

  private async withClient<T>(fn: (client: SftpLike) => Promise<T>) {
    const mod = await import('ssh2-sftp-client');
    const Client = (mod as unknown as { default: new () => SftpLike }).default;
    const client = new Client();
    try {
      await client.connect({
        host: this.cfg.host || '',
        port: this.cfg.port || 22,
        username: this.cfg.user || '',
        password: this.cfg.password || undefined,
        privateKey: this.cfg.privateKey || undefined,
        readyTimeout: 15_000,
      });
      return await fn(client);
    } finally {
      await client.end().catch(() => {});
    }
  }

  async put(key: string, body: Buffer) {
    await this.withClient(async (client) => {
      const remote = this.remotePath(key);
      const dir = remote.slice(0, remote.lastIndexOf('/'));
      if (dir) await client.mkdir(dir, true).catch(() => {});
      await client.put(body, remote);
    });
  }

  async get(key: string) {
    return this.withClient(async (client) => {
      const data = await client.get(this.remotePath(key));
      return typeof data === 'string' ? Buffer.from(data) : data;
    });
  }

  async delete(key: string) {
    await this.withClient(async (client) => {
      await client.delete(this.remotePath(key)).catch(() => {});
    });
  }

  async exists(key: string) {
    return this.withClient(async (client) => {
      const found = await client.exists(this.remotePath(key));
      return found !== false && found !== undefined;
    });
  }

  publicUrl(key: string) {
    if (!this.cfg.publicUrl) return '';
    return `${this.cfg.publicUrl.replace(/\/+$/, '')}/${this.remotePath(key)}`;
  }
}

/* ---------------- WebDAV ---------------- */

type WebdavConfig = {
  url?: string;
  username?: string;
  password?: string;
  basePath?: string;
  publicUrl?: string;
};

export class WebdavDriver implements StorageDriver {
  readonly name = 'webdav';
  constructor(private cfg: WebdavConfig) {}

  private async client() {
    const { createClient } = await import('webdav');
    const root = (this.cfg.url || '').replace(/\/+$/, '');
    const base = (this.cfg.basePath || '').replace(/^\/+|\/+$/g, '');
    return createClient(base ? `${root}/${base}` : root, {
      username: this.cfg.username || undefined,
      password: this.cfg.password || undefined,
    });
  }

  async put(key: string, body: Buffer, contentType: string) {
    const client = await this.client();
    const dir = key.includes('/') ? key.slice(0, key.lastIndexOf('/')) : '';
    if (dir) await client.createDirectory(dir).catch(() => {});
    await client.putFileContents(key, body, { overwrite: true, headers: { 'Content-Type': contentType } });
  }

  async get(key: string) {
    const client = await this.client();
    const data = await client.getFileContents(key);
    return Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
  }

  async delete(key: string) {
    const client = await this.client();
    await client.deleteFile(key).catch(() => {});
  }

  async exists(key: string) {
    const client = await this.client();
    return client.exists(key).catch(() => false);
  }

  publicUrl(key: string) {
    if (!this.cfg.publicUrl) return '';
    const base = (this.cfg.basePath || '').replace(/^\/+|\/+$/g, '');
    return `${this.cfg.publicUrl.replace(/\/+$/, '')}/${base ? `${base}/` : ''}${key}`;
  }
}

/* ---------------- 七牛云 Kodo（原生协议：HMAC-SHA1 上传凭证 + 管理签名） ---------------- */

type QiniuConfig = {
  bucket?: string;
  accessKey?: string;
  secretKey?: string;
  /** 上传区域：z0 华东 / z1 华北 / z2 华南 / na0 北美 / as0 东南亚 */
  zone?: string;
  publicUrl?: string;
  basePath?: string;
};

const QINIU_ZONES: Record<string, string> = {
  z0: 'https://up-z0.qiniup.com',
  z1: 'https://up-z1.qiniup.com',
  z2: 'https://up-z2.qiniup.com',
  'cn-east-2': 'https://up-cn-east-2.qiniup.com',
  na0: 'https://up-na0.qiniup.com',
  as0: 'https://up-as0.qiniup.com',
};

function qiniuUrlsafeB64(buf: Buffer | string) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export class QiniuDriver implements StorageDriver {
  readonly name = 'qiniu';

  constructor(private cfg: QiniuConfig) {}

  private get ak() {
    return this.cfg.accessKey || '';
  }
  private get sk() {
    return this.cfg.secretKey || '';
  }

  private uploadHost() {
    return QINIU_ZONES[this.cfg.zone || 'z0'] || QINIU_ZONES.z0;
  }

  private prefix(key: string) {
    const base = (this.cfg.basePath || '').replace(/^\/+|\/+$/g, '');
    return base ? `${base}/${key}` : key;
  }

  /** 上传凭证：putPolicy -> urlsafe_b64 -> HMAC-SHA1 -> token */
  private uploadToken(key: string) {
    const putPolicy = JSON.stringify({
      scope: `${this.cfg.bucket}:${this.prefix(key)}`,
      deadline: Math.floor(Date.now() / 1000) + 3600,
    });
    const encoded = qiniuUrlsafeB64(putPolicy);
    const sign = crypto.createHmac('sha1', this.sk).update(encoded).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `${this.ak}:${sign}:${encoded}`;
  }

  /** 管理 token：path -> HMAC-SHA1 */
  private manageToken(path: string) {
    const sign = crypto.createHmac('sha1', this.sk).update(path).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `QBox ${this.ak}:${sign}`;
  }

  private encodedEntry(key: string) {
    return qiniuUrlsafeB64(`${this.cfg.bucket}:${this.prefix(key)}`);
  }

  async put(key: string, body: Buffer, contentType: string) {
    const form = new FormData();
    form.append('key', this.prefix(key));
    form.append('token', this.uploadToken(key));
    const view = new Uint8Array(body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer);
    form.append('file', new Blob([view], { type: contentType }), key.replace(/\//g, '_'));
    const res = await fetch(this.uploadHost(), { method: 'POST', body: form });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`七牛上传失败（${res.status}）：${text.slice(0, 200)}`);
    }
  }

  async get(key: string) {
    const res = await fetch(this.downloadUrl(key));
    if (!res.ok) throw new Error(`七牛读取失败（${res.status}）`);
    return Buffer.from(await res.arrayBuffer());
  }

  async delete(key: string) {
    const encoded = this.encodedEntry(key);
    const pathName = `/delete/${encoded}`;
    const res = await fetch(`http://rs.qbox.me${pathName}`, {
      method: 'POST',
      headers: { Authorization: this.manageToken(pathName) },
    });
    if (!res.ok && res.status !== 612) {
      // 612 = 文件不存在，忽略
      throw new Error(`七牛删除失败（${res.status}）`);
    }
  }

  async exists(key: string) {
    const encoded = this.encodedEntry(key);
    const pathName = `/stat/${encoded}`;
    const res = await fetch(`http://rs.qbox.me${pathName}`, {
      method: 'POST',
      headers: { Authorization: this.manageToken(pathName) },
    });
    return res.ok;
  }

  private downloadUrl(key: string) {
    const base = this.cfg.publicUrl || '';
    if (!base) throw new Error('七牛存储缺少公开访问域名');
    return `${base.replace(/\/+$/, '')}/${this.prefix(key)}`;
  }

  publicUrl(key: string) {
    return this.downloadUrl(key);
  }
}

/* ---------------- 又拍云 USS（REST API：Basic 认证，密码为 MD5） ---------------- */

type UpyunConfig = {
  bucket?: string;
  operator?: string;
  password?: string;
  publicUrl?: string;
  basePath?: string;
};

export class UpyunDriver implements StorageDriver {
  readonly name = 'upyun';

  constructor(private cfg: UpyunConfig) {}

  private endpoint(key: string) {
    const base = (this.cfg.basePath || '').replace(/^\/+|\/+$/g, '');
    const fullKey = base ? `${base}/${key}` : key;
    return `https://v0.api.upyun.com/${this.cfg.bucket}/${fullKey}`;
  }

  private auth() {
    // 又拍云基本认证：base64(operator:md5(password))
    const md5pw = crypto.createHash('md5').update(this.cfg.password || '').digest('hex');
    return `Basic ${Buffer.from(`${this.cfg.operator}:${md5pw}`).toString('base64')}`;
  }

  async put(key: string, body: Buffer, contentType: string) {
    const res = await fetch(this.endpoint(key), {
      method: 'PUT',
      headers: {
        Authorization: this.auth(),
        'Content-Type': contentType,
        'Content-Length': String(body.length),
        mkdir: 'true',
      },
      body: new Uint8Array(body),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`又拍云上传失败（${res.status}）：${text.slice(0, 200)}`);
    }
  }

  async get(key: string) {
    const res = await fetch(this.endpoint(key), { headers: { Authorization: this.auth() } });
    if (!res.ok) throw new Error(`又拍云读取失败（${res.status}）`);
    return Buffer.from(await res.arrayBuffer());
  }

  async delete(key: string) {
    const res = await fetch(this.endpoint(key), { method: 'DELETE', headers: { Authorization: this.auth() } });
    if (!res.ok && res.status !== 404) throw new Error(`又拍云删除失败（${res.status}）`);
  }

  async exists(key: string) {
    const res = await fetch(this.endpoint(key), { method: 'HEAD', headers: { Authorization: this.auth() } });
    return res.ok;
  }

  publicUrl(key: string) {
    if (!this.cfg.publicUrl) return '';
    const base = (this.cfg.basePath || '').replace(/^\/+|\/+$/g, '');
    return `${this.cfg.publicUrl.replace(/\/+$/, '')}/${base ? `${base}/` : ''}${key}`;
  }
}
