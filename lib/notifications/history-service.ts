import {AccountsUnavailableError, callApi} from '@/lib/accounts';
import {jobNotificationKinds} from '@/lib/notifications/job-producer-contract';
import {
  notificationHistoryQuery,
  notificationHistoryReadFailure,
  parseNotificationHistoryEntry,
  type NotificationHistoryPageRequest,
  type NotificationHistoryResult,
} from '@/lib/notifications/history-reader-contract';
import type {Operation} from '@/lib/authority';

const registeredKinds = new Set<string>(Object.values(jobNotificationKinds));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Read the authenticated operation's notification history through the RPC's live-authority check. */
export async function readNotificationHistory(
  operation: Operation,
  page: NotificationHistoryPageRequest,
  options: {timeoutMs?: number} = {},
): Promise<NotificationHistoryResult> {
  try {
    const query = notificationHistoryQuery(operation, page);
    const response = await callApi(
      'read_job_notification_history',
      {
        p_recipient_account_id: query.recipient.accountId,
        p_epoch: operation.epoch,
        p_limit: query.pagination.limit,
        p_cursor: query.pagination.cursor ?? null,
      },
      options,
    );

    if (!isRecord(response)) return notificationHistoryReadFailure('unknown');
    if (response.status === 'unavailable') return notificationHistoryReadFailure('inaccessible');
    if (response.status !== 'available' || !Array.isArray(response.entries)) {
      return notificationHistoryReadFailure('unknown');
    }
    if (response.entries.length > query.pagination.limit) {
      return notificationHistoryReadFailure('unknown');
    }

    const entries = response.entries.map((entry) =>
      parseNotificationHistoryEntry(entry, (kind) => registeredKinds.has(kind)),
    );
    if (entries.some((entry) => entry === null)) return notificationHistoryReadFailure('unknown');

    return {
      status: 'available',
      entries: entries.filter((entry): entry is NonNullable<typeof entry> => entry !== null),
    };
  } catch (error) {
    return notificationHistoryReadFailure(
      error instanceof AccountsUnavailableError && error.retryable ? 'transient' : 'unknown',
    );
  }
}
