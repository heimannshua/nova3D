import { describe, expect, it } from 'vitest';

import fixture from '../fixtures/story-7.2-offline-cache-policy.json';

describe('Story 7.2 offline cache policy fixture', () => {
  it('marks the public app shell as the sole eligible example', () => {
    const eligible = fixture.cases.filter(
      ({ expected }) => expected.cache_disposition === 'eligible_under_future_public_allowlist',
    );

    expect(eligible.map(({ case_id }) => case_id)).toEqual(['public-shell-eligible']);
    expect(eligible[0]?.request.resource_class).toBe('public app shell');
  });

  it('denies authenticated, account, session, API, and private ticket responses', () => {
    const denied = fixture.cases.filter(({ expected }) => expected.cache_disposition === 'denied');

    expect(denied.map(({ case_id }) => case_id)).toEqual([
      'authenticated-html-denied',
      'account-response-denied',
      'session-response-denied',
      'api-response-denied',
      'private-gateway-ticket-response-denied',
      'same-private-url-across-sessions-not-reused',
    ]);

    for (const example of denied) {
      expect(example.expected.private_reusable_entry_produced).toBe(false);
    }

    const signOutCases = denied.filter(
      ({ expected }) => 'private_bytes_remain_after_sign_out' in expected,
    );

    expect(signOutCases.map(({ case_id }) => case_id)).toEqual([
      'authenticated-html-denied',
      'account-response-denied',
      'session-response-denied',
      'api-response-denied',
      'private-gateway-ticket-response-denied',
    ]);
    for (const example of signOutCases) {
      expect(example.expected.private_bytes_remain_after_sign_out).toBe(false);
    }
  });

  it('does not make the same private URL reusable across synthetic sessions', () => {
    const example = fixture.cases.find(({ case_id }) => case_id === 'same-private-url-across-sessions-not-reused');

    expect(example?.sessions).toEqual([
      { session_label: 'synthetic-session-a', expected_private_reusable_cache_entry: false },
      { session_label: 'synthetic-session-b', expected_private_reusable_cache_entry: false },
    ]);
  });
});
