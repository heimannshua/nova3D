import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';

type VisibilityCase = {
  id: string;
  eventLabel: string | null;
  recipientLabel: string;
  viewerLabel: string;
  expectedVisibleSet: string[];
};

type VisibilityFixture = {
  cases: VisibilityCase[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isVisibilityCase = (value: unknown): value is VisibilityCase =>
  isRecord(value)
  && typeof value.id === 'string'
  && (typeof value.eventLabel === 'string' || value.eventLabel === null)
  && typeof value.recipientLabel === 'string'
  && typeof value.viewerLabel === 'string'
  && Array.isArray(value.expectedVisibleSet)
  && value.expectedVisibleSet.every((id) => typeof id === 'string');

const fixture = JSON.parse(
  readFileSync(new URL('../fixtures/story-2.10-notification-visibility.json', import.meta.url), 'utf8'),
) as VisibilityFixture;

const findCase = (id: string) => {
  const testCase = fixture.cases.find((entry) => entry.id === id);
  expect(testCase).toBeDefined();
  return testCase!;
};

describe('Story 2.10 notification visibility fixture', () => {
  it('shows the synthetic notification to its intended recipient', () => {
    const testCase = findCase('recipient-sees-own-notification');

    expect(testCase.recipientLabel).toBe('account-a-owner');
    expect(testCase.viewerLabel).toBe(testCase.recipientLabel);
    expect(testCase.expectedVisibleSet).toEqual(['notification-story-2-7-example']);
  });

  it('gives a foreign viewer an empty visible set', () => {
    const testCase = findCase('different-account-sees-no-foreign-notification');

    expect(testCase.viewerLabel).not.toBe(testCase.recipientLabel);
    expect(testCase.expectedVisibleSet).toEqual([]);
  });

  it('gives a null event an empty history', () => {
    const testCase = findCase('empty-history-has-empty-visible-set');

    expect(testCase.eventLabel).toBeNull();
    expect(testCase.expectedVisibleSet).toEqual([]);
  });

  it('rejects a fixture case when the expected-visible-set field is omitted', () => {
    const testCase = findCase('recipient-sees-own-notification');
    const {expectedVisibleSet: _omitted, ...withoutExpectedVisibleSet} = testCase;

    expect(isVisibilityCase(withoutExpectedVisibleSet)).toBe(false);
  });

  it('keeps every fixture case structurally valid', () => {
    expect(fixture.cases.every(isVisibilityCase)).toBe(true);
  });
});
