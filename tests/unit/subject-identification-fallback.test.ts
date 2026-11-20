import {describe, expect, it} from 'vitest';
import {subjectIdentificationFallbackAction} from '@/lib/jobs/subject-identification-fallback';

describe('subjectIdentificationFallbackAction', () => {
  it.each(['provider_unavailable', 'timeout', 'ambiguous'] as const)(
    'returns only the manual entry action for %s',
    (outcome) => {
      expect(subjectIdentificationFallbackAction(outcome)).toBe('manual_entry');
    },
  );

  it('rejects success even if a caller bypasses the input type', () => {
    expect(() => {
      // @ts-expect-error Success is outside the classified failure contract.
      subjectIdentificationFallbackAction('success');
    }).toThrow(TypeError);
  });
});
