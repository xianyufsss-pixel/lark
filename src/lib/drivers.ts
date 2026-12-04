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
