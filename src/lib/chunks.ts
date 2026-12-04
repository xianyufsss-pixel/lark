import fsp from 'node:fs/promises';
import path from 'node:path';
import { CHUNK_DIR } from './config';

/** 客户端自算的上传指纹，只允许安全字符，避免路径穿越 */
export function safeUploadId(raw: string) {
  const id = String(raw || '').trim();
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) return null;
  return id;
}

export function chunkDir(userId: number, uploadId: string) {
  return path.join(CHUNK_DIR, String(userId), uploadId);
}

export async function receivedIndexes(userId: number, uploadId: string) {
  const dir = chunkDir(userId, uploadId);
  try {
    const names = await fsp.readdir(dir);
    return names
      .map((n) => (/^(\d+)\.part$/.test(n) ? Number(n.replace('.part', '')) : -1))
      .filter((n) => n >= 0)
      .sort((a, b) => a - b);
  } catch {
    return [];
  }
}

export async function saveChunk(userId: number, uploadId: string, index: number, body: Buffer) {
  const dir = chunkDir(userId, uploadId);
  await fsp.mkdir(dir, { recursive: true });
  await fsp.writeFile(path.join(dir, `${index}.part`), body);
}

export async function mergeChunks(userId: number, uploadId: string, total: number) {
  const dir = chunkDir(userId, uploadId);
  const parts: Buffer[] = [];
  for (let i = 0; i < total; i += 1) {
    try {
      parts.push(await fsp.readFile(path.join(dir, `${i}.part`)));
    } catch {
      throw new Error(`分片 ${i + 1}/${total} 缺失，请重新上传该文件`);
    }
  }
  return Buffer.concat(parts);
}

export async function dropChunks(userId: number, uploadId: string) {
  await fsp.rm(chunkDir(userId, uploadId), { force: true, recursive: true }).catch(() => {});
}

/** 清理超过 24 小时没动静的残留分片（上传中途关页面会留下） */
export async function gcStaleChunks(maxAgeMs = 24 * 3600_000) {
  const now = Date.now();
  let removed = 0;
  let users: string[] = [];
  try {
    users = await fsp.readdir(CHUNK_DIR);
  } catch {
    return 0;
  }
  for (const uid of users) {
    const userDir = path.join(CHUNK_DIR, uid);
    let ids: string[] = [];
    try {
      ids = await fsp.readdir(userDir);
    } catch {
      continue;
    }
    for (const id of ids) {
      const dir = path.join(userDir, id);
      try {
        const st = await fsp.stat(dir);
        if (now - st.mtimeMs > maxAgeMs) {
          await fsp.rm(dir, { force: true, recursive: true });
          removed += 1;
        }
      } catch {
        /* 并发删除，忽略 */
      }
    }
  }
  return removed;
}
