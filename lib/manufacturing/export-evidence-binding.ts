export function matchesExportEvidence(
  digest: string,
  evidence: { validationDigest: string; approvalDigest: string },
): boolean {
  return (
    digest.length > 0 &&
    digest === evidence.validationDigest &&
    digest === evidence.approvalDigest
  );
}
