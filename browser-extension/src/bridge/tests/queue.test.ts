import { describe, expect, it } from 'vitest';
import { createCampaignMutationQueue } from '../queue';

describe('createCampaignMutationQueue', () => {
  it('runs messages in arrival order', async () => {
    const order: string[] = [];
    const enqueue = createCampaignMutationQueue(async (request) => {
      order.push(`start:${request.type}`);
      await Promise.resolve();
      order.push(`end:${request.type}`);
      return { type: 'bridge/setting', ok: true };
    });

    const first = enqueue({ type: 'bridge/setCampaign', campaign: 'a' });
    const second = enqueue({ type: 'bridge/renameCampaign', from: 'a', to: 'b' });

    await expect(first).resolves.toEqual({ type: 'bridge/setting', ok: true });
    await expect(second).resolves.toEqual({ type: 'bridge/setting', ok: true });
    expect(order).toEqual([
      'start:bridge/setCampaign',
      'end:bridge/setCampaign',
      'start:bridge/renameCampaign',
      'end:bridge/renameCampaign',
    ]);
  });

  it('keeps the queue alive after a rejected message', async () => {
    let calls = 0;
    const enqueue = createCampaignMutationQueue(async () => {
      calls += 1;
      if (calls === 1) throw new Error('boom');
      return { type: 'bridge/setting', ok: true };
    });

    await expect(enqueue({ type: 'bridge/setCampaign', campaign: 'a' })).rejects.toThrow('boom');
    await expect(enqueue({ type: 'bridge/setCampaign', campaign: 'b' })).resolves.toEqual({
      type: 'bridge/setting',
      ok: true,
    });
  });
});
