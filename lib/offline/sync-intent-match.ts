export interface SyncIntentEvidence {
  originalAccountId: string;
  draftId: string;
  commandId: string;
  expectedParentRevisionId: string | null;
  meshSha256: string;
  confirmedPictureSha256s: readonly string[];
}

export interface SyncIntentReceipt extends SyncIntentEvidence {
  receiptId: string;
}

export interface SyncIntentSnapshot {
  currentAccountId: string;
  currentParentRevisionId: string | null;
  intent: SyncIntentEvidence;
  committedReceipt: SyncIntentReceipt | null;
  evidenceAvailable: boolean;
}

export type SyncIntentMatchResult =
  | {kind: 'eligible'}
  | {kind: 'replay'; receiptId: string}
  | {kind: 'conflict'; reason: 'command-reused-with-different-evidence' | 'parent-diverged' | 'invalid-evidence'}
  | {kind: 'pending'; reason: 'evidence-unavailable'}
  | {kind: 'refused'; reason: 'foreign-account'};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SHA256 = /^[0-9a-f]{64}$/;

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 && UUID.test(value);
}

function isNullableUuid(value: unknown): value is string | null {
  return value === null || isUuid(value);
}

function isDigestList(value: unknown): value is readonly string[] {
  if (!Array.isArray(value)) return false;

  for (let index = 0; index < value.length; index += 1) {
    if (!Object.prototype.hasOwnProperty.call(value, index)) return false;
    const digest: unknown = value[index];
    if (typeof digest !== 'string' || digest.length !== 64 || !SHA256.test(digest)) return false;
  }

  return true;
}

function isEvidence(value: unknown): value is SyncIntentEvidence {
  if (typeof value !== 'object' || value === null) return false;
  const evidence = value as Partial<SyncIntentEvidence>;
  return (
    isUuid(evidence.originalAccountId) &&
    isUuid(evidence.draftId) &&
    isUuid(evidence.commandId) &&
    isNullableUuid(evidence.expectedParentRevisionId) &&
    typeof evidence.meshSha256 === 'string' &&
    evidence.meshSha256.length === 64 &&
    SHA256.test(evidence.meshSha256) &&
    isDigestList(evidence.confirmedPictureSha256s)
  );
}

function arePictureDigestsEqual(left: readonly string[], right: readonly string[]): boolean {
  for (let index = 0; index < left.length; index += 1) {
    if (
      !Object.prototype.hasOwnProperty.call(left, index) ||
      !Object.prototype.hasOwnProperty.call(right, index) ||
      left[index] !== right[index]
    ) {
      return false;
    }
  }
  return true;
}

function hasSameEvidence(intent: SyncIntentEvidence, receipt: SyncIntentReceipt): boolean {
  return (
    intent.originalAccountId === receipt.originalAccountId &&
    intent.draftId === receipt.draftId &&
    intent.commandId === receipt.commandId &&
    intent.expectedParentRevisionId === receipt.expectedParentRevisionId &&
    intent.meshSha256 === receipt.meshSha256 &&
    intent.confirmedPictureSha256s.length === receipt.confirmedPictureSha256s.length &&
    arePictureDigestsEqual(intent.confirmedPictureSha256s, receipt.confirmedPictureSha256s)
  );
}

export function matchSyncIntent(snapshot: SyncIntentSnapshot): SyncIntentMatchResult {
  // Account ownership is checked before inspecting or returning any receipt data.
  if (snapshot.currentAccountId !== snapshot.intent.originalAccountId) {
    return {kind: 'refused', reason: 'foreign-account'};
  }

  if (
    !isUuid(snapshot.currentAccountId) ||
    !isNullableUuid(snapshot.currentParentRevisionId) ||
    !isEvidence(snapshot.intent) ||
    typeof snapshot.evidenceAvailable !== 'boolean'
  ) {
    return {kind: 'conflict', reason: 'invalid-evidence'};
  }

  const receipt = snapshot.committedReceipt;
  if (receipt !== null && receipt.commandId === snapshot.intent.commandId) {
    if (!isUuid(receipt.receiptId) || !isEvidence(receipt)) {
      return {kind: 'conflict', reason: 'invalid-evidence'};
    }
    if (!hasSameEvidence(snapshot.intent, receipt)) {
      return {kind: 'conflict', reason: 'command-reused-with-different-evidence'};
    }
    return {kind: 'replay', receiptId: receipt.receiptId};
  }

  if (!snapshot.evidenceAvailable) {
    return {kind: 'pending', reason: 'evidence-unavailable'};
  }

  if (snapshot.currentParentRevisionId !== snapshot.intent.expectedParentRevisionId) {
    return {kind: 'conflict', reason: 'parent-diverged'};
  }

  return {kind: 'eligible'};
}
