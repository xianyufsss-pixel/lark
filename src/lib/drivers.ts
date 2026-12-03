import fs from 'node:fs';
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
