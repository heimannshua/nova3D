/** The outcome a validator records for one named manufacturing check. */
export type ManufacturingCheckStatus = 'pass' | 'warning' | 'fail' | 'unknown';

/** A named check and the validator's reason for its outcome. */
export type ManufacturingValidationCheck = {
  readonly id: string;
  readonly status: ManufacturingCheckStatus;
  readonly reasonCode: string;
};

/** Exact inputs that a validation result describes. */
export type ManufacturingValidationIdentity = {
  readonly meshDigest: string;
  readonly modelVersionId: string;
  readonly manifestDigest: string;
  readonly profileRevisionId: string;
  readonly transformId: string;
  readonly tessellationId: string;
  readonly validatorVersion: string;
};

/** Versioned, immutable evidence for named checks over one exact manufacturing input. */
export type ManufacturingValidationResult = {
  readonly schemaVersion: 1;
  readonly identity: ManufacturingValidationIdentity;
  readonly checks: readonly ManufacturingValidationCheck[];
};

export type ManufacturingValidationResultValidation =
  | {readonly ok: true; readonly result: ManufacturingValidationResult}
  | {readonly ok: false; readonly errors: readonly string[]};

export type ManufacturingReadinessProjection = {
  readonly ready: boolean;
  readonly reasons: readonly string[];
};

const digestPattern = /^[a-f0-9]{64}$/;
const checkStatuses = new Set<unknown>(['pass', 'warning', 'fail', 'unknown']);
const identityFields = [
  'meshDigest',
  'modelVersionId',
  'manifestDigest',
  'profileRevisionId',
  'transformId',
  'tessellationId',
  'validatorVersion',
] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function isNonEmptyIdentifier(value: unknown): value is string {
  return typeof value === 'string'
    && value.length > 0
    && value === value.trim()
    && !/[\u0000-\u001f\u007f-\u009f]/.test(value);
}

function freezeResult(
  value: Record<string, unknown>,
  identity: ManufacturingValidationIdentity,
  checks: readonly ManufacturingValidationCheck[],
): ManufacturingValidationResult {
  return Object.freeze({
    schemaVersion: value.schemaVersion as 1,
    identity: Object.freeze({...identity}),
    checks: Object.freeze(checks.map(check => Object.freeze({...check}))),
  });
}

/**
 * Validates untrusted result data against explicit required check IDs and returns a defensive, frozen copy on success.
 * Required IDs come from the caller's check policy; the result itself cannot declare that a check is optional.
 */
export function validateManufacturingValidationResult(
  value: unknown,
  requiredCheckIds: readonly string[],
): ManufacturingValidationResultValidation {
  const errors: string[] = [];
  if (!isRecord(value)) return {ok: false, errors: ['result must be an object']};
  if (value.schemaVersion !== 1) errors.push('schemaVersion must be 1');

  const rawIdentity = value.identity;
  let identity: ManufacturingValidationIdentity | undefined;
  if (!isRecord(rawIdentity)) {
    errors.push('identity must be an object');
  } else {
    for (const field of identityFields) {
      const fieldValue = rawIdentity[field];
      if (!isNonEmptyIdentifier(fieldValue)) errors.push(`identity.${field} must be a non-empty identifier`);
    }
    for (const field of ['meshDigest', 'manifestDigest'] as const) {
      const digest = rawIdentity[field];
      if (typeof digest === 'string' && !digestPattern.test(digest)) {
        errors.push(`identity.${field} must be a lowercase SHA-256 digest`);
      }
    }
    if (identityFields.every(field => isNonEmptyIdentifier(rawIdentity[field]))
      && typeof rawIdentity.meshDigest === 'string'
      && digestPattern.test(rawIdentity.meshDigest)
      && typeof rawIdentity.manifestDigest === 'string'
      && digestPattern.test(rawIdentity.manifestDigest)) {
      identity = rawIdentity as unknown as ManufacturingValidationIdentity;
    }
  }

  if (!Array.isArray(requiredCheckIds) || requiredCheckIds.length === 0) {
    errors.push('requiredCheckIds must contain at least one check ID');
  } else {
    const required = new Set<string>();
    requiredCheckIds.forEach((id, index) => {
      if (!isNonEmptyIdentifier(id)) errors.push(`requiredCheckIds[${index}] must be a non-empty identifier`);
      else if (required.has(id)) errors.push(`requiredCheckIds repeats ${id}`);
      else required.add(id);
    });
  }

  const checks: ManufacturingValidationCheck[] = [];
  const checkIds = new Set<string>();
  if (!Array.isArray(value.checks)) {
    errors.push('checks must be a list');
  } else {
    for (let index = 0; index < value.checks.length; index += 1) {
      const rawCheck: unknown = value.checks[index];
      if (!isRecord(rawCheck)) {
        errors.push(`checks[${index}] must be an object`);
        continue;
      }
      const id = rawCheck.id;
      const status = rawCheck.status;
      const reasonCode = rawCheck.reasonCode;
      if (!isNonEmptyIdentifier(id)) errors.push(`checks[${index}].id must be a non-empty identifier`);
      else if (checkIds.has(id)) errors.push(`checks[${index}].id duplicates ${id}`);
      else checkIds.add(id);
      if (!checkStatuses.has(status)) errors.push(`checks[${index}].status is unsupported`);
      if (!isNonEmptyIdentifier(reasonCode)) errors.push(`checks[${index}].reasonCode must be a non-empty identifier`);
      if (isNonEmptyIdentifier(id) && checkStatuses.has(status) && isNonEmptyIdentifier(reasonCode)) {
        checks.push({id, status: status as ManufacturingCheckStatus, reasonCode});
      }
    }
  }

  if (Array.isArray(requiredCheckIds) && Array.isArray(value.checks)) {
    for (const id of requiredCheckIds) {
      if (isNonEmptyIdentifier(id) && !checkIds.has(id)) errors.push(`required check ${id} is missing`);
    }
  }

  if (errors.length || !identity) return {ok: false, errors: Object.freeze(errors)};
  return {ok: true, result: freezeResult(value, identity, checks)};
}

/** Projects validation evidence to readiness; malformed or incomplete evidence fails closed. */
export function projectManufacturingReadiness(
  value: unknown,
  requiredCheckIds: readonly string[],
): ManufacturingReadinessProjection {
  const validation = validateManufacturingValidationResult(value, requiredCheckIds);
  if (!validation.ok) return Object.freeze({ready: false, reasons: validation.errors});

  const required = new Set(requiredCheckIds);
  const blocked = validation.result.checks
    .filter(check => required.has(check.id) && (check.status === 'fail' || check.status === 'unknown'))
    .map(check => `${check.id}:${check.status}:${check.reasonCode}`);
  return Object.freeze({ready: blocked.length === 0, reasons: Object.freeze(blocked)});
}
