/** The six required structural checks for manufacturing validation schema version 1. */
export const manufacturingValidationRequiredCheckIds = Object.freeze([
  'units',
  'closed-volume',
  'manifold-edges',
  'outward-orientation',
  'positive-nondegenerate-geometry',
  'physical-bounds',
] as const);

export type ManufacturingCheckId = typeof manufacturingValidationRequiredCheckIds[number];
export type ManufacturingCheckStatus = 'pass' | 'warning' | 'fail' | 'unknown';

/** A required check and its explicit status and reason. */
export type ManufacturingValidationCheck = {
  readonly id: ManufacturingCheckId;
  readonly status: ManufacturingCheckStatus;
  readonly reasonCode: string;
};

/** Exact inputs that a validation result describes. */
export type ManufacturingValidationIdentity = {
  readonly meshDigest: string;
  readonly modelVersionId: string;
  readonly manifestDigest: string;
  readonly profileId: string;
  readonly profileRevisionId: string;
  readonly transformId: string;
  readonly tessellationId: string;
  readonly validatorVersion: string;
};

/** Strict, immutable evidence for all required checks over one exact manufacturing input. */
export type ManufacturingValidationResult = {
  readonly schemaVersion: 1;
  readonly identity: ManufacturingValidationIdentity;
  readonly checks: readonly ManufacturingValidationCheck[];
};

export type ManufacturingValidationResultValidation =
  | {readonly ok: true; readonly result: ManufacturingValidationResult}
  | {readonly ok: false; readonly errors: readonly string[]};

const identityFields = [
  'meshDigest',
  'modelVersionId',
  'manifestDigest',
  'profileId',
  'profileRevisionId',
  'transformId',
  'tessellationId',
  'validatorVersion',
] as const;
const topLevelFields = ['schemaVersion', 'identity', 'checks'] as const;
const checkFields = ['id', 'status', 'reasonCode'] as const;
const digestPattern = /^[a-f0-9]{64}$/;
const checkStatuses = new Set<unknown>(['pass', 'warning', 'fail', 'unknown']);
const requiredCheckSet = new Set<string>(manufacturingValidationRequiredCheckIds);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function hasExactFields(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Reflect.ownKeys(value);
  return keys.length === expected.length
    && keys.every(key => typeof key === 'string' && expected.includes(key))
    && expected.every(key => Object.prototype.hasOwnProperty.call(value, key));
}

function hasNonWhitespace(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim().length > 0;
}

function copyAndFreezeResult(
  value: Record<string, unknown>,
  identity: ManufacturingValidationIdentity,
  checks: readonly ManufacturingValidationCheck[],
): ManufacturingValidationResult {
  return Object.freeze({
    schemaVersion: 1 as const,
    identity: Object.freeze({...identity}),
    checks: Object.freeze(checks.map(check => Object.freeze({...check}))),
  });
}

/** Validates an untrusted value and returns a defensive, deeply frozen version-1 copy. */
export function validateManufacturingValidationResult(value: unknown): ManufacturingValidationResultValidation {
  const errors: string[] = [];
  if (!isRecord(value)) return {ok: false, errors: Object.freeze(['result must be an object'])};
  if (!hasExactFields(value, topLevelFields)) errors.push('result must contain exactly schemaVersion, identity, and checks');
  if (value.schemaVersion !== 1) errors.push('schemaVersion must be 1');

  const rawIdentity = value.identity;
  let identity: ManufacturingValidationIdentity | undefined;
  if (!isRecord(rawIdentity)) {
    errors.push('identity must be an object');
  } else {
    if (!hasExactFields(rawIdentity, identityFields)) {
      errors.push('identity must contain exactly the eight required identity fields');
    }
    for (const field of identityFields) {
      const fieldValue = rawIdentity[field];
      if (field === 'meshDigest' || field === 'manifestDigest') {
        if (typeof fieldValue !== 'string' || !digestPattern.test(fieldValue)) {
          errors.push(`identity.${field} must be a lowercase 64-hex SHA-256 digest`);
        }
      } else if (!hasNonWhitespace(fieldValue)) {
        errors.push(`identity.${field} must be a non-empty, non-whitespace string`);
      }
    }
    const identityIsValid = hasExactFields(rawIdentity, identityFields)
      && identityFields.every(field => field === 'meshDigest' || field === 'manifestDigest'
        ? typeof rawIdentity[field] === 'string' && digestPattern.test(rawIdentity[field] as string)
        : hasNonWhitespace(rawIdentity[field]));
    if (identityIsValid) identity = rawIdentity as unknown as ManufacturingValidationIdentity;
  }

  const checks: ManufacturingValidationCheck[] = [];
  const seen = new Set<string>();
  const rawChecks = value.checks;
  if (!Array.isArray(rawChecks)) {
    errors.push('checks must be a list');
  } else {
    if (rawChecks.length !== manufacturingValidationRequiredCheckIds.length) {
      errors.push('checks must contain each of the six required IDs exactly once');
    }
    for (let index = 0; index < rawChecks.length; index += 1) {
      const rawCheck: unknown = rawChecks[index];
      if (!isRecord(rawCheck)) {
        errors.push(`checks[${index}] must be an object`);
        continue;
      }
      if (!hasExactFields(rawCheck, checkFields)) {
        errors.push(`checks[${index}] must contain exactly id, status, and reasonCode`);
      }
      const id = rawCheck.id;
      const status = rawCheck.status;
      const reasonCode = rawCheck.reasonCode;
      if (typeof id !== 'string' || !requiredCheckSet.has(id)) {
        errors.push(`checks[${index}].id is not a required check ID`);
      } else if (seen.has(id)) {
        errors.push(`checks[${index}].id duplicates ${id}`);
      } else {
        seen.add(id);
      }
      if (!checkStatuses.has(status)) errors.push(`checks[${index}].status is unsupported`);
      if (typeof reasonCode !== 'string' || reasonCode.trim().length === 0) {
        errors.push(`checks[${index}].reasonCode must be nonblank`);
      }
      if (typeof id === 'string' && requiredCheckSet.has(id)
        && checkStatuses.has(status) && typeof reasonCode === 'string' && reasonCode.trim().length > 0) {
        checks.push({id: id as ManufacturingCheckId, status: status as ManufacturingCheckStatus, reasonCode});
      }
    }
  }

  for (const id of manufacturingValidationRequiredCheckIds) {
    if (!seen.has(id)) errors.push(`required check ${id} is missing`);
  }

  if (errors.length || !identity || checks.length !== manufacturingValidationRequiredCheckIds.length) {
    return {ok: false, errors: Object.freeze(errors)};
  }
  return {ok: true, result: copyAndFreezeResult(value, identity, checks)};
}

/** Returns false for invalid evidence or any required fail/unknown; warnings alone are non-blocking. */
export function projectManufacturingReadiness(value: unknown): boolean {
  const validation = validateManufacturingValidationResult(value);
  return validation.ok && validation.result.checks.every(check => check.status === 'pass' || check.status === 'warning');
}
