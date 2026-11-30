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

  it('does not advance a locked account revision on stale, equal epoch, or missing epoch', () => {
    for (const name of ['equal account revision cannot unlock', 'equal epoch cannot unlock', 'missing epoch cannot unlock']) {
      const item = cases.find((candidate) => candidate.name === name)!;
      expect(reduceOfflineAuthority(item.state, item.observation).next.account).toEqual(item.state.account);
    }
  });
});
