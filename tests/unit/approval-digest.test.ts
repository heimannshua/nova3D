import {describe, expect, it} from 'vitest';

import {matchesApprovalDigest} from '@/lib/revisions/approval-digest';

describe('matchesApprovalDigest', () => {
  it('matches exact non-empty digest strings', () => {
    expect(matchesApprovalDigest('digest-a', 'digest-a')).toBe(true);
  });

  it('rejects a single-byte difference', () => {
    expect(matchesApprovalDigest('digest-a', 'digest-b')).toBe(false);
  });

  it('compares digest strings case-sensitively', () => {
    expect(matchesApprovalDigest('Digest-A', 'digest-a')).toBe(false);
  });

  it('rejects empty digest strings', () => {
    expect(matchesApprovalDigest('', '')).toBe(false);
  });
});
