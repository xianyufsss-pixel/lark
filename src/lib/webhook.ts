import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from './db';
import { webhooks, webhookLogs } from './db/schema';

export type WebhookEvent =
  | 'image.uploaded'
  | 'image.deleted'
  | 'image.reviewed'
  | 'user.registered'
  | 'share.created'
  | 'order.paid';

function eventMatches(events: string, event: WebhookEvent) {
  if (events === '*') return true;
  return events.split(',').map((e) => e.trim()).includes(event);
}

/** 触发事件：异步投递所有启用的 Webhook，记录日志 */
export function triggerWebhook(event: WebhookEvent, data: Record<string, unknown>) {
  const hooks = db.select().from(webhooks).where(eq(webhooks.enabled, 1)).all().filter((h) => eventMatches(h.events, event));
  if (!hooks.length) return;

  const payload = JSON.stringify({ event, data, timestamp: Date.now() });
  for (const hook of hooks) {
    // 异步执行，不阻塞主请求
    void (async () => {
      let status = 0;
      let error = '';
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-Lark-Event': event };
        if (hook.secret) {
          headers['X-Lark-Signature'] = `sha256=${crypto.createHmac('sha256', hook.secret).update(payload).digest('hex')}`;
        }
        const res = await fetch(hook.url, { method: 'POST', headers, body: payload, signal: AbortSignal.timeout(8000) });
        status = res.status;
        if (!res.ok) error = `HTTP ${res.status}`;
      } catch (err) {
        error = err instanceof Error ? err.message : '投递失败';
      }
      db.insert(webhookLogs)
        .values({ webhookId: hook.id, event, payload: payload.slice(0, 4000), status, error, createdAt: Date.now() })
        .run();
      db.update(webhooks).set({ lastStatus: status, lastAt: Date.now() }).where(eq(webhooks.id, hook.id)).run();
    })();
  }
}
