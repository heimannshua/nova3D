import {describe, expect, it} from 'vitest';

import {matchesPublicationBinding} from '@/lib/cad/publication-binding';

describe('matchesPublicationBinding', () => {
  it('matches the same nonempty attempt and revision pair', () => {
    const binding = {attemptId: 'attempt-a', revisionId: 'revision-a'};

    expect(matchesPublicationBinding(binding, binding)).toBe(true);
  });

  it('rejects a stale attempt', () => {
    expect(
      matchesPublicationBinding(
        {attemptId: 'attempt-a', revisionId: 'revision-a'},
        {attemptId: 'attempt-b', revisionId: 'revision-a'},
      ),
    ).toBe(false);
  });

  it('rejects a different revision', () => {
    expect(
      matchesPublicationBinding(
        {attemptId: 'attempt-a', revisionId: 'revision-a'},
        {attemptId: 'attempt-a', revisionId: 'revision-b'},
      ),
    ).toBe(false);
  });

  it.each([
    ['current attempt ID', {attemptId: '', revisionId: 'revision-a'}, {attemptId: '', revisionId: 'revision-a'}],
    ['current revision ID', {attemptId: 'attempt-a', revisionId: ''}, {attemptId: 'attempt-a', revisionId: ''}],
    ['proposed attempt ID', {attemptId: 'attempt-a', revisionId: 'revision-a'}, {attemptId: '', revisionId: 'revision-a'}],
    ['proposed revision ID', {attemptId: 'attempt-a', revisionId: 'revision-a'}, {attemptId: 'attempt-a', revisionId: ''}],
  ] as const)('rejects a missing %s', (_field, current, proposed) => {
    expect(matchesPublicationBinding(current, proposed)).toBe(false);
  });
});
