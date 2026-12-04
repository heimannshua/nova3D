import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it} from 'vitest';

import {NotificationHistoryPanel} from '@/components/notifications/notification-history-panel';
import type {
  NotificationHistoryResult,
  RegisteredNotificationKind,
  NotificationHistoryCursor,
} from '@/lib/notifications/history-reader-contract';

const labels = {
  title: 'Notification history',
  entries: 'Notifications',
  empty: 'No notifications yet.',
  unavailable: 'History is unavailable.',
  retry: 'History could not be loaded. Try again later.',
  read: 'Read',
  unread: 'Unread',
  kind: (kind: RegisteredNotificationKind) => kind === 'job.ready' ? 'Job ready' : 'Project update',
  time: (createdAt: string) => createdAt === '2026-12-03T19:00:00.000Z' ? 'Today at 7:00 PM' : 'Yesterday at 6:00 PM',
} as const;

const available: NotificationHistoryResult = {
  status: 'available',
  entries: [
    {
      notificationId: 'private-notification-id',
      notificationKind: 'job.ready' as RegisteredNotificationKind,
      target: {kind: 'project', projectId: 'private-project-id'},
      createdAt: '2026-12-03T19:00:00.000Z',
      readAt: null,
      cursor: 'private-cursor' as NotificationHistoryCursor,
    },
    {
      notificationId: 'another-private-id',
      notificationKind: 'project.updated' as RegisteredNotificationKind,
      target: {kind: 'project', projectId: 'another-private-project-id'},
      createdAt: '2026-12-02T18:00:00.000Z',
      readAt: '2026-12-03T18:30:00.000Z',
      cursor: 'another-private-cursor' as NotificationHistoryCursor,
    },
  ],
};

describe('NotificationHistoryPanel', () => {
  it('validates timestamps before formatting them or assigning dateTime', () => {
    const renderTimestamps = (createdAtValues: string[]) => renderToStaticMarkup(
      <NotificationHistoryPanel
        result={{
          status: 'available',
          entries: createdAtValues.map((createdAt, index) => ({
            ...available.entries[0],
            notificationId: `timestamp-${index}`,
            createdAt,
          })),
        }}
        labels={{
          ...labels,
          time: (createdAt) => createdAt === '' ? 'Time unavailable' : `Formatted: ${createdAt}`,
        }}
      />,
    );

    const validValues = ['2024-02-29T12:34:56+05:30', '2026-12-03T19:00:00Z'];
    const validHtml = renderTimestamps(validValues);
    expect(validHtml).toContain(`<time dateTime="${validValues[0]}">Formatted: ${validValues[0]}</time>`);
    expect(validHtml).toContain(`<time dateTime="${validValues[1]}">Formatted: ${validValues[1]}</time>`);

    const invalidValues = [
      '',
      'not-a-timestamp',
      '2026-12-03T19:00:00',
      '2025-02-29T12:00:00Z',
      '2025-01-01T12:00:00+24:00',
    ];
    const invalidHtml = renderTimestamps(invalidValues);
    const timeTags = invalidHtml.match(/<time(?: [^>]*)?>.*?<\/time>/g) ?? [];

    expect(timeTags).toHaveLength(invalidValues.length);
    expect(timeTags.every((tag) => !tag.includes('dateTime=') && tag.includes('Time unavailable'))).toBe(true);
    for (const invalidValue of invalidValues.slice(1)) {
      expect(invalidHtml).not.toContain(invalidValue);
    }
  });

  it('renders the available entries with accessible names and caller-localized kind, time, and read labels only', () => {
    const html = renderToStaticMarkup(<NotificationHistoryPanel result={available} labels={labels}/>);

    expect(html).toMatch(/<section aria-labelledby="[^"]+">/);
    expect(html).toContain('<h2');
    expect(html).toContain('Notification history</h2>');
    expect(html).toContain('<ul aria-label="Notifications">');
    expect(html).toContain('<li>');
    expect(html).toContain('Job ready');
    expect(html).toContain('Today at 7:00 PM');
    expect(html).toContain('Unread');
    expect(html).toContain('Project update');
    expect(html).toContain('Yesterday at 6:00 PM');
    expect(html).toContain('Read');
    expect(html).not.toContain('private-notification-id');
    expect(html).not.toContain('private-project-id');
    expect(html).not.toContain('private-cursor');
  });

  it('renders an empty available result as a distinct accessible status', () => {
    const html = renderToStaticMarkup(
      <NotificationHistoryPanel result={{status: 'available', entries: []}} labels={labels}/>,
    );

    expect(html).toContain('role="status"');
    expect(html).toContain('No notifications yet.');
    expect(html).not.toContain('<ul');
  });

  it('renders unavailable and retry results as distinct accessible statuses', () => {
    const unavailable = renderToStaticMarkup(
      <NotificationHistoryPanel result={{status: 'unavailable'}} labels={labels}/>,
    );
    const retry = renderToStaticMarkup(
      <NotificationHistoryPanel result={{status: 'retry'}} labels={labels}/>,
    );

    expect(unavailable).toContain('role="status"');
    expect(unavailable).toContain('History is unavailable.');
    expect(retry).toContain('role="status"');
    expect(retry).toContain('History could not be loaded. Try again later.');
    expect(unavailable).not.toContain('Try again later.');
    expect(retry).not.toContain('History is unavailable.');
  });
});
