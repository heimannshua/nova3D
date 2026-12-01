import { describe, expect, it } from 'vitest';

import { parseNotificationEventEnvelope } from '@/lib/notifications/event-envelope';

describe('parseNotificationEventEnvelope', () => {
  it('parses the approved Project envelope and preserves exact strings', () => {
    expect(
      parseNotificationEventEnvelope({
        sourceEventId: ' event-1 ',
        recipientAccountId: 'account-1',
        notificationKind: 'Project Ready',
        target: { kind: 'project', projectId: ' project-1 ' },
      }),
    ).toEqual({
      sourceEventId: ' event-1 ',
      recipientAccountId: 'account-1',
      notificationKind: 'Project Ready',
      target: { kind: 'project', projectId: ' project-1 ' },
    });
  });

  it('rejects non-object envelopes', () => {
    for (const input of [null, undefined, 'event', 1, [], true]) {
      expect(parseNotificationEventEnvelope(input)).toBeNull();
    }
  });

  it('rejects missing, empty, or non-string required fields', () => {
    const valid = {
      sourceEventId: 'event-1',
      recipientAccountId: 'account-1',
      notificationKind: 'ready',
      target: { kind: 'project', projectId: 'project-1' },
    };

    for (const field of ['sourceEventId', 'recipientAccountId', 'notificationKind'] as const) {
      const missing = { ...valid } as Record<string, unknown>;
      delete missing[field];
      expect(parseNotificationEventEnvelope(missing)).toBeNull();
      expect(parseNotificationEventEnvelope({ ...valid, [field]: '' })).toBeNull();
      expect(parseNotificationEventEnvelope({ ...valid, [field]: undefined })).toBeNull();
      expect(parseNotificationEventEnvelope({ ...valid, [field]: 42 })).toBeNull();
    }
  });

  it('rejects malformed Project targets and unknown target kinds', () => {
    const valid = {
      sourceEventId: 'event-1',
      recipientAccountId: 'account-1',
      notificationKind: 'ready',
    };

    for (const target of [
      null,
      undefined,
      [],
      {},
      { kind: 'project' },
      { kind: 'project', projectId: '' },
      { kind: 'project', projectId: 7 },
      { kind: 'account', accountId: 'account-1' },
      { kind: 'future', id: 'target-1' },
    ]) {
      expect(parseNotificationEventEnvelope({ ...valid, target })).toBeNull();
    }
  });

  it('copies only the accepted envelope and Project target fields', () => {
    expect(
      parseNotificationEventEnvelope({
        sourceEventId: 'event-1',
        recipientAccountId: 'account-1',
        notificationKind: 'ready',
        target: { kind: 'project', projectId: 'project-1', accountId: 'extra-target-data' },
        arbitraryPayload: { secret: 'discard me' },
      }),
    ).toEqual({
      sourceEventId: 'event-1',
      recipientAccountId: 'account-1',
      notificationKind: 'ready',
      target: { kind: 'project', projectId: 'project-1' },
    });
  });
});
