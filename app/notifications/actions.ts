'use server';

import {withActiveAccount} from '@/lib/auth';
import {operationOf} from '@/lib/authority';
import {readNotificationHistory} from '@/lib/notifications/history-service';
import {
  parseNotificationHistoryPageRequest,
  type NotificationHistoryResult,
} from '@/lib/notifications/history-reader-contract';

const unavailable: NotificationHistoryResult = {status: 'unavailable'};

/** Read a bounded page for the Account authorized on this request; recipient identity is never caller supplied. */
export async function readNotificationHistoryAction(input: unknown): Promise<NotificationHistoryResult> {
  const page = parseNotificationHistoryPageRequest(input);
  if (page === null || page.limit > 50) return unavailable;

  return withActiveAccount({unavailable}, async ({access, budget}) =>
    readNotificationHistory(operationOf(access.account), page, {timeoutMs: budget.remaining()}),
  );
}
