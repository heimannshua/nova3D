import {describe, expect, it} from 'vitest';

import {
  notificationHistoryReadFailure,
  notificationHistoryQuery,
  parseNotificationHistoryEntry,
  parseNotificationHistoryPageRequest,
  type NotificationHistoryPageRequest,
} from '@/lib/notifications/history-reader-contract';
import type {Operation} from '@/lib/authority';

const operation: Operation = {accountId: 'account-live', epoch: 7};
const isRegisteredKind = (kind: string) => kind === 'job.ready';

describe('notification history reader contract', () => {
  it('accepts page-only client input and rejects a request-selected Account', () => {
    expect(parseNotificationHistoryPageRequest({limit: 20, cursor: 'opaque-cursor'})).toEqual({
      limit: 20,
      cursor: 'opaque-cursor',
    });
    expect(parseNotificationHistoryPageRequest({limit: 20, accountId: 'other-account'})).toBeNull();
    expect(parseNotificationHistoryPageRequest({limit: 20, recipientAccountId: 'other-account'})).toBeNull();
  });

  it('binds the live Operation principal before pagination is applied', () => {
    const page = parseNotificationHistoryPageRequest({limit: 20, cursor: 'opaque-cursor'});
    if (page === null) throw new Error('test page should parse');
    expect(notificationHistoryQuery(operation, page)).toEqual({
      recipient: {accountId: 'account-live'},
      pagination: {limit: 20, cursor: 'opaque-cursor'},
    });
  });

  it('projects registered Project rows to the allowed public fields only', () => {
    expect(
      parseNotificationHistoryEntry(
        {
          notificationId: 'notification-1',
          notificationKind: 'job.ready',
          target: {kind: 'project', projectId: 'project-1'},
          createdAt: '2026-12-03T19:00:00.000Z',
          readAt: null,
          cursor: 'opaque-row-cursor',
          privatePayload: {title: 'private project title'},
          recipientAccountId: 'account-live',
        },
        isRegisteredKind,
      ),
    ).toEqual({
      notificationId: 'notification-1',
      notificationKind: 'job.ready',
      target: {kind: 'project', projectId: 'project-1'},
      createdAt: '2026-12-03T19:00:00.000Z',
      readAt: null,
      cursor: 'opaque-row-cursor',
    });
  });

  it('rejects unknown kinds and malformed or non-Project targets', () => {
    const valid = {
      notificationId: 'notification-1',
      notificationKind: 'job.ready',
      target: {kind: 'project', projectId: 'project-1'},
      createdAt: '2026-12-03T19:00:00.000Z',
      readAt: null,
      cursor: 'opaque-row-cursor',
    };
    expect(parseNotificationHistoryEntry({...valid, notificationKind: 'unregistered.kind'}, isRegisteredKind)).toBeNull();
    expect(parseNotificationHistoryEntry({...valid, target: {kind: 'account', accountId: 'account-1'}}, isRegisteredKind)).toBeNull();
    expect(parseNotificationHistoryEntry({...valid, privatePayload: {secret: true}, createdAt: ''}, isRegisteredKind)).toBeNull();
  });

  it('collapses unknown and inaccessible rows to the same unavailable result and keeps transient failures retryable', () => {
    const unknown = notificationHistoryReadFailure('unknown');
    const inaccessible = notificationHistoryReadFailure('inaccessible');
    expect(unknown).toEqual({status: 'unavailable'});
    expect(inaccessible).toEqual(unknown);
    expect(notificationHistoryReadFailure('transient')).toEqual({status: 'retry'});
  });

  it('keeps arbitrary-account selection out of the typed page request', () => {
    const page: NotificationHistoryPageRequest = {limit: 10};
    expect(page).toEqual({limit: 10});

    // @ts-expect-error recipient identity comes from the live Operation, never from client page input.
    const unsafePage: NotificationHistoryPageRequest = {limit: 10, accountId: 'other-account'};
    expect(unsafePage).toBeDefined();
  });
});
