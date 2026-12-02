import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type RecipeSafetyFixture = {
  cases: Array<{
    id: string;
    input: Record<string, string>;
    expected: { classification: string };
  }>;
};

const expectedCaseIds = ['script-bearing', 'source-bearing', 'code-bearing'];

const fixture = JSON.parse(
  readFileSync(
    new URL('../fixtures/story-4.2-recipe-safety-cases.json', import.meta.url),
    'utf8',
  ),
) as RecipeSafetyFixture;

const hasExactCaseSet = (cases: RecipeSafetyFixture['cases']) =>
  cases.length === expectedCaseIds.length &&
  cases.every((example, index) => example.id === expectedCaseIds[index]);

describe('Story 4.2 recipe safety fixture', () => {
  it('keeps the exact script, source, and code cases with reject classifications', () => {
    expect(fixture.cases.map(({ id }) => id)).toEqual(expectedCaseIds);

    for (const [id, payloadField] of [
      ['script-bearing', 'script'],
      ['source-bearing', 'source'],
      ['code-bearing', 'code'],
    ] as const) {
      const example = fixture.cases.find((candidate) => candidate.id === id);

      expect(example).toBeDefined();
      expect(Object.keys(example!.input)).toEqual([payloadField]);
      expect(example!.input[payloadField]).toBe(`[synthetic ${payloadField} payload]`);
      expect(example!.expected.classification).toBe('reject');
    }
  });

  it('fails the required-case check when a case is omitted', () => {
    expect(hasExactCaseSet(fixture.cases)).toBe(true);
    expect(
      hasExactCaseSet(fixture.cases.filter(({ id }) => id !== 'source-bearing')),
    ).toBe(false);
  });
});
