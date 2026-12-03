import { describe, expect, it } from 'vitest';

import {
  projectCommittedJobNotification,
  type CommittedJobTransition,
  type PersistedNotificationJob,
} from '@/lib/notifications/job-producer-contract';

const job: PersistedNotificationJob = {
  id: 'job-1',
  ownerAccountId: 'account-1',
  projectId: 'project-1',
};

function transition(
  overrides: Partial<CommittedJobTransition> = {},
): CommittedJobTransition {
  return {
    committed: true,
    sourceEventId: 'event-1',
    jobId: 'job-1',
    ownerAccountId: 'account-1',
    projectId: 'project-1',
    outcome: 'completed',
    ...overrides,
  };
}

describe('projectCommittedJobNotification', () => {
  it('projects a committed completion into the allow-listed in-app envelope', () => {
    expect(projectCommittedJobNotification(transition(), job)).toEqual({
      sourceEventId: 'event-1',
      recipientAccountId: 'account-1',
      notificationKind: 'job.completed',
      target: { kind: 'project', projectId: 'project-1' },
    });
  });

  it('projects a committed failure into its registered kind', () => {
    expect(
      projectCommittedJobNotification(transition({ outcome: 'failed' }), job),
    ).toEqual({
      sourceEventId: 'event-1',
      recipientAccountId: 'account-1',
      notificationKind: 'job.failed',
      target: { kind: 'project', projectId: 'project-1' },
    });
  });

  it('preserves the committed event id when the same transition is redelivered', () => {
    const committed = transition();

    expect(projectCommittedJobNotification(committed, job)).toEqual(
      projectCommittedJobNotification(committed, job),
    );
    expect(projectCommittedJobNotification(committed, job)?.sourceEventId).toBe('event-1');
  });

  it('rejects missing or mismatched Job, owner, Project, and event identities', () => {
    const invalidTransitions = [
      transition({ sourceEventId: '' }),
      transition({ sourceEventId: '  ' }),
      transition({ jobId: '' }),
      transition({ jobId: 'job-other' }),
      transition({ ownerAccountId: '' }),
      transition({ ownerAccountId: 'account-other' }),
      transition({ projectId: '' }),
      transition({ projectId: 'project-other' }),
    ];

    for (const invalid of invalidTransitions) {
      expect(projectCommittedJobNotification(invalid, job)).toBeNull();
    }

    for (const invalidJob of [
      {...job, id: ''},
      {...job, ownerAccountId: ''},
      {...job, projectId: ''},
    ]) {
      expect(projectCommittedJobNotification(transition(), invalidJob)).toBeNull();
    }

    expect(
      projectCommittedJobNotification(transition(), {
        ...job,
        ownerAccountId: 'account-other',
      }),
    ).toBeNull();
    expect(
      projectCommittedJobNotification(transition(), {
        ...job,
        projectId: 'project-other',
      }),
    ).toBeNull();
  });

  it('rejects transitions that have not committed', () => {
    expect(
      projectCommittedJobNotification(transition({ committed: false }), job),
    ).toBeNull();
  });

  it('rejects unsupported terminal kinds', () => {
    expect(
      projectCommittedJobNotification(
        transition({ outcome: 'cancelled' as CommittedJobTransition['outcome'] }),
        job,
      ),
    ).toBeNull();
  });

  it('strips unrelated transition and Job payload fields', () => {
    expect(
      projectCommittedJobNotification(
        { ...transition(), result: { private: 'discard' } },
        { ...job, billingDetails: 'discard' },
      ),
    ).toEqual({
      sourceEventId: 'event-1',
      recipientAccountId: 'account-1',
      notificationKind: 'job.completed',
      target: { kind: 'project', projectId: 'project-1' },
    });
  });
});
