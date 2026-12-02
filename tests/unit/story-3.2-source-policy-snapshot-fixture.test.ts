import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type SnapshotCase = {
  case_id: string;
  provenance: string;
  input: {
    account_policy_revision_id: string;
    project_exclusion_revision_id: string;
    source_identity_set: string[];
    account_source_enabled: boolean;
    project_source_excluded: boolean;
  };
  expected_outcome: 'eligible' | 'ineligible';
};

type SnapshotFixture = {
  fixture_kind: string;
  story: string;
  cases: SnapshotCase[];
};

const expectedCaseIds = [
  'source-eligible-at-fixed-snapshot',
  'equivalent-input-repeats-at-fixed-snapshot',
  'source-ineligible-under-later-account-snapshot',
];

const hasExactCaseIds = (cases: SnapshotCase[]): boolean =>
  [...cases.map(({ case_id }) => case_id)].sort().join('\n') ===
  [...expectedCaseIds].sort().join('\n');

const fixture = JSON.parse(
  readFileSync(
    new URL('../fixtures/story-3.2-source-policy-snapshot.json', import.meta.url),
    'utf8',
  ),
) as SnapshotFixture;

describe('Story 3.2 source-policy snapshot fixture', () => {
  it('contains exactly the documented cases and detects an omitted case', () => {
    expect(fixture.fixture_kind).toBe('synthetic-source-policy-snapshot-examples');
    expect(fixture.story).toBe('3.2');
    expect(fixture.cases.map(({ case_id }) => case_id)).toEqual(expectedCaseIds);
    expect(hasExactCaseIds(fixture.cases)).toBe(true);

    const withoutRepeatCase = fixture.cases.filter(
      ({ case_id }) => case_id !== 'equivalent-input-repeats-at-fixed-snapshot',
    );
    expect(hasExactCaseIds(withoutRepeatCase)).toBe(false);
  });

  it('records synthetic pinned revisions and an explicit source identity for every case', () => {
    for (const item of fixture.cases) {
      expect(item.provenance.trim()).not.toBe('');
      expect(item.input.account_policy_revision_id).toMatch(
        /^synthetic-account-policy-revision-\d{3}$/,
      );
      expect(item.input.project_exclusion_revision_id).toMatch(
        /^synthetic-project-exclusion-revision-\d{3}$/,
      );
      expect(item.input.source_identity_set).toEqual(['synthetic-source-alpha']);
    }
  });

  it('repeats the eligible outcome for equivalent input at the same pinned snapshot', () => {
    const fixedSnapshot = fixture.cases[0];
    const repeatedSnapshot = fixture.cases[1];

    expect(repeatedSnapshot.input).toEqual(fixedSnapshot.input);
    expect(fixedSnapshot.expected_outcome).toBe('eligible');
    expect(repeatedSnapshot.expected_outcome).toBe(fixedSnapshot.expected_outcome);
  });

  it('records ineligibility under the later disabled Account-policy snapshot', () => {
    const fixedSnapshot = fixture.cases[0];
    const laterSnapshot = fixture.cases[2];

    expect(laterSnapshot.input.account_policy_revision_id).not.toBe(
      fixedSnapshot.input.account_policy_revision_id,
    );
    expect(laterSnapshot.input.project_exclusion_revision_id).toBe(
      fixedSnapshot.input.project_exclusion_revision_id,
    );
    expect(laterSnapshot.input.account_source_enabled).toBe(false);
    expect(laterSnapshot.input.project_source_excluded).toBe(false);
    expect(laterSnapshot.expected_outcome).toBe('ineligible');
  });
});
