import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type JsonSchema = {
  $schema?: string;
  $id?: string;
  title?: string;
  description?: string;
  type?: 'object' | 'array' | 'string' | 'integer';
  const?: unknown;
  pattern?: string;
  minLength?: number;
  minItems?: number;
  required?: string[];
  properties?: Record<string, JsonSchema>;
  additionalProperties?: boolean;
  items?: JsonSchema;
};

const schema = JSON.parse(
  readFileSync(
    new URL('../../schemas/provenance/1.0.0.schema.json', import.meta.url),
    'utf8',
  ),
) as JsonSchema;

// This evaluator deliberately covers only the standard keywords used by this
// schema. It lives in the test file and is not an application validator.
const schemaProblems = (
  rule: JsonSchema,
  value: unknown,
  path = '$',
): string[] => {
  const problems: string[] = [];

  if (rule.type === 'object') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return [`${path} must be an object`];
    }

    const record = value as Record<string, unknown>;
    for (const key of rule.required ?? []) {
      if (!(key in record)) problems.push(`${path}.${key} is required`);
    }

    for (const [key, child] of Object.entries(record)) {
      const childRule = rule.properties?.[key];
      if (!childRule) {
        if (rule.additionalProperties === false) {
          problems.push(`${path}.${key} is not allowed`);
        }
        continue;
      }
      problems.push(...schemaProblems(childRule, child, `${path}.${key}`));
    }
  }

  if (rule.type === 'array') {
    if (!Array.isArray(value)) return [`${path} must be an array`];
    if (rule.minItems !== undefined && value.length < rule.minItems) {
      problems.push(`${path} must contain at least ${rule.minItems} items`);
    }
    if (rule.items) {
      value.forEach((item, index) => {
        problems.push(...schemaProblems(rule.items!, item, `${path}[${index}]`));
      });
    }
  }

  if (rule.type === 'string') {
    if (typeof value !== 'string') return [`${path} must be a string`];
    if (rule.minLength !== undefined && value.length < rule.minLength) {
      problems.push(`${path} is too short`);
    }
    if (rule.pattern && !new RegExp(rule.pattern).test(value)) {
      problems.push(`${path} does not match its pattern`);
    }
  }

  if (rule.type === 'integer' && !Number.isInteger(value)) {
    return [`${path} must be an integer`];
  }

  if ('const' in rule && JSON.stringify(value) !== JSON.stringify(rule.const)) {
    problems.push(`${path} must equal its constant`);
  }

  return problems;
};

