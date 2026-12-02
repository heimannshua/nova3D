import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';

type GenerationRevisionCase = {
  id: string;
  input: {
    approvedPlanMatches: boolean;
    requestedRevision: string;
    currentRevision: string;
  };
  expected: {
    eligibleForFurtherChecks: boolean;
    newVersions?: number;
    newManifests?: number;
    commitEvents?: number;
  };
};

type GenerationRevisionFixture = {
  story: string;
  cases: GenerationRevisionCase[];
};

const fixture = JSON.parse(
  readFileSync(new URL('../fixtures/story-4.2-generation-revision-fence.json', import.meta.url), 'utf8'),
) as GenerationRevisionFixture;

const findCase = (id: string) => {
  const testCase = fixture.cases.find((entry) => entry.id === id);
  expect(testCase).toBeDefined();
  return testCase!;
};

describe('Story 4.2 generation revision fence fixture', () => {
  it('keeps the complete current and stale revision case set', () => {
    expect(fixture.cases.map(({id}) => id).sort()).toEqual([
      'current-revision',
      'stale-revision',
    ]);
  });

  it('allows the current approved revision to proceed to further checks', () => {
    const testCase = findCase('current-revision');

    expect(testCase.input.approvedPlanMatches).toBe(true);
    expect(testCase.input.requestedRevision).toBe(testCase.input.currentRevision);
    expect(testCase.expected).toEqual({eligibleForFurtherChecks: true});
  });

  it('denies a stale revision without creating versions, manifests, or commit events', () => {
    const testCase = findCase('stale-revision');

    expect(testCase.input.approvedPlanMatches).toBe(true);
    expect(testCase.input.requestedRevision).not.toBe(testCase.input.currentRevision);
    expect(testCase.expected).toEqual({
      eligibleForFurtherChecks: false,
      newVersions: 0,
      newManifests: 0,
      commitEvents: 0,
    });
  });
});
