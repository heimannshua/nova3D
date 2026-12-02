import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type MeshEligibilityCase = {
  case_id: string;
  artifact_kind: string;
  artifact_model_revision: string;
  eligible_for_validation: boolean;
};

type MeshEligibilityFixture = {
  synthetic: boolean;
  target_model_revision: string;
  cases: MeshEligibilityCase[];
};

const fixture = JSON.parse(
  readFileSync(
    new URL(
      '../fixtures/story-6.2-mesh-validation-eligibility.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as MeshEligibilityFixture;

const findCase = (caseId: string): MeshEligibilityCase => {
  const match = fixture.cases.find(({ case_id }) => case_id === caseId);
  expect(match, `fixture case ${caseId}`).toBeDefined();
  return match!;
};

describe('Story 6.2 mesh validation eligibility fixture', () => {
  it('marks only a current-revision canonical manufacturing mesh eligible', () => {
    expect(fixture.synthetic).toBe(true);

    const eligibleCases = fixture.cases.filter(
      ({ eligible_for_validation }) => eligible_for_validation,
    );
    expect(eligibleCases.map(({ case_id }) => case_id)).toEqual([
      'current-canonical-manufacturing-mesh',
    ]);

    expect(findCase('current-canonical-manufacturing-mesh')).toMatchObject({
      artifact_kind: 'canonical_manufacturing_mesh',
      artifact_model_revision: fixture.target_model_revision,
      eligible_for_validation: true,
    });
  });

  it('denies a preview derivative even when its model revision is current', () => {
    expect(findCase('current-revision-preview-derivative')).toMatchObject({
      artifact_kind: 'preview_derivative',
      artifact_model_revision: fixture.target_model_revision,
      eligible_for_validation: false,
    });
  });

  it('denies a canonical manufacturing mesh from a stale revision', () => {
    const staleMesh = findCase('stale-revision-canonical-mesh');

    expect(staleMesh.artifact_kind).toBe('canonical_manufacturing_mesh');
    expect(staleMesh.artifact_model_revision).not.toBe(
      fixture.target_model_revision,
    );
    expect(staleMesh.eligible_for_validation).toBe(false);
  });
});
