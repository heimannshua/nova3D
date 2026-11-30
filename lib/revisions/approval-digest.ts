/**
 * Check whether a candidate opaque approval digest exactly matches the approved digest.
 *
 * Both values must already be validated. This comparison does not parse or hash bytes
 * and does not create or verify approval proof.
 */
export function matchesApprovalDigest(approved: string, candidate: string): boolean {
  return approved.length > 0 && candidate.length > 0 && approved === candidate;
}
