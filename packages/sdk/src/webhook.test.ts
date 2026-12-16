import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vite-plus/test';
import { handleWebhook, type WebhookOptions } from './webhook.ts';

const secret = 'ocs_test';

function signed(frame: unknown) {
  const body = JSON.stringify(frame);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  return new Request('https://bot.example/events', {
    method: 'POST',
    headers: { 'opencompany-signature': `t=${timestamp},v1=${signature}` },
    body,
  });
}

const offline: WebhookOptions['connection'] = {
  url: 'https://opencompany.example',
  token: 'oc_test',
  fetch: async () => {
    throw new Error('Offline');
  },
};

describe('handleWebhook', () => {
  it('reports a deferred answer it could not send', async () => {
    const reported: unknown[] = [];
    let answering: Promise<unknown> = Promise.resolve();
    const response = await handleWebhook(
      signed({
        op: 'call',
        id: 'call-1',
        type: 'tool.called',
        expiresAt: new Date(Date.now() + 3000).toISOString(),
        run: null,
        data: { tool: 'slow', surface: 'slash', arguments: {}, context: {} },
      }),
      {
        secret,
        connection: offline,
        tools: {
          async slow(call) {
            await call.defer();
            return 'Done';
          },
        },
        waitUntil: (work) => {
          answering = work;
        },
        onError: (_error, context) => reported.push(context),
      },
    );
    expect(await response.json()).toEqual({ defer: true });
    await answering;
    expect(reported).toEqual([{ id: 'call-1', type: 'tool.called' }]);
  });

  it('reports an event its handler failed', async () => {
    const reported: unknown[] = [];
    const response = await handleWebhook(
      signed({
        op: 'event',
        id: 'event-1',
        seq: null,
        type: 'schedule.fired',
        createdAt: new Date().toISOString(),
        actor: null,
        run: null,
        data: {},
      }),
      {
        secret,
        connection: offline,
        handle() {
          throw new Error('Broken');
        },
        onError: (_error, context) => reported.push(context),
      },
    );
    expect(response.status).toBe(500);
    expect(reported).toEqual([{ id: 'event-1', type: 'schedule.fired' }]);
  });
});
