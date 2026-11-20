export type ReciprocalEvidenceFeatureLinks = Readonly<{
  featureId: string;
  claimIds: readonly string[];
}>;

export type ReciprocalEvidenceClaimLinks = Readonly<{
  claimId: string;
  featureIds: readonly string[];
}>;

export type ReciprocalEvidenceLinks = Readonly<{
  features: readonly ReciprocalEvidenceFeatureLinks[];
  claims: readonly ReciprocalEvidenceClaimLinks[];
}>;

/**
 * Checks normalized links for one already-scoped Model Version.
 * Edge parity does not depend on feature type or source availability, so
 * historical reciprocal links remain valid when a source is disabled.
 */
export function validateReciprocalEvidenceLinks(input: ReciprocalEvidenceLinks): string[] {
  const errors: string[] = [];
  const featureClaims = new Map<string, Set<string>>();
  const claimFeatures = new Map<string, Set<string>>();

  for (const feature of input.features) {
    if (featureClaims.has(feature.featureId)) {
      errors.push(`duplicate feature ID: ${feature.featureId}`);
      continue;
    }
    featureClaims.set(feature.featureId, new Set(feature.claimIds));
  }

  for (const claim of input.claims) {
    if (claimFeatures.has(claim.claimId)) {
      errors.push(`duplicate claim ID: ${claim.claimId}`);
      continue;
    }
    claimFeatures.set(claim.claimId, new Set(claim.featureIds));
  }

  for (const [featureId, claimIds] of featureClaims) {
    for (const claimId of claimIds) {
      const linkedFeatures = claimFeatures.get(claimId);
      if (!linkedFeatures) {
        errors.push(`feature ${featureId} references unknown claim ${claimId}`);
      } else if (!linkedFeatures.has(featureId)) {
        errors.push(`claim ${claimId} is missing reciprocal feature link ${featureId}`);
      }
    }
  }

  for (const [claimId, featureIds] of claimFeatures) {
    for (const featureId of featureIds) {
      const linkedClaims = featureClaims.get(featureId);
      if (!linkedClaims) {
        errors.push(`claim ${claimId} references unknown feature ${featureId}`);
      } else if (!linkedClaims.has(claimId)) {
        errors.push(`feature ${featureId} is missing reciprocal claim link ${claimId}`);
      }
    }
  }

  return errors;
}
