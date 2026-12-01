import {describe, expect, it} from 'vitest';
import {
  validateManufacturingProfileSnapshot,
  type ManufacturingProfileSnapshot,
} from '../../packages/contracts/manufacturing-profile-snapshot';

const valid = (): ManufacturingProfileSnapshot => ({
  schemaVersion: 1,
  modelVersionId: 'model-version-1',
  manifestDigest: 'a'.repeat(64),
  profileId: 'bambu-a1-mini',
  profileRevisionId: 'bambu-a1-mini-r1',
  manufacturer: 'Bambu Lab',
  printer: 'A1 mini',
  nozzle: '0.4 mm',
  material: 'Bambu PLA Silk+ Gold',
  buildVolumeMicrometers: {x: 90_000, y: 90_000, z: 90_000},
  layerHeightMicrometers: 200,
  perimeterCount: 3,
  orientationPolicy: 'fixed-frame',
});

const problemsOf = (value: unknown) => {
  const result = validateManufacturingProfileSnapshot(value);
  return result.ok ? [] : result.problems;
};

describe('validateManufacturingProfileSnapshot', () => {
  it('accepts and preserves the exact resolved A1 mini snapshot', () => {
    const snapshot = valid();
    expect(validateManufacturingProfileSnapshot(snapshot)).toEqual({ok: true, snapshot});
  });

  it.each([
    ['a missing model version identity', {modelVersionId: undefined}],
    ['a blank profile identity', {profileId: '  '}],
    ['a blank profile revision identity', {profileRevisionId: '\t'}],
    ['a non-string resolved manufacturer', {manufacturer: 7}],
    ['a blank printer label', {printer: ''}],
    ['a non-string nozzle label', {nozzle: null}],
    ['a blank material label', {material: '  '}],
    ['an uppercase manifest digest', {manifestDigest: 'A'.repeat(64)}],
    ['a short manifest digest', {manifestDigest: 'a'.repeat(63)}],
    ['a manifest digest with non-hex characters', {manifestDigest: `${'a'.repeat(63)}g`}],
    ['a zero x dimension', {buildVolumeMicrometers: {x: 0, y: 90_000, z: 90_000}}],
    ['a negative y dimension', {buildVolumeMicrometers: {x: 90_000, y: -1, z: 90_000}}],
    ['an unsafe z dimension', {buildVolumeMicrometers: {x: 90_000, y: 90_000, z: Number.MAX_SAFE_INTEGER + 1}}],
    ['a zero layer height', {layerHeightMicrometers: 0}],
    ['a fractional layer height', {layerHeightMicrometers: 200.5}],
    ['an unsafe layer height', {layerHeightMicrometers: Number.MAX_SAFE_INTEGER + 1}],
    ['a zero perimeter count', {perimeterCount: 0}],
    ['a fractional perimeter count', {perimeterCount: 3.5}],
    ['an unsafe perimeter count', {perimeterCount: Number.MAX_SAFE_INTEGER + 1}],
    ['an unsupported schema version', {schemaVersion: 2}],
    ['an unsupported orientation policy', {orientationPolicy: 'rotatable'}],
  ])('rejects %s', (_description, patch) => {
    expect(problemsOf({...valid(), ...patch})).not.toHaveLength(0);
  });

  it('rejects missing and unknown fields at both object levels', () => {
    const {nozzle: _nozzle, ...missingTopLevel} = valid();
    expect(problemsOf(missingTopLevel)).not.toHaveLength(0);
    expect(problemsOf({...valid(), unrecognized: true})).not.toHaveLength(0);

    const {z: _z, ...missingDimension} = valid().buildVolumeMicrometers;
    expect(problemsOf({...valid(), buildVolumeMicrometers: missingDimension})).not.toHaveLength(0);
    expect(problemsOf({...valid(), buildVolumeMicrometers: {...valid().buildVolumeMicrometers, w: 1}})).not.toHaveLength(0);

    for (const value of [undefined, null, 3, 'text', [], true]) {
      expect(problemsOf(value), String(value)).not.toHaveLength(0);
    }
  });
});
