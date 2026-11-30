import {describe, expect, it} from 'vitest';
import {matchesCompletionPolicyEpoch} from '@/lib/jobs/completion-policy-epoch';

describe('matchesCompletionPolicyEpoch', () => {
  it('matches equal nonnegative epochs', () => {
    expect(matchesCompletionPolicyEpoch(BigInt(0), BigInt(0))).toBe(true);
    expect(matchesCompletionPolicyEpoch(BigInt(7), BigInt(7))).toBe(true);
  });

  it('rejects a lower or higher current epoch', () => {
    expect(matchesCompletionPolicyEpoch(BigInt(8), BigInt(7))).toBe(false);
    expect(matchesCompletionPolicyEpoch(BigInt(7), BigInt(8))).toBe(false);
  });

  it('rejects negative epochs', () => {
    expect(matchesCompletionPolicyEpoch(BigInt(-1), BigInt(-1))).toBe(false);
    expect(matchesCompletionPolicyEpoch(BigInt(-1), BigInt(0))).toBe(false);
    expect(matchesCompletionPolicyEpoch(BigInt(0), BigInt(-1))).toBe(false);
  });

  it('compares large epochs exactly without number conversion', () => {
    const epoch = BigInt('9007199254740993123456789');
    expect(matchesCompletionPolicyEpoch(epoch, epoch)).toBe(true);
    expect(matchesCompletionPolicyEpoch(epoch, epoch + BigInt(1))).toBe(false);
  });
});
