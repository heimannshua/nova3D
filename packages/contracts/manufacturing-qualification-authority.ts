import {
  validateManufacturingLineageRecord,
  type ManufacturingLineageRecord,
} from './manufacturing-lineage-record';
import {
  validateManufacturingValidationResult,
  type ManufacturingValidationResult,
} from './manufacturing-validation-result';
import {
  validateModelBounds,
  type ModelBounds,
  type ModelBoundsIdentity,
} from './model-bounds';

/** The already-resolved immutable identity of the source artifact manifest. */
export type ManufacturingQualificationManifestIdentity = {
  readonly manifestId: string;
  readonly manifestDigest: string;
};

/** A 4.3 scale result bound to the exact model and manifest used for the fit. */
export type ManufacturingQualificationFitResult = {
  readonly modelVersionId: string;
  readonly manifestId: string;
  readonly manifestDigest: string;
  readonly kind: 'scale';
  readonly numerator: string;
  readonly denominator: string;
};

/** Approval identity and the exact profile/model inputs it approves. */
export type ManufacturingQualificationApprovalIdentity = {
  readonly approvalId: string;
  readonly digest: string;
  readonly modelVersionId: string;
  readonly manifestId: string;
  readonly manifestDigest: string;
  readonly profileId: string;
  readonly profileRevisionId: string;
};

/** The pre-resolved one-use regeneration slot bound to a project and lineage. */
export type ManufacturingQualificationSlotIdentity = {
  readonly slotId: string;
  readonly projectId: string;
  readonly lineageId: string;
};

/**
 * Strict, versioned evidence supplied to a qualification attempt.
 * This shape validator checks consistency only; it performs no lookup, authorization,
 * qualification, slot consumption, persistence, or manufacturing operation.
 */
export type ManufacturingQualificationAuthorityContext = {
  readonly schemaVersion: 1;
  readonly projectId: string;
  readonly lineage: ManufacturingLineageRecord;
  readonly manifest: ManufacturingQualificationManifestIdentity;
  readonly fitResult: ManufacturingQualificationFitResult;
  readonly bounds: ModelBounds;
  readonly approval: ManufacturingQualificationApprovalIdentity;
  readonly validation: ManufacturingValidationResult;
  readonly slot: ManufacturingQualificationSlotIdentity;
};

export type ManufacturingQualificationAuthorityContextValidation =
  | {readonly ok: true; readonly context: ManufacturingQualificationAuthorityContext}
  | {readonly ok: false; readonly problems: readonly string[]};

const contextFields = [
  'schemaVersion',
  'projectId',
  'lineage',
  'manifest',
  'fitResult',
  'bounds',
  'approval',
  'validation',
  'slot',
] as const;
const manifestFields = ['manifestId', 'manifestDigest'] as const;
const fitResultFields = [
  'modelVersionId',
  'manifestId',
  'manifestDigest',
  'kind',
  'numerator',
  'denominator',
] as const;
const approvalFields = [
  'approvalId',
  'digest',
  'modelVersionId',
  'manifestId',
  'manifestDigest',
  'profileId',
  'profileRevisionId',
] as const;
const slotFields = ['slotId', 'projectId', 'lineageId'] as const;
const boundsFields = [
  'schemaVersion',
  'modelVersionId',
  'manifestId',
  'manifestDigest',
  'units',
  'frame',
  'bounds',
] as const;
const axisNames = ['x', 'y', 'z'] as const;
const axisFields = ['min', 'max'] as const;
const rationalFields = ['numerator', 'denominator'] as const;
const lineageFields = [
  'schemaVersion',
  'projectId',
  'lineageId',
  'rootModelVersionId',
  'profileSnapshot',
  'fitResult',
  'fullRegenerationSlotId',
] as const;
const fitFields = ['kind', 'numerator', 'denominator'] as const;
const validationFields = ['schemaVersion', 'identity', 'checks'] as const;
const validationIdentityFields = [
  'meshDigest',
  'modelVersionId',
  'manifestDigest',
  'profileId',
  'profileRevisionId',
  'transformId',
  'tessellationId',
  'validatorVersion',
] as const;
const validationCheckFields = ['id', 'status', 'reasonCode'] as const;
const maximumRationalTextLength = 128;
const digestPattern = /^[0-9a-f]{64}$/;

