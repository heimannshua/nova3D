export type CaptureConfirmationDraft = {
  accountId: string;
  draftId: string;
  imageDigests: readonly string[];
  coverage: {met: boolean};
};

export type CaptureConfirmationSnapshot = {
  accountId: string;
  draftId: string;
  subjectConfirmed: boolean;
  scopeConfirmed: boolean;
  outcomeConfirmed: boolean;
  acknowledgedImageDigests?: readonly string[];
};

export function matchesCaptureConfirmation(
  draft: CaptureConfirmationDraft,
  confirmation: CaptureConfirmationSnapshot,
): boolean {
  if (
    draft.accountId.trim().length === 0 ||
    draft.draftId.trim().length === 0 ||
    confirmation.accountId !== draft.accountId ||
    confirmation.draftId !== draft.draftId ||
    confirmation.subjectConfirmed !== true ||
    confirmation.scopeConfirmed !== true ||
    confirmation.outcomeConfirmed !== true
  ) {
    return false;
  }

  if (draft.coverage.met) return true;

  const acknowledged = confirmation.acknowledgedImageDigests;
  if (!acknowledged || acknowledged.length !== draft.imageDigests.length) return false;

  for (let index = 0; index < draft.imageDigests.length; index += 1) {
    if (
      !Object.prototype.hasOwnProperty.call(acknowledged, index) ||
      !Object.prototype.hasOwnProperty.call(draft.imageDigests, index) ||
      acknowledged[index] !== draft.imageDigests[index]
    ) {
      return false;
    }
  }

  return true;
}
