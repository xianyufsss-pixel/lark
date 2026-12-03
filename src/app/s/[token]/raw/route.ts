import { serveShareImage } from '@/lib/share-serve';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ token: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const { token } = await ctx.params;
  return serveShareImage(req, token, false);
}

export async function HEAD(req: Request, ctx: Ctx) {
  const { token } = await ctx.params;
  return serveShareImage(req, token, false);
}
