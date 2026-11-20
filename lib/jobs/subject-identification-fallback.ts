type IdentificationFailureOutcome = 'provider_unavailable' | 'timeout' | 'ambiguous';

type SubjectIdentificationFallbackAction = 'manual_entry';

export function subjectIdentificationFallbackAction(
  outcome: IdentificationFailureOutcome,
): SubjectIdentificationFallbackAction {
  switch (outcome) {
    case 'provider_unavailable':
    case 'timeout':
    case 'ambiguous':
      return 'manual_entry';
    default:
      throw new TypeError('Unsupported identification failure outcome');
  }
}
