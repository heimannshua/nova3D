/** Caller-normalized outcomes that can be shown without starting new work. */
export type CorrectionResultOutcome = 'no_change' | 'failed' | 'permission_required';

export type CorrectionResultInput = {
  outcome: CorrectionResultOutcome;
  priorApprovedRevisionId: string | null;
  reasonCode?: string | null;
  knownCost?: number | string | null;
};

export type CorrectionResultState = {
  status: 'no_change' | 'failed' | 'review_permission';
  priorApprovedRevisionId: string | null;
  reasonCode?: string;
  knownCost?: number | string;
  /** This projection never approves a revision or transitions generation. */
  generationTransition: false;
  newlyApprovedRevisionId: null;
  /** A permission result can be reviewed, but this leaf never starts work. */
  canStart: false;
};

const maxReasonCodeLength = 80;

/** Project a normalized correction outcome to read-only UI state. */
export function projectCorrectionResultState(input: CorrectionResultInput): CorrectionResultState {
  const reasonCode = input.reasonCode?.slice(0, maxReasonCodeLength);
  const knownCost = input.knownCost;
  const common = {
    priorApprovedRevisionId: input.priorApprovedRevisionId,
    ...(reasonCode ? {reasonCode} : {}),
    ...(knownCost !== undefined && knownCost !== null ? {knownCost} : {}),
    generationTransition: false as const,
    newlyApprovedRevisionId: null,
    canStart: false as const,
  };

  switch (input.outcome) {
    case 'no_change':
      return {status: 'no_change', ...common};
    case 'failed':
      return {status: 'failed', ...common};
    case 'permission_required':
      return {status: 'review_permission', ...common};
  }
}
