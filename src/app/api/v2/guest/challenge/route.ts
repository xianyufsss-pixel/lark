import { NextRequest } from 'next/server';
import { getGuestConfig, issueChallenge } from '@/lib/guest';
import { hit } from '@/lib/limits';
import { apiError, apiOk, clientIp } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const config = await getGuestConfig();
  if (!config.enabled) return apiError('本站未开放游客上传', 403);

  const ip = clientIp(req);
  const rate = hit(`guest-challenge:${ip}`, 30);
  if (!rate.ok) return apiError(`请求过于频繁，请 ${rate.retryAfter} 秒后重试`, 429);

  const { question, ticket } = issueChallenge();
  return apiOk({ question, ticket });
}
