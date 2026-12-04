/** Exact, immutable bounds for one model version and its source manifest. */
export type ModelBoundsIdentity = {
  readonly modelVersionId: string;
  readonly manifestId: string;
  readonly manifestDigest: string;
};

export type CanonicalRational = {
  readonly numerator: string;
  readonly denominator: string;
};

export type ModelBoundsAxis = {
  readonly min: CanonicalRational;
  readonly max: CanonicalRational;
};

export type ModelBounds = ModelBoundsIdentity & {
  readonly schemaVersion: 1;
  readonly units: 'mm';
  readonly frame: 'right-handed-z-up-default-print';
  readonly bounds: {
    readonly x: ModelBoundsAxis;
    readonly y: ModelBoundsAxis;
    readonly z: ModelBoundsAxis;
  };
};

export type ModelBoundsValidation =
  | {readonly ok: true; readonly bounds: ModelBounds}
  | {readonly ok: false; readonly problems: readonly string[]};

const zero = BigInt(0);
const one = BigInt(1);
const axes = ['x', 'y', 'z'] as const;
const frame = 'right-handed-z-up-default-print';
const digestPattern = /^[0-9a-f]{64}$/;
const MAX_RATIONAL_TEXT_LENGTH = 128;
const numeratorPattern = /^(?:0|[1-9][0-9]*|-[1-9][0-9]*)$/;
const denominatorPattern = /^[1-9][0-9]*$/;

type UnknownRecord = Record<string, unknown>;

function exactRecord(value: unknown, keys: readonly string[]): value is UnknownRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  const ownKeys = Reflect.ownKeys(value);
  return ownKeys.length === keys.length && ownKeys.every((key) => typeof key === 'string' && keys.includes(key));
}

function validOpaqueId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value === value.trim();
}

function gcd(a: bigint, b: bigint): bigint {
  let left = a < zero ? -a : a;
  let right = b < zero ? -b : b;
  while (right !== zero) {
    const remainder = left % right;
    left = right;
    right = remainder;
  }
  return left;
}

function readRational(value: unknown, path: string, problems: string[]): {numerator: bigint; denominator: bigint} | null {
  if (!exactRecord(value, ['numerator', 'denominator'])) {
    problems.push(`${path} must have exactly numerator and denominator`);
    return null;
  }
  const numerator = value.numerator;
  const denominator = value.denominator;
  if (typeof numerator !== 'string' || numerator.length > MAX_RATIONAL_TEXT_LENGTH || !numeratorPattern.test(numerator)) {
    problems.push(`${path}.numerator must be a canonical integer string`);
    return null;
  }
  if (typeof denominator !== 'string' || denominator.length > MAX_RATIONAL_TEXT_LENGTH || !denominatorPattern.test(denominator)) {
    problems.push(`${path}.denominator must be a canonical positive integer string`);
    return null;
  }
  const n = BigInt(numerator);
  const d = BigInt(denominator);
  if ((n === zero && d !== one) || (n !== zero && gcd(n, d) !== one)) {
    problems.push(`${path} must be reduced with zero represented as 0/1`);
    return null;
  }
  return {numerator: n, denominator: d};
}

function compare(left: {numerator: bigint; denominator: bigint}, right: {numerator: bigint; denominator: bigint}): number {
  const difference = left.numerator * right.denominator - right.numerator * left.denominator;
  return difference < zero ? -1 : difference > zero ? 1 : 0;
}

/**
 * Validates untrusted bounds against the identity the caller already resolved.
 * The contract performs no lookup, measurement, persistence, or authorization.
 */
export function validateModelBounds(value: unknown, expected: ModelBoundsIdentity): ModelBoundsValidation {
  const problems: string[] = [];
  if (!validOpaqueId(expected.modelVersionId) || !validOpaqueId(expected.manifestId) || !digestPattern.test(expected.manifestDigest)) {
    return {ok: false, problems: ['expected model and manifest identity is invalid']};
  }
  if (!exactRecord(value, ['schemaVersion', 'modelVersionId', 'manifestId', 'manifestDigest', 'units', 'frame', 'bounds'])) {
    return {ok: false, problems: ['bounds must be an exact-key record']};
  }
  if (value.schemaVersion !== 1) problems.push('schemaVersion must be 1');
  if (!validOpaqueId(value.modelVersionId)) problems.push('modelVersionId must be a non-empty trimmed opaque ID');
  if (!validOpaqueId(value.manifestId)) problems.push('manifestId must be a non-empty trimmed opaque ID');
  if (typeof value.manifestDigest !== 'string' || !digestPattern.test(value.manifestDigest)) {
    problems.push('manifestDigest must be a lowercase SHA-256 hex digest');
  }
  if (value.modelVersionId !== expected.modelVersionId) problems.push('modelVersionId does not match expected identity');
  if (value.manifestId !== expected.manifestId) problems.push('manifestId does not match expected identity');
  if (value.manifestDigest !== expected.manifestDigest) problems.push('manifestDigest does not match expected identity');
  if (value.units !== 'mm') problems.push('units must be mm');
  if (value.frame !== frame) problems.push(`frame must be ${frame}`);

  if (!exactRecord(value.bounds, axes)) {
    problems.push('bounds must have exactly x, y, and z axes');
    return {ok: false, problems};
  }
  for (const axis of axes) {
    const axisValue = value.bounds[axis];
    const path = `bounds.${axis}`;
    if (!exactRecord(axisValue, ['min', 'max'])) {
      problems.push(`${path} must have exactly min and max`);
      continue;
    }
    const min = readRational(axisValue.min, `${path}.min`, problems);
    const max = readRational(axisValue.max, `${path}.max`, problems);
    if (min && max && compare(min, max) >= 0) problems.push(`${path} must have positive extent`);
  }

  return problems.length ? {ok: false, problems} : {ok: true, bounds: value as unknown as ModelBounds};
}
