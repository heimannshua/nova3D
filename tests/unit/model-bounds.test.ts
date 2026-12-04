import {describe, expect, it, vi} from 'vitest';
import {validateModelBounds, type ModelBounds} from '../../packages/contracts/model-bounds';

const identity = {
  modelVersionId: 'mv_opaque_01',
  manifestId: 'manifest_opaque_01',
  manifestDigest: 'a'.repeat(64),
} as const;

const rational = (numerator: string, denominator = '1') => ({numerator, denominator});
const good = (): ModelBounds => ({
  schemaVersion: 1,
  ...identity,
  units: 'mm',
  frame: 'right-handed-z-up-default-print',
  bounds: {
    x: {min: rational('-3', '2'), max: rational('5', '2')},
    y: {min: rational('0'), max: rational('4')},
    z: {min: rational('-1'), max: rational('1')},
  },
});

describe('validateModelBounds', () => {
  it('accepts exact schema-1 millimeter bounds tied to the expected model and manifest', () => {
    expect(validateModelBounds(good(), identity)).toEqual({ok: true, bounds: good()});
  });

  it('fails closed without throwing on non-record inputs', () => {
    for (const value of [undefined, null, 0, 'bounds', [], true]) {
      expect(() => validateModelBounds(value, identity)).not.toThrow();
      expect(validateModelBounds(value, identity).ok).toBe(false);
    }
  });

  it('requires the schema, units, frame, and all three axes', () => {
    const value = good() as unknown as Record<string, any>;
    value.schemaVersion = 2;
    value.units = 'cm';
    value.frame = 'left-handed-y-up';
    delete value.bounds.y;
    const result = validateModelBounds(value, identity);
    expect(result.ok).toBe(false);
  });

  it.each([
    ['leading zero', '01', '2'],
    ['negative zero', '-0', '1'],
    ['plus sign', '+1', '2'],
    ['decimal', '1.0', '2'],
    ['non-reduced fraction', '2', '4'],
    ['zero not represented canonically', '0', '2'],
    ['zero denominator', '1', '0'],
    ['leading-zero denominator', '1', '02'],
    ['negative denominator', '1', '-2'],
    ['missing numerator', undefined, '1'],
  ])('rejects a malformed or noncanonical rational (%s)', (_name, numerator, denominator) => {
    const value = good() as unknown as Record<string, any>;
    value.bounds.x.min = {numerator, denominator};
    expect(validateModelBounds(value, identity).ok).toBe(false);
  });

  it('rejects zero or negative extent on every axis', () => {
    for (const axis of ['x', 'y', 'z'] as const) {
      const zero = good() as unknown as Record<string, any>;
      zero.bounds[axis].max = zero.bounds[axis].min;
      expect(validateModelBounds(zero, identity).ok, axis).toBe(false);
      const negative = good() as unknown as Record<string, any>;
      negative.bounds[axis].min = rational('2');
      negative.bounds[axis].max = rational('1');
      expect(validateModelBounds(negative, identity).ok, axis).toBe(false);
    }
  });

  it('compares large rational coordinates exactly without floating-point rounding', () => {
    const value = good() as unknown as Record<string, any>;
    value.bounds.x.min = rational('900719925474099300000');
    value.bounds.x.max = rational('900719925474099300001');
    expect(validateModelBounds(value, identity).ok).toBe(true);
    value.bounds.x.max = rational('900719925474099300000');
    expect(validateModelBounds(value, identity).ok).toBe(false);
  });

  it.each([
    ['numerator', '1'.repeat(128), '2'.repeat(128), '1'],
    ['denominator', '1', '2', '9'.repeat(128)],
  ])('accepts a 128-character %s through normal rational validation', (_field, minNumerator, maxNumerator, denominator) => {
    const value = good() as unknown as Record<string, any>;
    value.bounds.x.min = rational(minNumerator, denominator);
    value.bounds.x.max = rational(maxNumerator, denominator);
    expect(validateModelBounds(value, identity).ok).toBe(true);
  });

  it.each([
    ['numerator', '7'.repeat(129)],
    ['denominator', '9'.repeat(129)],
  ])('rejects a 129-character %s before BigInt parsing', (field, oversized) => {
    const value = good() as unknown as Record<string, any>;
    value.bounds.x.min = field === 'numerator' ? rational(oversized) : rational('1', oversized);
    const bigintSpy = vi.spyOn(globalThis, 'BigInt');
    try {
      expect(validateModelBounds(value, identity).ok).toBe(false);
      expect(bigintSpy).not.toHaveBeenCalledWith(oversized);
    } finally {
      bigintSpy.mockRestore();
    }
  });

  it.each(['numerator', 'denominator'] as const)('rejects much longer canonical %s text without BigInt parsing', (field) => {
    const oversized = '8'.repeat(10_000);
    const value = good() as unknown as Record<string, any>;
    value.bounds.x.min = field === 'numerator' ? rational(oversized) : rational('1', oversized);
    const bigintSpy = vi.spyOn(globalThis, 'BigInt');
    try {
      expect(() => validateModelBounds(value, identity)).not.toThrow();
      expect(validateModelBounds(value, identity).ok).toBe(false);
      expect(bigintSpy).not.toHaveBeenCalledWith(oversized);
    } finally {
      bigintSpy.mockRestore();
    }
  });

  it.each([
    ['model version', {modelVersionId: 'mv_other_02'}],
    ['manifest ID', {manifestId: 'manifest_other_02'}],
    ['manifest digest', {manifestDigest: 'b'.repeat(64)}],
  ])('rejects a mismatched expected %s', (_name, patch) => {
    expect(validateModelBounds(good(), {...identity, ...patch}).ok).toBe(false);
  });

  it('rejects invalid opaque identities and malformed manifest digests', () => {
    const value = good() as unknown as Record<string, any>;
    value.modelVersionId = ' ';
    expect(validateModelBounds(value, identity).ok).toBe(false);
    const valid = good() as unknown as Record<string, any>;
    valid.manifestDigest = 'g'.repeat(64);
    expect(validateModelBounds(valid, {...identity, manifestDigest: 'g'.repeat(64)}).ok).toBe(false);
  });

  it('rejects missing and unknown keys at every record level', () => {
    const top = good() as unknown as Record<string, any>;
    top.extra = true;
    expect(validateModelBounds(top, identity).ok).toBe(false);
    const bounds = good() as unknown as Record<string, any>;
    bounds.bounds.extra = bounds.bounds.x;
    expect(validateModelBounds(bounds, identity).ok).toBe(false);
    const axis = good() as unknown as Record<string, any>;
    axis.bounds.x.extra = rational('9');
    expect(validateModelBounds(axis, identity).ok).toBe(false);
    const fraction = good() as unknown as Record<string, any>;
    fraction.bounds.x.min.extra = 'ignored';
    expect(validateModelBounds(fraction, identity).ok).toBe(false);
    const missing = good() as unknown as Record<string, any>;
    delete missing.manifestId;
    expect(validateModelBounds(missing, identity).ok).toBe(false);
  });

  it('exposes readonly record fields at compile time', () => {
    const value = good();
    const invalidMutation = () => {
      // @ts-expect-error immutable contract fields cannot be reassigned
      value.bounds.x.min = rational('0');
    };
    expect(invalidMutation).toBeTypeOf('function');
  });
});
