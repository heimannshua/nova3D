import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type ApprovalCase = {
  id: string;
  input: {
    sameAccountOwner: boolean;
    displayedDigest: string;
    currentDigest: string;
  };
  expected: {
    eligibleForFurtherChecks: boolean;
    approvalWrites?: number;
  };
};

type ApprovalFixture = { story: string; cases: ApprovalCase[] };

const fixture = JSON.parse(
  readFileSync(
    new URL('../fixtures/story-5.5-exact-digest-approval.json', import.meta.url),
    'utf8',
  ),
) as ApprovalFixture;

const expectedCaseIds = [
  'non-owner-matching',
  'owner-matching',
  'owner-stale-digest',
].sort();

const hasExactCaseSet = (cases: ApprovalCase[]): boolean =>
  cases.length === expectedCaseIds.length &&
  cases.map(({ id }) => id).sort().every((id, index) => id === expectedCaseIds[index]);

const findCase = (id: string): ApprovalCase | undefined =>
  fixture.cases.find((approvalCase) => approvalCase.id === id);

describe('Story 5.5 exact-digest approval fixture', () => {
  it('contains only the three required cases and detects an omitted stale-digest case', () => {
    expect(fixture.story).toBe('5.5');
    expect(Object.keys(fixture).sort()).toEqual(['cases', 'story']);
    expect(hasExactCaseSet(fixture.cases)).toBe(true);

    const withoutRequiredNegativeCase = fixture.cases.filter(
      ({ id }) => id !== 'owner-stale-digest',
    );
    expect(hasExactCaseSet(withoutRequiredNegativeCase)).toBe(false);
  });

  it('marks the owner-matching digest case eligible for further checks', () => {
    const ownerMatching = findCase('owner-matching');

    expect(ownerMatching).toBeDefined();
    expect(ownerMatching?.input).toEqual({
      sameAccountOwner: true,
      displayedDigest: 'digest-a',
      currentDigest: 'digest-a',
    });
    expect(ownerMatching?.expected).toEqual({ eligibleForFurtherChecks: true });
  });

  it('denies the owner case when its displayed digest is stale without approval writes', () => {
    const ownerStaleDigest = findCase('owner-stale-digest');

    expect(ownerStaleDigest).toBeDefined();
    expect(ownerStaleDigest?.input).toEqual({
      sameAccountOwner: true,
      displayedDigest: 'digest-a',
      currentDigest: 'digest-b',
    });
    expect(ownerStaleDigest?.expected).toEqual({
      eligibleForFurtherChecks: false,
      approvalWrites: 0,
    });
  });

  it('denies a matching digest for a non-owner without approval writes', () => {
    const nonOwnerMatching = findCase('non-owner-matching');

    expect(nonOwnerMatching).toBeDefined();
    expect(nonOwnerMatching?.input).toEqual({
      sameAccountOwner: false,
      displayedDigest: 'digest-a',
      currentDigest: 'digest-a',
    });
    expect(nonOwnerMatching?.expected).toEqual({
      eligibleForFurtherChecks: false,
      approvalWrites: 0,
    });
  });
});
