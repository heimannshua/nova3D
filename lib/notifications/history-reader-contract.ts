import type {Operation} from '../authority.ts';

declare const notificationHistoryCursorBrand: unique symbol;
declare const registeredNotificationKindBrand: unique symbol;

export type NotificationHistoryCursor = string & {
  readonly [notificationHistoryCursorBrand]: true;
};

export type RegisteredNotificationKind = string & {
  readonly [registeredNotificationKindBrand]: true;
};

export type NotificationHistoryPageRequest = Readonly<{
  cursor?: NotificationHistoryCursor;
  limit: number;
}>;

export type NotificationHistoryEntry = Readonly<{
  notificationId: string;
  notificationKind: RegisteredNotificationKind;
  target: Readonly<{kind: 'project'; projectId: string}>;
  createdAt: string;
  readAt: string | null;
  cursor: NotificationHistoryCursor;
}>;

export type NotificationHistoryResult =
  | Readonly<{status: 'available'; entries: readonly NotificationHistoryEntry[]}>
  | Readonly<{status: 'unavailable'}>
  | Readonly<{status: 'retry'}>;

export type NotificationHistoryQuery = Readonly<{
  recipient: Readonly<{accountId: Operation['accountId']}>;
  pagination: Readonly<{
    limit: number;
    cursor?: NotificationHistoryCursor;
  }>;
}>;

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** Parse untrusted page-only input; recipient identity belongs to the live Operation, not the request. */
export function parseNotificationHistoryPageRequest(value: unknown): NotificationHistoryPageRequest | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;

  const request = value as Record<string, unknown>;
  if (Object.keys(request).some((key) => key !== 'cursor' && key !== 'limit')) return null;
  if (!Number.isSafeInteger(request.limit) || (request.limit as number) < 1) return null;
  if (request.cursor !== undefined && !isNonBlankString(request.cursor)) return null;

  return request.cursor === undefined
    ? {limit: request.limit as number}
    : {limit: request.limit as number, cursor: request.cursor as NotificationHistoryCursor};
}

/** Bind recipient scope from the live Operation before attaching pagination controls. */
export function notificationHistoryQuery(
  operation: Operation,
  page: NotificationHistoryPageRequest,
): NotificationHistoryQuery {
  if (!isNonBlankString(operation?.accountId) || !Number.isSafeInteger(operation.epoch) || operation.epoch < 1) {
    throw new TypeError('notification history requires a live Operation principal');
  }
  if (!Number.isSafeInteger(page?.limit) || page.limit < 1) {
    throw new TypeError('notification history page limit must be a positive safe integer');
  }
  if (page.cursor !== undefined && !isNonBlankString(page.cursor)) {
    throw new TypeError('notification history cursor must be nonblank');
  }

  return {
    recipient: {accountId: operation.accountId},
    pagination:
      page.cursor === undefined
        ? {limit: page.limit}
        : {limit: page.limit, cursor: page.cursor},
  };
}

/** Project a stored row to the public history entry, dropping private and unrecognized payload fields. */
export function parseNotificationHistoryEntry(
  value: unknown,
  isRegisteredKind: (kind: string) => boolean,
): NotificationHistoryEntry | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;

  const row = value as Record<string, unknown>;
  const {notificationId, notificationKind, target, createdAt, readAt, cursor} = row;

  if (
    !isNonBlankString(notificationId) ||
    !isNonBlankString(notificationKind) ||
    !isRegisteredKind(notificationKind) ||
    !isNonBlankString(createdAt) ||
    (readAt !== null && !isNonBlankString(readAt)) ||
    !isNonBlankString(cursor) ||
    typeof target !== 'object' ||
    target === null ||
    Array.isArray(target)
  ) {
    return null;
  }

  const projectTarget = target as Record<string, unknown>;
  if (projectTarget.kind !== 'project' || !isNonBlankString(projectTarget.projectId)) return null;

  return {
    notificationId,
    notificationKind: notificationKind as RegisteredNotificationKind,
    target: {kind: 'project', projectId: projectTarget.projectId},
    createdAt,
    readAt,
    cursor: cursor as NotificationHistoryCursor,
  };
}

export function notificationHistoryReadFailure(
  reason: 'unknown' | 'inaccessible' | 'transient',
): NotificationHistoryResult {
  return reason === 'transient' ? {status: 'retry'} : {status: 'unavailable'};
}
