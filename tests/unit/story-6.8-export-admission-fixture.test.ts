import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type AdmissionCase = {
  id: string;
  input: {
    approval: 'exact' | 'stale' | 'missing';
    validation: 'current_pass' | 'stale' | 'missing';
  };
  expected: {
    eligibleForFurtherChecks: boolean;
    packagesCreated?: number;
    ticketsIssued?: number;
  };
};

type AdmissionFixture = {
  story: string;
  cases: AdmissionCase[];
};

const fixture = JSON.parse(
  readFileSync(
    new URL('../fixtures/story-6.8-export-admission.json', import.meta.url),
    'utf8',
  ),
) as AdmissionFixture;

const eligibleForFurtherChecks = (item: AdmissionCase['input']): boolean =>
  item.approval === 'exact' && item.validation === 'current_pass';

describe('Story 6.8 export admission fixture', () => {
  it('identifies the Story 6.8 fixture and its five approval/validation cases', () => {
    expect(fixture.story).toBe('Story 6.8 export admission');
    expect(fixture.cases.map(({ id }) => id)).toEqual([
      'exact-and-current',
      'stale-approval',
      'missing-approval',
      'stale-validation',
      'missing-validation',
    ]);
  });

  it.each(fixture.cases)(
    '$id matches fail-closed admission expectations',
    (item) => {
      const eligible = eligibleForFurtherChecks(item.input);

      expect(item.expected.eligibleForFurtherChecks).toBe(eligible);

      if (eligible) {
        expect(item.id).toBe('exact-and-current');
        expect(item.expected).toEqual({ eligibleForFurtherChecks: true });
        return;
      }

      expect(item.expected.packagesCreated).toBe(0);
      expect(item.expected.ticketsIssued).toBe(0);
    },
  );
});
