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

function isValidRfc3339Timestamp(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?([Zz]|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return false;

  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , zone] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);

  if (year < 1 || month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return false;

  const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, isLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day < 1 || day > daysInMonth[month - 1]) return false;

  if (zone !== 'Z' && zone !== 'z') {
    const offsetHour = Number(zone.slice(1, 3));
    const offsetMinute = Number(zone.slice(4, 6));
    if (offsetHour > 23 || offsetMinute > 59) return false;
  }

  return true;
}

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
          {result.entries.map((entry) => {
            const timestampIsValid = isValidRfc3339Timestamp(entry.createdAt);
            const formattedTime = labels.time(timestampIsValid ? entry.createdAt : '');

            return (
              <li key={entry.notificationId}>
                <span>{labels.kind(entry.notificationKind)}</span>
                {' · '}
                <time dateTime={timestampIsValid ? entry.createdAt : undefined}>{formattedTime}</time>
                {' · '}
                <span>{entry.readAt === null ? labels.unread : labels.read}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
