import {describe, expect, it} from 'vitest';
import {validateProvenanceEnvelope} from '../../lib/provenance/validate';

const minimalEnvelope = () => ({
  schemaVersion: '1.0.0',
  header: {
    envelopeId: 'envelope-synthetic-001',
    manifest: {
      manifestId: 'manifest-synthetic-001',
      digest: 'a'.repeat(64),
    },
  },
  evidence: {items: []},
  approvals: {items: []},
  geometry: {items: []},
  manufacturing: {items: []},
});

const completeEnvelope = () => ({
  ...minimalEnvelope(),
  evidence: {
    items: [{
      evidenceId: 'evidence-synthetic-001',
      manifestRef: '#/header/manifest',
      digest: 'b'.repeat(64),
      editionId: 'edition-synthetic-001',
      editionVersion: 'edition-version-synthetic-001',
      licenseId: 'CC0-1.0',
      licenseUrl: 'https://example.test/license',
      attribution: 'Synthetic fixture attribution',
      sourceUrl: 'https://example.test/source',
    }],
  },
  approvals: {
    items: [{
      approvalId: 'approval-synthetic-001',
      approverId: 'account-synthetic-001',
      manifestRef: '#/header/manifest',
      digest: 'c'.repeat(64),
    }],
  },
  geometry: {
    items: [{
      geometryId: 'geometry-synthetic-001',
      manifestRef: '#/header/manifest',
      digest: 'd'.repeat(64),
    }],
  },
  manufacturing: {
    items: [{
      manufacturingId: 'manufacturing-synthetic-001',
      manifestRef: '#/header/manifest',
      digest: 'e'.repeat(64),
    }],
  },
});

describe('provenance envelope structural validator', () => {
  it('accepts a valid minimal envelope without transforming it', () => {
    const input = minimalEnvelope();
    const result = validateProvenanceEnvelope(input);

    expect(result).toEqual({ok: true, envelope: input});
    if (result.ok) expect(result.envelope).toBe(input);
  });

  it('accepts a valid envelope with records in every group', () => {
    expect(validateProvenanceEnvelope(completeEnvelope()).ok).toBe(true);
  });

  it.each([
    ['missing a required group', (() => {
      const value = minimalEnvelope() as Record<string, unknown>;
      delete value.manufacturing;
      return value;
    })()],
    ['containing an extra field', {...minimalEnvelope(), extra: true}],
    ['containing an evidence record with a missing required field', {
      ...completeEnvelope(),
      evidence: {
        items: [{
          ...Object.fromEntries(Object.entries(completeEnvelope().evidence.items[0])
            .filter(([key]) => key !== 'editionId')),
        }],
      },
    }],
    ['containing an evidence record with an extra field', {
      ...completeEnvelope(),
      evidence: {
        items: [{...completeEnvelope().evidence.items[0], unexpected: true}],
      },
    }],
    ['containing a malformed digest', {
      ...minimalEnvelope(),
      header: {
        ...minimalEnvelope().header,
        manifest: {manifestId: 'manifest-synthetic-001', digest: 'A'.repeat(64)},
      },
    }],
    ['containing a non-matching manifest reference', {
      ...completeEnvelope(),
      evidence: {
        items: [{
          ...completeEnvelope().evidence.items[0],
          manifestRef: '#/other',
        }],
      },
    }],
    ['using an unsupported schema version', {...minimalEnvelope(), schemaVersion: '2.0.0'}],
  ])('rejects an envelope %s', (_description, input) => {
    expect(validateProvenanceEnvelope(input).ok).toBe(false);
  });

  it.each([null, [], 'not-an-envelope', 42])('rejects non-envelope input %j', input => {
    expect(validateProvenanceEnvelope(input).ok).toBe(false);
  });

  it('returns a failure instead of throwing when input inspection throws', () => {
    const hostileInput = new Proxy({}, {
      ownKeys() {
        throw new Error('hostile proxy trap');
      },
    });

    expect(() => validateProvenanceEnvelope(hostileInput)).not.toThrow();
    expect(validateProvenanceEnvelope(hostileInput).ok).toBe(false);
  });
});
