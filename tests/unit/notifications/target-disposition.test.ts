import {describe, expect, it} from 'vitest';
import {targetDisposition} from '@/lib/notifications/target-disposition';
import type {TargetResolution} from '@/lib/project-target';

const requestedProjectId = 'project-requested';
const activeAccountId = 'account-active';

const resolved = (projectId = requestedProjectId, accountId = activeAccountId): TargetResolution => ({
  outcome: 'resolved',
  projectId,
  accountId,
  revision: 12,
});

describe('targetDisposition', () => {
  it('projects resolver results to a minimal public disposition', () => {
    const available = targetDisposition(requestedProjectId, activeAccountId, resolved());
    const unavailableResults = [
      targetDisposition(requestedProjectId, activeAccountId, {outcome: 'unavailable'}),
      targetDisposition(requestedProjectId, activeAccountId, {outcome: 'denied'}),
      targetDisposition(requestedProjectId, activeAccountId, resolved('another-project', activeAccountId)),
      targetDisposition(requestedProjectId, activeAccountId, resolved(requestedProjectId, 'another-account')),
    ];
    const retry = targetDisposition(requestedProjectId, activeAccountId, {outcome: 'unreachable'});

    expect(available).toEqual({status: 'available'});
    expect(unavailableResults).toEqual(unavailableResults.map(() => ({status: 'unavailable'})));
    expect(new Set(unavailableResults.map(result => JSON.stringify(result))).size).toBe(1);
    expect(retry).toEqual({status: 'retry'});
    for (const result of [available, ...unavailableResults, retry]) expect(Object.keys(result)).toEqual(['status']);
  });
});
