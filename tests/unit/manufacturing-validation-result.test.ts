import {describe, expect, it} from 'vitest';
import {
  projectManufacturingReadiness,
  validateManufacturingValidationResult,
} from '../../packages/contracts/manufacturing-validation-result';

const digest = 'a'.repeat(64);
const requiredCheckIds = ['watertight'];
const validResult = {
  schemaVersion: 1,
  identity: {
    meshDigest: digest,
    modelVersionId: 'model-v7',
    manifestDigest: 'b'.repeat(64),
    profileRevisionId: 'profile-r3',
    transformId: 'transform-print-frame-v2',
    tessellationId: 'tessellation-r4',
    validatorVersion: 'mesh-validator/1.2.0',
  },
  checks: [{id: 'watertight', status: 'pass', reasonCode: 'geometry_closed'}],
};

describe('manufacturing validation result contract', () => {
  it('accepts and freezes a complete versioned result with all required identities', () => {
    const validation = validateManufacturingValidationResult(validResult, requiredCheckIds);

    expect(validation).toEqual({ok: true, result: validResult});
    if (!validation.ok) throw new Error('expected a valid result');
    expect(Object.isFrozen(validation.result)).toBe(true);
    expect(Object.isFrozen(validation.result.identity)).toBe(true);
    expect(Object.isFrozen(validation.result.checks)).toBe(true);
    expect(Object.isFrozen(validation.result.checks[0])).toBe(true);
  });

  it.each(['pass', 'warning', 'fail', 'unknown'] as const)(
    'preserves an explicit %s status for each named check',
    status => {
      const validation = validateManufacturingValidationResult({
        ...validResult,
        checks: [{id: 'watertight', status, reasonCode: 'reported_by_validator'}],
      }, requiredCheckIds);

      expect(validation.ok).toBe(true);
      if (validation.ok) expect(validation.result.checks[0].status).toBe(status);
    },
  );

  it.each([
    ['missing mesh digest', {identity: {...validResult.identity, meshDigest: undefined}}],
    ['missing model identity', {identity: {...validResult.identity, modelVersionId: ''}}],
    ['missing manifest digest', {identity: {...validResult.identity, manifestDigest: undefined}}],
    ['missing profile identity', {identity: {...validResult.identity, profileRevisionId: '  '}}],
    ['missing transform identity', {identity: {...validResult.identity, transformId: undefined}}],
    ['missing tessellation identity', {identity: {...validResult.identity, tessellationId: ''}}],
    ['missing validator identity', {identity: {...validResult.identity, validatorVersion: undefined}}],
    ['malformed mesh digest', {identity: {...validResult.identity, meshDigest: 'A'.repeat(64)}}],
    ['malformed manifest digest', {identity: {...validResult.identity, manifestDigest: 'xyz'}}],
  ])('rejects %s', (_description, change) => {
    const validation = validateManufacturingValidationResult({...validResult, ...change}, requiredCheckIds);
    expect(validation.ok).toBe(false);
  });

  it('rejects a missing required check instead of treating absent evidence as success', () => {
    const validation = validateManufacturingValidationResult({...validResult, checks: []}, requiredCheckIds);

    expect(validation).toMatchObject({ok: false});
    expect(projectManufacturingReadiness({...validResult, checks: []}, requiredCheckIds).ready).toBe(false);
  });

  it('rejects duplicate check IDs', () => {
    const validation = validateManufacturingValidationResult({
      ...validResult,
      checks: [
        {id: 'watertight', status: 'pass', reasonCode: 'geometry_closed'},
        {id: 'watertight', status: 'warning', reasonCode: 'near_tolerance'},
      ],
    }, requiredCheckIds);

    expect(validation.ok).toBe(false);
  });

  it('rejects unsupported schema versions, statuses, and empty reason codes', () => {
    expect(validateManufacturingValidationResult({...validResult, schemaVersion: 2}, requiredCheckIds).ok).toBe(false);
    expect(validateManufacturingValidationResult({
      ...validResult,
      checks: [{id: 'watertight', status: 'skipped', reasonCode: 'not_run'}],
    }, requiredCheckIds).ok).toBe(false);
    expect(validateManufacturingValidationResult({
      ...validResult,
      checks: [{id: 'watertight', status: 'pass', reasonCode: ''}],
    }, requiredCheckIds).ok).toBe(false);
  });

  it('blocks readiness for required fail or unknown, while warning alone remains ready', () => {
    for (const status of ['fail', 'unknown'] as const) {
      expect(projectManufacturingReadiness({
        ...validResult,
        checks: [{id: 'watertight', status, reasonCode: 'validator_reported'}],
      }, requiredCheckIds).ready).toBe(false);
    }

    expect(projectManufacturingReadiness({
      ...validResult,
      checks: [{id: 'watertight', status: 'warning', reasonCode: 'within_warning_tolerance'}],
    }, requiredCheckIds).ready).toBe(true);
  });

  it('does not let a failed optional check block readiness', () => {
    const result = {
      ...validResult,
      checks: [
        {id: 'watertight', status: 'pass', reasonCode: 'geometry_closed'},
        {id: 'surface_finish', status: 'fail', reasonCode: 'roughness_high'},
      ],
    };

    expect(projectManufacturingReadiness(result, requiredCheckIds).ready).toBe(true);
  });
});
