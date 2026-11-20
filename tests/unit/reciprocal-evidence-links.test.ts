import {describe, expect, it} from 'vitest';
import {
  validateReciprocalEvidenceLinks,
  type ReciprocalEvidenceLinks,
} from '@/lib/cad/reciprocal-evidence-links';

describe('validateReciprocalEvidenceLinks', () => {
  it('is independent of feature, claim, and link input order', () => {
    const links: ReciprocalEvidenceLinks = {
      features: [
        {featureId: 'feature-a', claimIds: ['claim-a', 'claim-b']},
        {featureId: 'feature-b', claimIds: ['claim-b']},
      ],
      claims: [
        {claimId: 'claim-a', featureIds: []},
        {claimId: 'claim-b', featureIds: ['feature-a']},
        {claimId: 'claim-c', featureIds: ['feature-missing']},
      ],
    };
    const reordered: ReciprocalEvidenceLinks = {
      features: [...links.features].reverse().map((feature) => ({
        ...feature,
        claimIds: [...feature.claimIds].reverse(),
      })),
      claims: [...links.claims].reverse().map((claim) => ({
        ...claim,
        featureIds: [...claim.featureIds].reverse(),
      })),
    };

    expect(validateReciprocalEvidenceLinks(reordered).sort()).toEqual(
      validateReciprocalEvidenceLinks(links).sort(),
    );
  });

  it('allows one claim to link reciprocally to two features', () => {
    expect(validateReciprocalEvidenceLinks({
      features: [
        {featureId: 'feature-a', claimIds: ['claim-a']},
        {featureId: 'feature-b', claimIds: ['claim-a']},
      ],
      claims: [{claimId: 'claim-a', featureIds: ['feature-a', 'feature-b']}],
    })).toEqual([]);
  });

  it('rejects a missing inverse link in either direction', () => {
    expect(validateReciprocalEvidenceLinks({
      features: [
        {featureId: 'feature-a', claimIds: ['claim-a']},
        {featureId: 'feature-b', claimIds: []},
      ],
      claims: [
        {claimId: 'claim-a', featureIds: []},
        {claimId: 'claim-b', featureIds: ['feature-b']},
      ],
    }).sort()).toEqual([
      'claim claim-a is missing reciprocal feature link feature-a',
      'feature feature-b is missing reciprocal claim link claim-b',
    ]);
  });

  it('rejects dangling endpoints from features and claims', () => {
    expect(validateReciprocalEvidenceLinks({
      features: [{featureId: 'feature-a', claimIds: ['missing-claim']}],
      claims: [{claimId: 'claim-a', featureIds: ['missing-feature']}],
    }).sort()).toEqual([
      'claim claim-a references unknown feature missing-feature',
      'feature feature-a references unknown claim missing-claim',
    ]);
  });

  it('rejects duplicate feature and claim identities', () => {
    expect(validateReciprocalEvidenceLinks({
      features: [
        {featureId: 'feature-a', claimIds: []},
        {featureId: 'feature-a', claimIds: []},
      ],
      claims: [
        {claimId: 'claim-a', featureIds: []},
        {claimId: 'claim-a', featureIds: []},
      ],
    }).sort()).toEqual([
      'duplicate claim ID: claim-a',
      'duplicate feature ID: feature-a',
    ]);
  });
});
