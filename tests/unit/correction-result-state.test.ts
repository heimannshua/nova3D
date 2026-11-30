import {describe, expect, it} from 'vitest';
import {projectCorrectionResultState} from '../../lib/revisions/correction-result-state';

describe('projectCorrectionResultState', () => {
  it('keeps the approved revision on no-change without approving a successor', () => {
    expect(projectCorrectionResultState({
      outcome: 'no_change',
      priorApprovedRevisionId: 'approved-17',
    })).toEqual({
      status: 'no_change',
      priorApprovedRevisionId: 'approved-17',
      generationTransition: false,
      newlyApprovedRevisionId: null,
      canStart: false,
    });
  });

  it('preserves the approved revision, bounded reason and known cost on failure', () => {
    const result = projectCorrectionResultState({
      outcome: 'failed',
      priorApprovedRevisionId: 'approved-17',
      reasonCode: 'x'.repeat(100),
      knownCost: '12.50',
    });

    expect(result).toEqual({
      status: 'failed',
      priorApprovedRevisionId: 'approved-17',
      reasonCode: 'x'.repeat(80),
      knownCost: '12.50',
      generationTransition: false,
      newlyApprovedRevisionId: null,
      canStart: false,
    });
  });

  it('offers permission review without starting work or changing approval', () => {
    expect(projectCorrectionResultState({
      outcome: 'permission_required',
      priorApprovedRevisionId: 'approved-17',
      reasonCode: 'permission_missing',
    })).toEqual({
      status: 'review_permission',
      priorApprovedRevisionId: 'approved-17',
      reasonCode: 'permission_missing',
      generationTransition: false,
      newlyApprovedRevisionId: null,
      canStart: false,
    });
  });
});