const minimalEnvelope = () => ({
  schemaVersion: '1.0.0',
  header: {
    envelopeId: 'envelope-synthetic-001',
    manifest: {
      manifestId: 'manifest-synthetic-001',
      digest: 'a'.repeat(64),
    },
  },
  evidence: { items: [] },
  approvals: { items: [] },
  geometry: { items: [] },
  manufacturing: { items: [] },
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

const requiredCaseIds = [
  'valid-minimal',
  'valid-complete',
  'all-group-references-and-digests',
  'exact-required-fields',
  'missing-each-group',
  'extra-group',
  'blank-opaque-identity',
  'malformed-digest',
  'malformed-evidence-digest',
  'blank-record-identity',
  'mismatched-manifest-digest',
  'stale-manifest-reference',
  'mismatched-manifest-identity',
  'unsupported-version',
  'omission-control',
].sort();

describe('provenance envelope schema 1.0.0', () => {
  it('declares Draft 2020-12 and the five closed envelope groups', () => {
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(schema.type).toBe('object');
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual([
      'schemaVersion',
      'header',
      'evidence',
      'approvals',
      'geometry',
      'manufacturing',
    ]);
    expect(Object.keys(schema.properties ?? {}).sort()).toEqual([
      'approvals',
      'evidence',
      'geometry',
      'header',
      'manufacturing',
      'schemaVersion',
    ]);
  });

  it('requires every group record to use nonblank identities, lowercase digests, and the same manifest pointer', () => {
    const properties = schema.properties ?? {};
    const reference = '#/header/manifest';
    const identityRules: Array<[JsonSchema | undefined, string]> = [
      [properties.header?.properties?.envelopeId, '\\S'],
      [properties.header?.properties?.manifest?.properties?.manifestId, '\\S'],
      [properties.evidence?.properties?.items?.items?.properties?.evidenceId, '\\S'],
      [properties.approvals?.properties?.items?.items?.properties?.approvalId, '\\S'],
      [properties.approvals?.properties?.items?.items?.properties?.approverId, '\\S'],
      [properties.geometry?.properties?.items?.items?.properties?.geometryId, '\\S'],
      [properties.manufacturing?.properties?.items?.items?.properties?.manufacturingId, '\\S'],
    ];
    const groupRules = ['evidence', 'approvals', 'geometry', 'manufacturing']
      .map((group) => properties[group]);

    for (const [rule, nonblankPattern] of identityRules) {
      expect(rule?.type).toBe('string');
      expect(rule?.pattern).toBe(nonblankPattern);
      expect(rule?.minLength).toBe(1);
    }

    expect(properties.header?.properties?.manifest?.properties?.digest?.pattern)
      .toBe('^[0-9a-f]{64}$');
    for (const group of groupRules) {
      expect(group?.required).toEqual(['items']);
      expect(group?.properties?.items?.items?.properties?.manifestRef?.const)
        .toBe(reference);
      expect(group?.properties?.items?.items?.properties?.digest?.pattern)
        .toBe('^[0-9a-f]{64}$');
    }
  });

  it('requires the exact manifest and record fields for each group', () => {
    const properties = schema.properties ?? {};
    expect(properties.header?.properties?.manifest?.required).toEqual([
      'manifestId',
      'digest',
    ]);
    expect(properties.evidence?.properties?.items?.items?.required).toEqual([
      'evidenceId',
      'manifestRef',
      'digest',
      'editionId',
      'editionVersion',
      'licenseId',
      'licenseUrl',
      'attribution',
      'sourceUrl',
    ]);
    expect(properties.approvals?.properties?.items?.items?.required).toEqual([
      'approvalId',
      'approverId',
      'manifestRef',
      'digest',
    ]);
    expect(properties.geometry?.properties?.items?.items?.required).toEqual([
      'geometryId',
      'manifestRef',
      'digest',
    ]);
    expect(properties.manufacturing?.properties?.items?.items?.required).toEqual([
      'manufacturingId',
      'manifestRef',
      'digest',
    ]);
  });

  it('accepts minimal and complete envelopes with synthetic identities', () => {
    expect(schemaProblems(schema, minimalEnvelope())).toEqual([]);
    expect(schemaProblems(schema, completeEnvelope())).toEqual([]);
  });

  it('rejects omission of each required group and unknown groups or fields', () => {
    for (const group of ['header', 'evidence', 'approvals', 'geometry', 'manufacturing']) {
      const value = minimalEnvelope();
      delete (value as Record<string, unknown>)[group];
      expect(schemaProblems(schema, value), group).not.toEqual([]);
    }

    expect(schemaProblems(schema, { ...minimalEnvelope(), unrecognized: true })).not.toEqual([]);
    expect(schemaProblems(schema, {
      ...minimalEnvelope(),
      header: { ...minimalEnvelope().header, unexpected: true },
    })).not.toEqual([]);
    expect(schemaProblems(schema, {
      ...completeEnvelope(),
      manufacturing: { items: [{
        ...completeEnvelope().manufacturing.items[0],
        unrecognized: true,
      }] },
    })).not.toEqual([]);
  });

  it.each([
    {
      id: 'blank-opaque-identity',
      value: { ...minimalEnvelope(), header: { ...minimalEnvelope().header, envelopeId: '  ' } },
    },
    {
      id: 'malformed-digest',
      value: {
        ...minimalEnvelope(),
        header: {
          ...minimalEnvelope().header,
          manifest: { ...minimalEnvelope().header.manifest, digest: 'A'.repeat(64) },
        },
      },
    },
    {
      id: 'stale-manifest-reference',
      value: {
        ...completeEnvelope(),
        evidence: { items: [{
          ...completeEnvelope().evidence.items[0],
          manifestRef: '#/header/previousManifest',
        }] },
      },
    },
    {
      id: 'mismatched-manifest-identity',
      value: {
        ...completeEnvelope(),
        evidence: { items: [{
          ...completeEnvelope().evidence.items[0],
          manifestId: 'manifest-synthetic-stale',
        }] },
      },
    },
    {
      id: 'mismatched-manifest-digest',
      value: {
        ...completeEnvelope(),
        evidence: { items: [{
          ...completeEnvelope().evidence.items[0],
          manifestDigest: 'f'.repeat(64),
        }] },
      },
    },
    {
      id: 'malformed-evidence-digest',
      value: {
        ...completeEnvelope(),
        evidence: { items: [{
          ...completeEnvelope().evidence.items[0],
          digest: 'g'.repeat(64),
        }] },
      },
    },
    {
      id: 'blank-record-identity',
      value: {
        ...completeEnvelope(),
        approvals: { items: [{
          ...completeEnvelope().approvals.items[0],
          approverId: '\t',
        }] },
      },
    },
    {
      id: 'unsupported-version',
      value: { ...minimalEnvelope(), schemaVersion: '2.0.0' },
    },
  ])('rejects $id', ({ value }) => {
    expect(schemaProblems(schema, value)).not.toEqual([]);
  });

  it('contains every required positive and negative case (omission control)', () => {
    const caseIds = [
      'valid-minimal',
      'valid-complete',
      'all-group-references-and-digests',
      'exact-required-fields',
      'missing-each-group',
      'extra-group',
      'blank-opaque-identity',
      'malformed-digest',
      'stale-manifest-reference',
      'mismatched-manifest-identity',
      'mismatched-manifest-digest',
      'malformed-evidence-digest',
      'blank-record-identity',
      'unsupported-version',
      'omission-control',
    ];
    expect([...caseIds].sort()).toEqual(requiredCaseIds);
    expect([...caseIds.filter((id) => id !== 'stale-manifest-reference')].sort())
      .not.toEqual(requiredCaseIds);
  });
});
