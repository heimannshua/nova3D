import {describe, expect, it, vi} from 'vitest';

import {consumeRegenerationSlot} from '@/lib/manufacturing/regeneration-slot-persistence';

const identity = {
  projectId: 'project-opaque-01',
  lineageId: 'lineage-opaque-02',
  rootModelVersionId: 'model-version-root-03',
  slotId: 'full-regeneration-slot-04',
  attemptId: 'attempt-opaque-05',
} as const;

describe('consumeRegenerationSlot', () => {
  it('passes the trusted resolved identity to the injected persistence function', async () => {
    const persist = vi.fn().mockResolvedValue({outcome: 'consumed'});

    await consumeRegenerationSlot(identity, persist);

    expect(persist).toHaveBeenCalledOnce();
    expect(persist).toHaveBeenCalledWith(identity);
  });

  it('returns consumed without exposing persistence data', async () => {
    const persist = vi.fn().mockResolvedValue({outcome: 'consumed'});

    await expect(consumeRegenerationSlot(identity, persist)).resolves.toEqual({outcome: 'consumed'});
  });

  it('accepts a replay only when it is bound to the exact same attempt', async () => {
    const persist = vi.fn().mockResolvedValue({outcome: 'replayed', attemptId: identity.attemptId});

    await expect(consumeRegenerationSlot(identity, persist)).resolves.toEqual({outcome: 'replayed'});
  });

  it('maps a replay for another attempt to conflict', async () => {
    const persist = vi.fn().mockResolvedValue({outcome: 'replayed', attemptId: 'attempt-other'});

    await expect(consumeRegenerationSlot(identity, persist)).resolves.toEqual({outcome: 'conflict'});
  });

  it('preserves unavailable and conflict outcomes', async () => {
    for (const outcome of ['unavailable', 'conflict'] as const) {
      const persist = vi.fn().mockResolvedValue({outcome});

      await expect(consumeRegenerationSlot(identity, persist)).resolves.toEqual({outcome});
    }
  });

  it.each([
    ['unknown outcome', {outcome: 'created'}],
    ['missing replay attempt', {outcome: 'replayed'}],
    ['unexpected row data', {outcome: 'consumed', row: {id: 'private-row-id'}}],
    ['non-object response', null],
  ])('fails closed for %s', async (_label, response) => {
    const persist = vi.fn().mockResolvedValue(response);

    await expect(consumeRegenerationSlot(identity, persist)).resolves.toEqual({outcome: 'unavailable'});
  });

  it('fails closed when the injected persistence function rejects', async () => {
    const persist = vi.fn().mockRejectedValue(new Error('private database detail'));

    await expect(consumeRegenerationSlot(identity, persist)).resolves.toEqual({outcome: 'unavailable'});
  });

  it('never returns persistence row data', async () => {
    const persist = vi.fn().mockResolvedValue({outcome: 'consumed', row: {secret: 'do-not-return'}});
    const result = await consumeRegenerationSlot(identity, persist);

    expect(result).toEqual({outcome: 'unavailable'});
    expect(result).not.toHaveProperty('row');
    expect(JSON.stringify(result)).not.toContain('do-not-return');
  });
});
