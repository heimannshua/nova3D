import {describe, expect, it} from 'vitest';

import {matchesExportEvidence} from '@/lib/manufacturing/export-evidence-binding';

describe('matchesExportEvidence', () => {
  it('accepts a digest matching both validation and approval evidence', () => {
    expect(
      matchesExportEvidence('digest-a', {
        validationDigest: 'digest-a',
        approvalDigest: 'digest-a',
      }),
    ).toBe(true);
  });

  it('rejects stale validation evidence alone', () => {
    expect(
      matchesExportEvidence('digest-a', {
        validationDigest: 'digest-b',
        approvalDigest: 'digest-a',
      }),
    ).toBe(false);
  });

  it('rejects stale approval evidence alone', () => {
    expect(
      matchesExportEvidence('digest-a', {
        validationDigest: 'digest-a',
        approvalDigest: 'digest-b',
      }),
    ).toBe(false);
  });

  it('rejects a blank digest', () => {
    expect(
      matchesExportEvidence('', {
        validationDigest: '',
        approvalDigest: '',
      }),
    ).toBe(false);
  });

  it('compares digest strings case-sensitively', () => {
    expect(
      matchesExportEvidence('Digest-A', {
        validationDigest: 'digest-a',
        approvalDigest: 'Digest-A',
      }),
    ).toBe(false);
  });
});
