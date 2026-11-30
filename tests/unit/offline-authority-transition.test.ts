import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {reduceOfflineAuthority, type OfflineAuthorityObservation, type OfflineAuthorityState} from '../../lib/offline/authority-transition';

type Case = {
  name: string;
  state: OfflineAuthorityState;
  observation: OfflineAuthorityObservation;
  expected: OfflineAuthorityState;
  effective: 'permitted_local' | 'locked_disabled' | 'tombstoned';
  purgeRequired: unknown;
};

const cases = JSON.parse(readFileSync(new URL('../fixtures/story-7.5-authority-transition.json', import.meta.url), 'utf8')) as Case[];

describe('reduceOfflineAuthority synthetic transition table', () => {
  it.each(cases)('$name', ({state, observation, expected, effective, purgeRequired}) => {
    expect(reduceOfflineAuthority(state, observation)).toEqual({next: expected, effective, purgeRequired});
  });

  it('keeps account deletion terminal after auth loss and replays purge', () => {
    const deleted = cases.find((item) => item.name === 'account deletion is terminal and purge replays')!;
    const tombstone = {account: deleted.expected.account, project: deleted.expected.project};
    expect(reduceOfflineAuthority(tombstone, {scope: 'account', accountId: 'a1', status: 'active', revision: '99', authorizationEpoch: '99'}).purgeRequired).toEqual({scope: 'account', accountId: 'a1'});
  });

  it('escalates a Project-only purge to Account scope after matching Account deletion', () => {
    const projectDeletion = cases.find((item) => item.name === 'project deletion while account locked remains project purge after reenable')!;
    const afterProjectDeletion = reduceOfflineAuthority(projectDeletion.state, projectDeletion.observation);
    expect(afterProjectDeletion.purgeRequired).toEqual({scope: 'project', accountId: 'a1', projectId: 'p1'});

    const afterAccountDeletion = reduceOfflineAuthority(afterProjectDeletion.next, {
      scope: 'account', accountId: 'a1', status: 'deleted', revision: '13', authorizationEpoch: null,
    });
    expect(afterAccountDeletion.next.project).toEqual(afterProjectDeletion.next.project);
    expect(afterAccountDeletion.effective).toBe('tombstoned');
    expect(afterAccountDeletion.purgeRequired).toEqual({scope: 'account', accountId: 'a1'});
  });

  it('keeps Project-only purge when Account deletion has a mismatched scope', () => {
    const projectDeletion = cases.find((item) => item.name === 'project deletion while account locked remains project purge after reenable')!;
    const afterProjectDeletion = reduceOfflineAuthority(projectDeletion.state, projectDeletion.observation);
    const negativeControl = reduceOfflineAuthority(afterProjectDeletion.next, {
      scope: 'account', accountId: 'other', status: 'deleted', revision: '99', authorizationEpoch: null,
    });
    expect(negativeControl.next).toEqual(afterProjectDeletion.next);
    expect(negativeControl.purgeRequired).toEqual({scope: 'project', accountId: 'a1', projectId: 'p1'});
  });

  it('does not advance a locked account revision on stale, equal epoch, or missing epoch', () => {
    for (const name of ['equal account revision cannot unlock', 'equal epoch cannot unlock', 'missing epoch cannot unlock']) {
      const item = cases.find((candidate) => candidate.name === name)!;
      expect(reduceOfflineAuthority(item.state, item.observation).next.account).toEqual(item.state.account);
    }
  });
});
