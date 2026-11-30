import {describe, expect, it} from 'vitest';
import {matchesTranscriptionConfirmation} from '@/lib/jobs/transcription-confirmation';

const proposal = {
  operationId: 'operation-123',
  proposalRevisionId: 'revision-456',
};

describe('matchesTranscriptionConfirmation', () => {
  it('matches the same nonempty operation and proposal revision', () => {
    expect(matchesTranscriptionConfirmation(proposal, {...proposal})).toBe(true);
  });

  it('does not match a different operation', () => {
    expect(matchesTranscriptionConfirmation(proposal, {...proposal, operationId: 'operation-other'})).toBe(false);
  });

  it('does not match a different proposal revision', () => {
    expect(matchesTranscriptionConfirmation(proposal, {...proposal, proposalRevisionId: 'revision-other'})).toBe(false);
  });

  it('rejects an empty proposal operation ID', () => {
    expect(matchesTranscriptionConfirmation({...proposal, operationId: ''}, proposal)).toBe(false);
  });

  it('rejects an empty confirmation operation ID', () => {
    expect(matchesTranscriptionConfirmation(proposal, {...proposal, operationId: ''})).toBe(false);
  });

  it('rejects an empty proposal revision ID', () => {
    expect(matchesTranscriptionConfirmation({...proposal, proposalRevisionId: ''}, proposal)).toBe(false);
  });

  it('rejects an empty confirmation revision ID', () => {
    expect(matchesTranscriptionConfirmation(proposal, {...proposal, proposalRevisionId: ''})).toBe(false);
  });
});
