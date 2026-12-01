import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { createModelInspectionRecord } from '@/lib/model-inspection/record';

type FixtureInput = {
  requestedRevisionId: string;
  authorizedRevisionIds: string[];
  revision: { id: string; digest: string; deleted: boolean } | null;
  openedRevisionId: string | null;
  navigation: {
    revisionId: string;
    featureId: string;
    evidenceId: string;
  } | null;
  accountId?: string;
  manifestId?: string;
};

type InspectionFixture = {
  story: string;
  cases: Array<{
    id: string;
    input: FixtureInput;
    expected:
      | {
          status: 'recorded';
          revisionId: string;
          digest: string;
          featureId: string;
          evidenceId: string;
        }
      | { status: 'unavailable' };
  }>;
};

const fixtures = JSON.parse(
  readFileSync(new URL('../fixtures/model-inspection-fixtures.json', import.meta.url), 'utf8'),
) as InspectionFixture;

describe('createModelInspectionRecord', () => {
  it('records an authorized exact revision only after matching open and feature/evidence navigation', () => {
    expect(fixtures.story).toBe('4.6');
    const fixture = fixtures.cases.find(
      ({ id }) => id === 'authorized-revision-after-open-and-evidence-navigation',
    );

    expect(fixture).toBeDefined();
    expect(
      createModelInspectionRecord({
        ...fixture!.input,
        authorizedRevisionIds: new Set(fixture!.input.authorizedRevisionIds),
      }),
    ).toEqual(fixture!.expected);
  });

  it('returns the same content-free result for foreign, missing, and deleted revisions', () => {
    const unavailable = fixtures.cases.filter(({ id }) =>
      ['foreign-revision', 'missing-revision', 'deleted-revision'].includes(id),
    );

    const results = unavailable.map(({ input, expected }) => {
      const result = createModelInspectionRecord({
        ...input,
        authorizedRevisionIds: new Set(input.authorizedRevisionIds),
      });
      expect(result).toEqual(expected);
      return result;
    });

    expect(new Set(results.map((result) => JSON.stringify(result))).size).toBe(1);
    expect(results[0]).toEqual({ status: 'unavailable' });
  });

  it('fails closed when the opened revision or feature/evidence navigation is incomplete or mismatched', () => {
    const incomplete = fixtures.cases.filter(({ id }) =>
      [
        'opened-revision-does-not-match',
        'navigation-revision-does-not-match',
        'navigation-requires-feature-and-evidence',
      ].includes(id),
    );

    for (const { input, expected } of incomplete) {
      expect(
        createModelInspectionRecord({
          ...input,
          authorizedRevisionIds: new Set(input.authorizedRevisionIds),
        }),
      ).toEqual(expected);
    }
  });

  it('does not use caller account or manifest metadata as authorization', () => {
    const foreign = fixtures.cases.find(({ id }) => id === 'foreign-revision');

    expect(foreign).toBeDefined();
    expect(
      createModelInspectionRecord({
        ...foreign!.input,
        authorizedRevisionIds: new Set(foreign!.input.authorizedRevisionIds),
      }),
    ).toEqual({ status: 'unavailable' });
  });
});
