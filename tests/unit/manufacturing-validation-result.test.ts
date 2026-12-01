import {describe, expect, it} from 'vitest';
import {
  projectManufacturingReadiness,
  validateManufacturingValidationResult,
} from '../../packages/contracts/manufacturing-validation-result';

const requiredCheckIds = [
  'units',
  'closed-volume',
  'manifold-edges',
  'outward-orientation',
  'positive-nondegenerate-geometry',
  'physical-bounds',
] as const;
const completeChecks = (status: 'pass' | 'warning' | 'fail' | 'unknown' = 'pass') =>
  requiredCheckIds.map(id => ({id, status, reasonCode: `reason_${id}`}));
const validResult = {
  schemaVersion: 1,
  identity: {
    meshDigest: 'a'.repeat(64),
    modelVersionId: 'model-v7',
    manifestDigest: 'b'.repeat(64),
    profileId: 'profile-2',
    profileRevisionId: 'profile-r3',
    transformId: 'transform-print-frame-v2',
    tessellationId: 'tessellation-r4',
    validatorVersion: 'mesh-validator/1.2.0',
  },
  checks: completeChecks(),
};

describe('manufacturing validation result contract', () => {
  it('accepts and freezes a complete version-1 result with the exact identity and check fields', () => {
    const validation = validateManufacturingValidationResult(validResult);

    expect(validation).toEqual({ok: true, result: validResult});
    if (!validation.ok) throw new Error('expected a valid result');
    expect(Object.isFrozen(validation.result)).toBe(true);
    expect(Object.isFrozen(validation.result.identity)).toBe(true);
    expect(Object.isFrozen(validation.result.checks)).toBe(true);
    expect(Object.isFrozen(validation.result.checks[0])).toBe(true);
  });

  it('preserves exact identity strings without normalization', () => {
    const input = {
      ...validResult,
      identity: {...validResult.identity, modelVersionId: ' model-v7 '},
    };
    const validation = validateManufacturingValidationResult(input);

    expect(validation.ok).toBe(true);
    if (validation.ok) expect(validation.result.identity.modelVersionId).toBe(' model-v7 ');
  });

  it.each(['pass', 'warning', 'fail', 'unknown'] as const)(
    'accepts an explicit %s status for each named check',
    status => {
      const validation = validateManufacturingValidationResult({
        ...validResult,
        checks: completeChecks(status),
      });

      expect(validation.ok).toBe(true);
      if (validation.ok) expect(validation.result.checks.every(check => check.status === status)).toBe(true);
    },
  );

  it.each(requiredCheckIds)('rejects a missing required check: %s', id => {
    const validation = validateManufacturingValidationResult({
      ...validResult,
      checks: validResult.checks.filter(check => check.id !== id),
    });

    expect(validation.ok).toBe(false);
    expect(projectManufacturingReadiness({...validResult, checks: validResult.checks.filter(check => check.id !== id)})).toBe(false);
  });

  it('rejects duplicate and unsupported check IDs', () => {
    expect(validateManufacturingValidationResult({
      ...validResult,
      checks: [...validResult.checks, {...validResult.checks[0]}],
    }).ok).toBe(false);
    expect(validateManufacturingValidationResult({
      ...validResult,
      checks: [...validResult.checks.slice(1), {id: 'preview-quality', status: 'pass', reasonCode: 'not_required'}],
    }).ok).toBe(false);
  });

  it('rejects missing, malformed, or blank identities', () => {
    const identityCases = [
      {meshDigest: undefined},
      {meshDigest: 'A'.repeat(64)},
      {manifestDigest: 'xyz'},
      {modelVersionId: ' \t '},
      {profileId: ''},
      {profileRevisionId: undefined},
      {transformId: '\n'},
      {tessellationId: ''},
      {validatorVersion: undefined},
    ];
    for (const change of identityCases) {
      expect(validateManufacturingValidationResult({
        ...validResult,
        identity: {...validResult.identity, ...change},
      }).ok).toBe(false);
    }
  });

  it('rejects unsupported schema versions and invalid status or reason codes', () => {
    expect(validateManufacturingValidationResult({...validResult, schemaVersion: 2}).ok).toBe(false);
    expect(validateManufacturingValidationResult({
      ...validResult,
      checks: validResult.checks.map((check, index) => index ? check : {...check, status: 'skipped'}),
    }).ok).toBe(false);
    expect(validateManufacturingValidationResult({
      ...validResult,
      checks: validResult.checks.map((check, index) => index ? check : {...check, reasonCode: ''}),
    }).ok).toBe(false);
  });

  it.each(['   ', '\t', '\n'])(
    'rejects whitespace-only reason codes and blocks readiness: %j',
    reasonCode => {
      const result = {
        ...validResult,
        checks: validResult.checks.map((check, index) => index ? check : {...check, reasonCode}),
      };

      expect(validateManufacturingValidationResult(result).ok).toBe(false);
      expect(projectManufacturingReadiness(result)).toBe(false);
    },
  );

  it('rejects extra and missing fields at the result, identity, and check levels', () => {
    expect(validateManufacturingValidationResult({...validResult, extra: true}).ok).toBe(false);
    expect(validateManufacturingValidationResult({...validResult, schemaVersion: undefined}).ok).toBe(false);
    expect(validateManufacturingValidationResult({
      ...validResult,
      identity: {...validResult.identity, extra: true},
    }).ok).toBe(false);
    expect(validateManufacturingValidationResult({
      ...validResult,
      identity: Object.fromEntries(Object.entries(validResult.identity).filter(([key]) => key !== 'profileId')),
    }).ok).toBe(false);
    expect(validateManufacturingValidationResult({
      ...validResult,
      checks: validResult.checks.map((check, index) => index ? check : {...check, extra: true}),
    }).ok).toBe(false);
    expect(validateManufacturingValidationResult({
      ...validResult,
      checks: validResult.checks.map((check, index) => index ? check : {id: check.id, status: check.status}),
    }).ok).toBe(false);
  });

  it('blocks readiness on any fail or unknown and allows warning-only results', () => {
    for (const status of ['fail', 'unknown'] as const) {
      const result = {
        ...validResult,
        checks: validResult.checks.map((check, index) => index ? check : {...check, status}),
      };
      expect(projectManufacturingReadiness(result)).toBe(false);
    }

    expect(projectManufacturingReadiness({...validResult, checks: completeChecks('warning')})).toBe(true);
  });

  it('returns false readiness for malformed input', () => {
    expect(projectManufacturingReadiness(null)).toBe(false);
  });
});
