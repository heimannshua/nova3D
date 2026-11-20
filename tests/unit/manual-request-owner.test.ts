import {describe, expect, it} from 'vitest';
import {matchesManualRequestOwner} from '@/lib/usage/manual-request-owner';

describe('matchesManualRequestOwner', () => {
  it('matches the same Account owner', () => {
    expect(matchesManualRequestOwner('account-A', 'account-A')).toBe(true);
  });

  it('rejects a different Account owner', () => {
    expect(matchesManualRequestOwner('account-A', 'account-B')).toBe(false);
  });

  it.each([
    ['', 'account-A'],
    ['account-A', ''],
    ['', ''],
  ])('rejects request Account ID %j and current Account ID %j when either is empty', (requestAccountId, currentAccountId) => {
    expect(matchesManualRequestOwner(requestAccountId, currentAccountId)).toBe(false);
  });

  it('rejects Account IDs that differ only in case', () => {
    expect(matchesManualRequestOwner('account-A', 'account-a')).toBe(false);
  });
});
