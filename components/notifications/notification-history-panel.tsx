import {useId} from 'react';

import type {
  NotificationHistoryResult,
  RegisteredNotificationKind,
} from '@/lib/notifications/history-reader-contract';

export type NotificationHistoryPanelLabels = Readonly<{
  title: string;
  entries: string;
  empty: string;
  unavailable: string;
  retry: string;
  read: string;
  unread: string;
  kind: (kind: RegisteredNotificationKind) => string;
  time: (createdAt: string) => string;
}>;

export type NotificationHistoryPanelProps = Readonly<{
  result: NotificationHistoryResult;
  labels: NotificationHistoryPanelLabels;
}>;

/** Presentational history only: callers supply the already-authorized result and localized labels. */
export function NotificationHistoryPanel({result, labels}: NotificationHistoryPanelProps) {
  const titleId = useId();

  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId}>{labels.title}</h2>
      {result.status === 'unavailable' ? (
        <p role="status">{labels.unavailable}</p>
      ) : result.status === 'retry' ? (
        <p role="status">{labels.retry}</p>
      ) : result.entries.length === 0 ? (
        <p role="status">{labels.empty}</p>
      ) : (
        <ul aria-label={labels.entries}>
          {result.entries.map((entry) => (
            <li key={entry.notificationId}>
              <span>{labels.kind(entry.notificationKind)}</span>
              {' · '}
              <time dateTime={entry.createdAt}>{labels.time(entry.createdAt)}</time>
              {' · '}
              <span>{entry.readAt === null ? labels.unread : labels.read}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