type DataRecord = Record<string, unknown>;

/** Copy exact plain own-data fields without invoking accessors. */
function exactDataFields(value: unknown, fields: readonly string[]): DataRecord | null {
  try {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;
    const keys = Reflect.ownKeys(value);
    if (keys.length !== fields.length || keys.some(key => typeof key !== 'string' || !fields.includes(key))) return null;

    const result: DataRecord = Object.create(null) as DataRecord;
    for (const field of fields) {
      const descriptor = Object.getOwnPropertyDescriptor(value, field);
      if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) return null;
      result[field] = descriptor.value;
    }
    return result;
  } catch {
    return null;
  }
}

function nonblankExactString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim() === value;
}

function boundedAsciiRational(value: unknown): boolean {
  const rational = exactDataFields(value, rationalFields);
  return rational !== null && rationalFields.every(field => {
    const text = rational[field];
    return typeof text === 'string'
      && text.length <= maximumRationalTextLength
      && /^[\x00-\x7f]*$/.test(text);
  });
}

/** Create a data-only bounds copy before delegating to the existing bounds contract. */
function snapshotBounds(value: unknown): ModelBounds | null {
  const bounds = exactDataFields(value, boundsFields);
  if (!bounds) return null;
  const rawAxes = exactDataFields(bounds.bounds, axisNames);
  if (!rawAxes) return null;
  const axes: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const axisName of axisNames) {
    const axis = exactDataFields(rawAxes[axisName], axisFields);
    if (!axis) return null;
    const axisCopy: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const part of axisFields) {
      const rational = exactDataFields(axis[part], rationalFields);
      if (!rational || !boundedAsciiRational(rational)) return null;
      axisCopy[part] = rational;
    }
    axes[axisName] = axisCopy;
  }
  bounds.bounds = axes;
  return bounds as unknown as ModelBounds;
}

function lineageRationalsAreBounded(value: unknown): boolean {
  const lineage = exactDataFields(value, lineageFields);
  if (!lineage) return false;
  const fit = exactDataFields(lineage.fitResult, fitFields);
  return fit !== null && fit.kind === 'scale' && boundedAsciiRational({
    numerator: fit.numerator,
    denominator: fit.denominator,
  });
}

/** Copy the validation envelope, its identity, and each required-check-shaped entry as data. */
function snapshotValidation(value: unknown): DataRecord | null {
  const validation = exactDataFields(value, validationFields);
  if (!validation) return null;
  const identity = exactDataFields(validation.identity, validationIdentityFields);
  if (!identity || !Array.isArray(validation.checks)) return null;

  const checks = validation.checks;
  if (Object.getPrototypeOf(checks) !== Array.prototype) return null;
  const lengthDescriptor = Object.getOwnPropertyDescriptor(checks, 'length');
  if (!lengthDescriptor || !Object.hasOwn(lengthDescriptor, 'value')
    || lengthDescriptor.value !== 6) return null;
  const keys = Reflect.ownKeys(checks);
  if (keys.length !== 7 || keys.some(key => typeof key !== 'string'
    || (key !== 'length' && !/^(0|[1-5])$/.test(key)))) return null;

  const copiedChecks: DataRecord[] = [];
  for (let index = 0; index < 6; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(checks, String(index));
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) return null;
    const check = exactDataFields(descriptor.value, validationCheckFields);
    if (!check) return null;
    copiedChecks.push(check);
  }
  return {schemaVersion: validation.schemaVersion, identity, checks: copiedChecks};
}

function frozenBounds(value: ModelBounds): ModelBounds {
  const freezeRational = (rational: {readonly numerator: string; readonly denominator: string}) =>
    Object.freeze({...rational});
  const freezeAxis = (axis: {readonly min: {readonly numerator: string; readonly denominator: string}; readonly max: {readonly numerator: string; readonly denominator: string}}) =>
    Object.freeze({min: freezeRational(axis.min), max: freezeRational(axis.max)});
  return Object.freeze({
    ...value,
    bounds: Object.freeze({
      x: freezeAxis(value.bounds.x),
      y: freezeAxis(value.bounds.y),
      z: freezeAxis(value.bounds.z),
    }),
  });
}

