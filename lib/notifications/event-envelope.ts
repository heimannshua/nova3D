export type NotificationEventTarget = Readonly<{
  kind: 'project';
  projectId: string;
}>;

export type NotificationEventEnvelope = Readonly<{
  sourceEventId: string;
  recipientAccountId: string;
  notificationKind: string;
  target: NotificationEventTarget;
}>;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/** Parse the allow-listed, in-app event fields and discard all unrelated payload data. */
export function parseNotificationEventEnvelope(value: unknown): NotificationEventEnvelope | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;

  const envelope = value as Record<string, unknown>;
  const {sourceEventId, recipientAccountId, notificationKind, target} = envelope;
  if (
    !isNonEmptyString(sourceEventId) ||
    !isNonEmptyString(recipientAccountId) ||
    !isNonEmptyString(notificationKind)
  ) {
    return null;
  }

  if (typeof target !== 'object' || target === null || Array.isArray(target)) return null;
  const {kind, projectId} = target as Record<string, unknown>;
  if (kind !== 'project' || !isNonEmptyString(projectId)) return null;

  return {
    sourceEventId,
    recipientAccountId,
    notificationKind,
    target: {kind, projectId},
  };
}
