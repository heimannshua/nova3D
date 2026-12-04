import {beforeEach, describe, expect, it, vi} from 'vitest';

const mocks = vi.hoisted(() => ({
  account: {accountId: 'live-account', epoch: 12},
  callApi: vi.fn(),
  withActiveAccount: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({withActiveAccount: mocks.withActiveAccount}));
vi.mock('@/lib/accounts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/accounts')>();
  return {...actual, callApi: mocks.callApi};
});

import {AccountsUnavailableError} from '@/lib/accounts';
import {readNotificationHistoryAction} from '@/app/notifications/actions';
import {readNotificationHistory} from '@/lib/notifications/history-service';

const publicEntry = {
  notificationId: 'event-1',
  notificationKind: 'job.completed',
  target: {kind: 'project', projectId: 'project-1'},
  createdAt: '2026-12-04T10:00:00.000000Z',
  readAt: null,
  cursor: 'eyJ2ZXJzaW9uIjoxfQ',
};

describe('notification history reader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.withActiveAccount.mockImplementation(
      async (_handlers: unknown, run: (context: never) => Promise<unknown>) =>
        run({access: {account: mocks.account}, budget: {remaining: () => 3210}} as never),
    );
  });

  it('accepts only a valid page and rejects caller-selected recipient identity', async () => {
    const invalidInputs: unknown[] = [
      null,
      [],
      {limit: 0},
      {limit: 51},
      {limit: 1.5},
      {limit: 10, cursor: ''},
      {limit: 10, accountId: 'attacker-account'},
      {limit: 10, recipientAccountId: 'attacker-account'},
      {limit: 10, epoch: 1},
    ];

    for (const input of invalidInputs) {
      await expect(readNotificationHistoryAction(input)).resolves.toEqual({status: 'unavailable'});
    }

    expect(mocks.withActiveAccount).not.toHaveBeenCalled();
    expect(mocks.callApi).not.toHaveBeenCalled();
  });

  it('derives RPC identity from the live authorized Account and projects only public fields', async () => {
    mocks.callApi.mockResolvedValue({
      status: 'available',
      entries: [{...publicEntry, privatePayload: {title: 'private'}, recipientAccountId: 'other-account'}],
      debug: 'must not escape',
    });

    await expect(readNotificationHistoryAction({limit: 20, cursor: 'opaque-cursor'})).resolves.toEqual({
      status: 'available',
      entries: [publicEntry],
    });

    expect(mocks.withActiveAccount).toHaveBeenCalledOnce();
    expect(mocks.callApi).toHaveBeenCalledOnce();
    expect(mocks.callApi).toHaveBeenCalledWith(
      'read_job_notification_history',
      {
        p_recipient_account_id: 'live-account',
        p_epoch: 12,
        p_limit: 20,
        p_cursor: 'opaque-cursor',
      },
      {timeoutMs: 3210},
    );
  });

  it('rejects an otherwise-valid RPC page larger than the requested limit', async () => {
    mocks.callApi.mockResolvedValue({
      status: 'available',
      entries: [publicEntry, {...publicEntry, notificationId: 'event-2'}],
    });

    await expect(readNotificationHistory({accountId: 'live-account', epoch: 12}, {limit: 1})).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it('preserves unavailable without exposing RPC details', async () => {
    mocks.callApi.mockResolvedValue({status: 'unavailable', reason: 'private detail'});
    await expect(readNotificationHistoryAction({limit: 1})).resolves.toEqual({status: 'unavailable'});
  });

  it('maps transient RPC failures to retry', async () => {
    mocks.callApi.mockRejectedValue(new AccountsUnavailableError('temporarily offline', {retryable: true}));
    await expect(readNotificationHistory({accountId: 'live-account', epoch: 12}, {limit: 5})).resolves.toEqual({
      status: 'retry',
    });
  });

  it('fails closed for malformed, unknown, or unregistered responses', async () => {
    const invalidResponses: unknown[] = [
      null,
      {status: 'unexpected', entries: [publicEntry]},
      {status: 'available', entries: [publicEntry, {...publicEntry, notificationKind: 'unknown.kind'}]},
      {status: 'available', entries: [{...publicEntry, target: {kind: 'account', accountId: 'other'}}]},
    ];

    for (const body of invalidResponses) {
      mocks.callApi.mockResolvedValueOnce(body);
      await expect(readNotificationHistory({accountId: 'live-account', epoch: 12}, {limit: 5})).resolves.toEqual({
        status: 'unavailable',
      });
    }
  });

  it('maps non-transient RPC failures to unavailable', async () => {
    mocks.callApi.mockRejectedValue(new AccountsUnavailableError('request refused', {retryable: false}));
    await expect(readNotificationHistory({accountId: 'live-account', epoch: 12}, {limit: 5})).resolves.toEqual({
      status: 'unavailable',
    });
  });
});
