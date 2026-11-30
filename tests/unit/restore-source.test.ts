import {describe, expect, it} from 'vitest';
import {isEligibleRestoreSource} from '@/lib/revisions/restore-source';

describe('isEligibleRestoreSource', () => {
  it.each([
    {tombstoned: false, manifestVerified: false, expected: false},
    {tombstoned: false, manifestVerified: true, expected: true},
    {tombstoned: true, manifestVerified: false, expected: false},
    {tombstoned: true, manifestVerified: true, expected: false},
  ])('returns $expected for tombstoned=$tombstoned and manifestVerified=$manifestVerified', ({tombstoned, manifestVerified, expected}) => {
    expect(isEligibleRestoreSource({tombstoned, manifestVerified})).toBe(expected);
  });
});
