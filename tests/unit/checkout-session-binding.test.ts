import {describe, expect, it} from 'vitest';

import {matchesRecordedCheckoutSession} from '@/lib/usage/checkout-session-binding';

describe('matchesRecordedCheckoutSession', () => {
  it('accepts the same nonempty session ID and livemode', () => {
    expect(
      matchesRecordedCheckoutSession(
        {sessionId: 'cs_test_recorded', livemode: false},
        {sessionId: 'cs_test_recorded', livemode: false},
      ),
    ).toBe(true);
  });

  it('rejects a session ID mismatch when livemode matches', () => {
    expect(
      matchesRecordedCheckoutSession(
        {sessionId: 'cs_test_recorded', livemode: false},
        {sessionId: 'cs_test_observed', livemode: false},
      ),
    ).toBe(false);
  });

  it('rejects a livemode mismatch when the session ID matches', () => {
    expect(
      matchesRecordedCheckoutSession(
        {sessionId: 'cs_test_recorded', livemode: false},
        {sessionId: 'cs_test_recorded', livemode: true},
      ),
    ).toBe(false);
  });

  it.each([
    {recordedSessionId: '', observedSessionId: ''},
    {recordedSessionId: '', observedSessionId: 'cs_test_observed'},
    {recordedSessionId: 'cs_test_recorded', observedSessionId: ''},
  ])('rejects empty session IDs ($recordedSessionId / $observedSessionId)', ({recordedSessionId, observedSessionId}) => {
    expect(
      matchesRecordedCheckoutSession(
        {sessionId: recordedSessionId, livemode: false},
        {sessionId: observedSessionId, livemode: false},
      ),
    ).toBe(false);
  });
});
