import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {matchesCaptureConfirmation} from '@/lib/offline/capture-confirmation-binding';

type Capture = {
  accountId: string;
  draftId: string;
  imageDigests: readonly string[];
  coverage: {met: boolean};
};

type Confirmation = {
  accountId: string;
  draftId: string;
  subjectConfirmed: boolean;
  scopeConfirmed: boolean;
  outcomeConfirmed: boolean;
  acknowledgedImageDigests?: readonly string[];
};

const fixture = JSON.parse(
  readFileSync(new URL('../fixtures/story-7.9-capture-confirmation.json', import.meta.url), 'utf8'),
) as {
  incompleteCapture: Capture;
  confirmation: Confirmation;
  reorderedConfirmation: Confirmation;
  completeCapture: Capture;
  completeConfirmation: Confirmation;
};

describe('Story 7.9 capture confirmation binding', () => {
  it('accepts the same nonempty Account and draft when subject, scope and outcome are confirmed', () => {
    expect(matchesCaptureConfirmation(fixture.incompleteCapture, fixture.confirmation)).toBe(true);
  });

  it.each([
    ['empty Account', {...fixture.incompleteCapture, accountId: ''}, fixture.confirmation],
    ['blank Account', {...fixture.incompleteCapture, accountId: '   '}, fixture.confirmation],
    ['empty draft', {...fixture.incompleteCapture, draftId: ''}, fixture.confirmation],
    ['blank draft', {...fixture.incompleteCapture, draftId: '   '}, fixture.confirmation],
    ['different Account', fixture.incompleteCapture, {...fixture.confirmation, accountId: 'account-other'}],
    ['different draft', fixture.incompleteCapture, {...fixture.confirmation, draftId: 'draft-other'}],
    ['unconfirmed subject', fixture.incompleteCapture, {...fixture.confirmation, subjectConfirmed: false}],
    ['unconfirmed scope', fixture.incompleteCapture, {...fixture.confirmation, scopeConfirmed: false}],
    ['unconfirmed outcome', fixture.incompleteCapture, {...fixture.confirmation, outcomeConfirmed: false}],
  ])('rejects %s', (_case, capture, confirmation) => {
    expect(matchesCaptureConfirmation(capture, confirmation)).toBe(false);
  });

  it('rejects an acknowledgment after the ordered image digests are reordered', () => {
    expect(matchesCaptureConfirmation(fixture.incompleteCapture, fixture.reorderedConfirmation)).toBe(false);
  });

  it('rejects a replaced or omitted image digest', () => {
    const replaced = {
      ...fixture.confirmation,
      acknowledgedImageDigests: [
        'sha256:synthetic-front-01',
        'sha256:synthetic-left-replacement',
        'sha256:synthetic-back-03',
      ],
    };
    const omitted = {
      ...fixture.confirmation,
      acknowledgedImageDigests: fixture.confirmation.acknowledgedImageDigests?.slice(0, 2),
    };

    expect(matchesCaptureConfirmation(fixture.incompleteCapture, replaced)).toBe(false);
    expect(matchesCaptureConfirmation(fixture.incompleteCapture, omitted)).toBe(false);
  });

  it('rejects a sparse acknowledgment digest list', () => {
    const sparseAcknowledgedImageDigests = fixture.incompleteCapture.imageDigests.slice();
    delete sparseAcknowledgedImageDigests[1];

    expect(matchesCaptureConfirmation(fixture.incompleteCapture, {
      ...fixture.confirmation,
      acknowledgedImageDigests: sparseAcknowledgedImageDigests,
    })).toBe(false);
  });

  it('rejects sparse draft digests even when the acknowledgment has matching holes', () => {
    const sparseImageDigests = fixture.incompleteCapture.imageDigests.slice();
    delete sparseImageDigests[1];
    const sparseAcknowledgedImageDigests = sparseImageDigests.slice();
    const sparseDraft = {...fixture.incompleteCapture, imageDigests: sparseImageDigests};
    const sparseConfirmation = {
      ...fixture.confirmation,
      acknowledgedImageDigests: sparseAcknowledgedImageDigests,
    };

    expect(matchesCaptureConfirmation(sparseDraft, sparseConfirmation)).toBe(false);
  });

  it('accepts complete coverage without an incomplete-coverage acknowledgment', () => {
    expect(matchesCaptureConfirmation(fixture.completeCapture, fixture.completeConfirmation)).toBe(true);
  });
});
