import {describe, expect, it} from 'vitest';
import fixture from '../fixtures/story-7.4-sync-intent-match.json';
import {matchSyncIntent, type SyncIntentMatchResult, type SyncIntentSnapshot} from '../../lib/offline/sync-intent-match';

type MatchCase = {input: SyncIntentSnapshot; expected: SyncIntentMatchResult};
const cases = fixture as Record<string, MatchCase>;

describe('Story 7.4 offline sync intent matcher', () => {
  it('rejects changed evidence under a reused command UUID', () => {
    expect(matchSyncIntent(cases.changedPictureEvidenceSameCommand.input)).toEqual(
      cases.changedPictureEvidenceSameCommand.expected,
    );
  });

  it('rejects sparse picture evidence without disclosing a receipt', () => {
    const input = {...cases.changedPictureEvidenceSameCommand.input};
    input.intent = {...input.intent, confirmedPictureSha256s: new Array(1)};

    const result = matchSyncIntent(input);
    expect(result).toEqual({kind: 'conflict', reason: 'invalid-evidence'});
    expect(result).not.toHaveProperty('receiptId');
  });

  it('rejects sparse receipt picture evidence without disclosing a receipt', () => {
    const input = JSON.parse(JSON.stringify(cases.exactReplayAfterHeadAdvance.input)) as SyncIntentSnapshot;
    input.committedReceipt!.confirmedPictureSha256s = new Array(2);

    const result = matchSyncIntent(input);
    expect(result).toEqual({kind: 'conflict', reason: 'invalid-evidence'});
    expect(result).not.toHaveProperty('receiptId');
  });

  it('rejects terminal line endings on every bound UUID and digest', () => {
    const base = cases.exactReplayAfterHeadAdvance.input;
    const suffixes = ['\n', '\r', '\r\n'];
    const mutations = [
      (input: SyncIntentSnapshot, suffix: string) => {
        input.currentAccountId += suffix;
        input.intent.originalAccountId += suffix;
      },
      (input: SyncIntentSnapshot, suffix: string) => { input.currentParentRevisionId += suffix; },
      (input: SyncIntentSnapshot, suffix: string) => { input.intent.draftId += suffix; },
      (input: SyncIntentSnapshot, suffix: string) => {
        input.intent.commandId += suffix;
        if (input.committedReceipt) input.committedReceipt.commandId += suffix;
      },
      (input: SyncIntentSnapshot, suffix: string) => { input.intent.expectedParentRevisionId += suffix; },
      (input: SyncIntentSnapshot, suffix: string) => {
        if (input.committedReceipt) input.committedReceipt.receiptId += suffix;
      },
      (input: SyncIntentSnapshot, suffix: string) => {
        if (input.committedReceipt) input.committedReceipt.originalAccountId += suffix;
      },
      (input: SyncIntentSnapshot, suffix: string) => {
        if (input.committedReceipt) input.committedReceipt.draftId += suffix;
      },
      (input: SyncIntentSnapshot, suffix: string) => {
        if (input.committedReceipt) input.committedReceipt.expectedParentRevisionId += suffix;
      },
      (input: SyncIntentSnapshot, suffix: string) => {
        if (input.committedReceipt) input.committedReceipt.meshSha256 += suffix;
      },
      (input: SyncIntentSnapshot, suffix: string) => {
        if (input.committedReceipt) {
          input.committedReceipt.confirmedPictureSha256s = input.committedReceipt.confirmedPictureSha256s.map(
            (digest, index) => index === 0 ? `${digest}${suffix}` : digest,
          );
        }
      },
      (input: SyncIntentSnapshot, suffix: string) => { input.intent.meshSha256 += suffix; },
      (input: SyncIntentSnapshot, suffix: string) => {
        input.intent.confirmedPictureSha256s = input.intent.confirmedPictureSha256s.map(
          (digest, index) => index === 0 ? `${digest}${suffix}` : digest,
        );
      },
    ];

    for (const suffix of suffixes) {
      for (const mutate of mutations) {
        const input = JSON.parse(JSON.stringify(base)) as SyncIntentSnapshot;
        mutate(input, suffix);
        const result = matchSyncIntent(input);
        expect(result).toEqual({kind: 'conflict', reason: 'invalid-evidence'});
        expect(result).not.toHaveProperty('receiptId');
      }
    }
  });

  it.each(Object.entries(cases))('matches the %s decision contract', (_name, testCase) => {
    expect(matchSyncIntent(testCase.input)).toEqual(testCase.expected);
  });

  it('does not disclose a committed receipt when the current Account is foreign', () => {
    const result = matchSyncIntent(cases.foreignAccountDoesNotExposeReceipt.input);
    expect(result).toEqual(cases.foreignAccountDoesNotExposeReceipt.expected);
    expect(result).not.toHaveProperty('receiptId');
  });
});
