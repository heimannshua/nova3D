import {describe, expect, it} from 'vitest';
import {matchesRecordedDisputeCharge} from '@/lib/usage/dispute-charge-binding';

describe('matchesRecordedDisputeCharge', () => {
  const recorded = {chargeId: 'ch_123', livemode: true};

  it('matches the exact charge in the same mode', () => {
    expect(matchesRecordedDisputeCharge(recorded, {chargeId: 'ch_123', livemode: true})).toBe(true);
  });

  it('rejects another charge', () => {
    expect(matchesRecordedDisputeCharge(recorded, {chargeId: 'ch_456', livemode: true})).toBe(false);
  });

  it('rejects a mode mismatch', () => {
    expect(matchesRecordedDisputeCharge(recorded, {chargeId: 'ch_123', livemode: false})).toBe(false);
  });

  it('rejects empty charge IDs', () => {
    expect(matchesRecordedDisputeCharge({chargeId: '', livemode: true}, {chargeId: '', livemode: true})).toBe(false);
    expect(matchesRecordedDisputeCharge(recorded, {chargeId: '', livemode: true})).toBe(false);
  });
});