/** Validate exact schema-1 evidence identities without resolving or conferring authority. */
export function validateManufacturingQualificationAuthorityContext(
  value: unknown,
): ManufacturingQualificationAuthorityContextValidation {
  try {
    const input = exactDataFields(value, contextFields);
    if (!input) return {ok: false, problems: ['context must be a plain object with exactly the schemaVersion 1 fields']};

    const problems: string[] = [];
    if (input.schemaVersion !== 1) problems.push('schemaVersion must be 1');
    if (!nonblankExactString(input.projectId)) problems.push('projectId must be a nonblank exact string');

    if (!lineageRationalsAreBounded(input.lineage)) {
      problems.push('lineage must contain bounded ASCII scale values');
    }
    const lineageValidation = validateManufacturingLineageRecord(input.lineage);
    if (!lineageValidation.ok) problems.push('lineage must be a valid immutable schema-1 root record');

    const manifest = exactDataFields(input.manifest, manifestFields);
    if (!manifest) problems.push('manifest must contain exactly manifestId and manifestDigest');
    else {
      if (!nonblankExactString(manifest.manifestId)) problems.push('manifest.manifestId must be a nonblank exact string');
      if (typeof manifest.manifestDigest !== 'string' || !digestPattern.test(manifest.manifestDigest)) {
        problems.push('manifest.manifestDigest must be a lowercase SHA-256 digest');
      }
    }

    const fitResult = exactDataFields(input.fitResult, fitResultFields);
    if (!fitResult) problems.push('fitResult must contain exactly the model, manifest, and scale result fields');
    else {
      for (const field of ['modelVersionId', 'manifestId'] as const) {
        if (!nonblankExactString(fitResult[field])) problems.push(`fitResult.${field} must be a nonblank exact string`);
      }
      if (typeof fitResult.manifestDigest !== 'string' || !digestPattern.test(fitResult.manifestDigest)) {
        problems.push('fitResult.manifestDigest must be a lowercase SHA-256 digest');
      }
      if (fitResult.kind !== 'scale' || !boundedAsciiRational({
        numerator: fitResult.numerator,
        denominator: fitResult.denominator,
      })) problems.push('fitResult must contain a bounded ASCII scale ratio');
    }

    const rawBounds = snapshotBounds(input.bounds);
    if (!rawBounds) problems.push('bounds must be an exact data-only record with bounded rational values');
    const expected: ModelBoundsIdentity = {
      modelVersionId: lineageValidation.ok ? lineageValidation.record.rootModelVersionId : '',
      manifestId: manifest && nonblankExactString(manifest.manifestId) ? manifest.manifestId : '',
      manifestDigest: manifest && typeof manifest.manifestDigest === 'string' ? manifest.manifestDigest : '',
    };
    const boundsValidation = rawBounds ? validateModelBounds(rawBounds, expected) : null;
    if (!boundsValidation?.ok) problems.push('bounds must match the root model and exact manifest identity');

    const approval = exactDataFields(input.approval, approvalFields);
    if (!approval) problems.push('approval must contain exactly the required approval identity fields');
    else {
      for (const field of approvalFields) {
        if (!nonblankExactString(approval[field])) problems.push(`approval.${field} must be a nonblank exact string`);
      }
      if (typeof approval.manifestDigest !== 'string' || !digestPattern.test(approval.manifestDigest)) {
        problems.push('approval.manifestDigest must be a lowercase SHA-256 digest');
      }
    }

    const rawValidation = snapshotValidation(input.validation);
    const validationResult = rawValidation
      ? validateManufacturingValidationResult(rawValidation)
      : {ok: false as const, errors: ['validation must contain only exact own data fields']};
    if (!validationResult.ok) problems.push('validation must be a valid schema-1 result');
    else if (!validationResult.result.checks.every(check => check.status === 'pass')) {
      problems.push('validation must have current passing status for every required check');
    }

    const slot = exactDataFields(input.slot, slotFields);
    if (!slot) problems.push('slot must contain exactly slotId, projectId, and lineageId');
    else {
      for (const field of slotFields) {
        if (!nonblankExactString(slot[field])) problems.push(`slot.${field} must be a nonblank exact string`);
      }
    }

    if (lineageValidation.ok) {
      const lineage = lineageValidation.record;
      const profile = lineage.profileSnapshot;
      if (input.projectId !== lineage.projectId) problems.push('projectId must equal lineage.projectId');
      if (manifest && profile.manifestDigest !== manifest.manifestDigest) {
        problems.push('manifest digest must equal the pinned profile snapshot digest');
      }
      if (fitResult && (
        fitResult.modelVersionId !== lineage.rootModelVersionId
        || fitResult.manifestId !== manifest?.manifestId
        || fitResult.manifestDigest !== profile.manifestDigest
        || fitResult.kind !== lineage.fitResult.kind
        || fitResult.numerator !== lineage.fitResult.numerator
        || fitResult.denominator !== lineage.fitResult.denominator
      )) problems.push('fitResult must match the pinned root model, manifest, and lineage fit');
      if (rawBounds && (rawBounds.modelVersionId !== lineage.rootModelVersionId
        || rawBounds.manifestDigest !== profile.manifestDigest)) {
        problems.push('bounds must describe the pinned root model and profile manifest digest');
      }
      if (approval && (
        approval.modelVersionId !== lineage.rootModelVersionId
        || approval.manifestId !== manifest?.manifestId
        || approval.manifestDigest !== profile.manifestDigest
        || approval.profileId !== profile.profileId
        || approval.profileRevisionId !== profile.profileRevisionId
      )) problems.push('approval must reference the exact pinned model, manifest, and profile revision');
      if (validationResult.ok && (
        validationResult.result.identity.modelVersionId !== lineage.rootModelVersionId
        || validationResult.result.identity.manifestDigest !== profile.manifestDigest
        || validationResult.result.identity.profileId !== profile.profileId
        || validationResult.result.identity.profileRevisionId !== profile.profileRevisionId
      )) problems.push('validation must reference the same immutable model, manifest, and profile revision');
      if (slot && (
        slot.slotId !== lineage.fullRegenerationSlotId
        || slot.projectId !== lineage.projectId
        || slot.lineageId !== lineage.lineageId
      )) problems.push('slot must match the one-use slot identity for this project and lineage');
    }

    if (problems.length || !lineageValidation.ok || !boundsValidation?.ok || !validationResult.ok || !manifest || !approval || !slot) {
      return {ok: false, problems: Object.freeze(problems)};
    }

    const context: ManufacturingQualificationAuthorityContext = Object.freeze({
      schemaVersion: 1,
      projectId: input.projectId as string,
      lineage: lineageValidation.record,
      manifest: Object.freeze({
        manifestId: manifest.manifestId as string,
        manifestDigest: manifest.manifestDigest as string,
      }),
      fitResult: Object.freeze({
        modelVersionId: fitResult!.modelVersionId as string,
        manifestId: fitResult!.manifestId as string,
        manifestDigest: fitResult!.manifestDigest as string,
        kind: 'scale',
        numerator: fitResult!.numerator as string,
        denominator: fitResult!.denominator as string,
      }),
      bounds: frozenBounds(boundsValidation.bounds),
      approval: Object.freeze({
        approvalId: approval.approvalId as string,
        digest: approval.digest as string,
        modelVersionId: approval.modelVersionId as string,
        manifestId: approval.manifestId as string,
        manifestDigest: approval.manifestDigest as string,
        profileId: approval.profileId as string,
        profileRevisionId: approval.profileRevisionId as string,
      }),
      validation: validationResult.result,
      slot: Object.freeze({
        slotId: slot.slotId as string,
        projectId: slot.projectId as string,
        lineageId: slot.lineageId as string,
      }),
    });
    return {ok: true, context};
  } catch {
    return {ok: false, problems: Object.freeze(['context could not be safely validated'])};
  }
}
