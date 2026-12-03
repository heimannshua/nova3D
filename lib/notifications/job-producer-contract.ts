import {
  parseNotificationEventEnvelope,
  type NotificationEventEnvelope,
} from '@/lib/notifications/event-envelope';

export type PersistedNotificationJob = Readonly<{
  id: string;
  ownerAccountId: string;
  projectId: string;
}>;

export type CommittedJobTransition = Readonly<{
  committed: boolean;
  sourceEventId: string;
  jobId: string;
  ownerAccountId: string;
  projectId: string;
  outcome: string;
}>;

export const jobNotificationKinds = {
  completed: 'job.completed',
  failed: 'job.failed',
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** Project a committed terminal transition and its persisted Job into an in-app envelope. */
export function projectCommittedJobNotification(
  transition: unknown,
  persistedJob: unknown,
): NotificationEventEnvelope | null {
  if (!isRecord(transition) || !isRecord(persistedJob)) return null;

  const {
    committed,
    sourceEventId,
    jobId,
    ownerAccountId,
    projectId,
    outcome,
  } = transition;
  const {id: persistedJobId, ownerAccountId: persistedOwnerAccountId, projectId: persistedProjectId} =
    persistedJob;

  if (
    committed !== true ||
    !isNonBlankString(sourceEventId) ||
    !isNonBlankString(jobId) ||
    !isNonBlankString(ownerAccountId) ||
    !isNonBlankString(projectId) ||
    !isNonBlankString(persistedJobId) ||
    !isNonBlankString(persistedOwnerAccountId) ||
    !isNonBlankString(persistedProjectId) ||
    jobId !== persistedJobId ||
    ownerAccountId !== persistedOwnerAccountId ||
    projectId !== persistedProjectId
  ) {
    return null;
  }

  const notificationKind =
    outcome === 'completed'
      ? jobNotificationKinds.completed
      : outcome === 'failed'
        ? jobNotificationKinds.failed
        : null;
  if (notificationKind === null) return null;

  return parseNotificationEventEnvelope({
    sourceEventId,
    recipientAccountId: persistedOwnerAccountId,
    notificationKind,
    target: {kind: 'project', projectId: persistedProjectId},
  });
}
