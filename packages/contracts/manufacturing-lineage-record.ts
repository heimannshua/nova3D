import {
  validateManufacturingProfileSnapshot,
  type ManufacturingProfileSnapshot,
} from './manufacturing-profile-snapshot';

/** A committed 4.3 fixed-frame scale result; rejected fits cannot pin a lineage root. */
export type ManufacturingLineageFitResult = {
  readonly kind: 'scale';
  readonly numerator: string;
  readonly denominator: string;
};

/** Immutable genesis identities and evidence for one Manufacturing lineage. */
export type ManufacturingLineageRecord = {
  readonly schemaVersion: 1;
  readonly projectId: string;
  readonly lineageId: string;
  readonly rootModelVersionId: string;
  readonly profileSnapshot: ManufacturingProfileSnapshot;
  readonly fitResult: ManufacturingLineageFitResult;
  readonly fullRegenerationSlotId: string;
};

export type ManufacturingLineageRecordValidation =
  | {readonly ok: true; readonly record: ManufacturingLineageRecord}
  | {readonly ok: false; readonly problems: readonly string[]};

const recordFields = [
  'schemaVersion',
  'projectId',
  'lineageId',
  'rootModelVersionId',
  'profileSnapshot',
  'fitResult',
  'fullRegenerationSlotId',
] as const;
const fitResultFields = ['kind', 'numerator', 'denominator'] as const;
const profileSnapshotFields = [
  'schemaVersion',
  'modelVersionId',
  'manifestDigest',
  'profileId',
  'profileRevisionId',
  'manufacturer',
  'printer',
  'nozzle',
  'material',
  'buildVolumeMicrometers',
  'layerHeightMicrometers',
  'perimeterCount',
  'orientationPolicy',
] as const;
const buildVolumeFields = ['x', 'y', 'z'] as const;

type DataRecord = Record<string, unknown>;

/** Copy only exact plain own-data fields, rejecting accessors, symbols and exotic prototypes. */
function snapshotFields(value: unknown, fields: readonly string[]): DataRecord | null {
  try {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;

    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;

    const allowed = new Set(fields);
    const keys = Reflect.ownKeys(value);
    if (keys.length !== fields.length || keys.some((key) => typeof key !== 'string' || !allowed.has(key))) return null;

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

function isNonblankExactString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isCanonicalPositiveDecimal(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]*$/.test(value);
}

function greatestCommonDivisor(left: bigint, right: bigint): bigint {
  while (right !== BigInt(0)) {
    [left, right] = [right, left % right];
  }
  return left;
}

function snapshotProfile(value: unknown): ManufacturingProfileSnapshot | null {
  const profile = snapshotFields(value, profileSnapshotFields);
  if (!profile) return null;

  const volume = snapshotFields(profile.buildVolumeMicrometers, buildVolumeFields);
  if (!volume) return null;
  profile.buildVolumeMicrometers = volume;

  const validation = validateManufacturingProfileSnapshot(profile);
  return validation.ok ? validation.snapshot : null;
}

function snapshotFitResult(value: unknown): ManufacturingLineageFitResult | null {
  const fit = snapshotFields(value, fitResultFields);
  if (!fit || fit.kind !== 'scale') return null;
  if (!isCanonicalPositiveDecimal(fit.numerator) || !isCanonicalPositiveDecimal(fit.denominator)) return null;

  const numerator = BigInt(fit.numerator);
  const denominator = BigInt(fit.denominator);
  const maximumSafeInteger = BigInt(Number.MAX_SAFE_INTEGER);
  if (
    numerator > denominator
    || numerator > maximumSafeInteger
    || denominator > maximumSafeInteger
    || greatestCommonDivisor(numerator, denominator) !== BigInt(1)
  ) return null;

  return Object.freeze({kind: 'scale', numerator: fit.numerator, denominator: fit.denominator});
}

/** Validate a strict schema-1 root pin and return a defensive, deeply frozen snapshot. */
export function validateManufacturingLineageRecord(value: unknown): ManufacturingLineageRecordValidation {
  const input = snapshotFields(value, recordFields);
  if (!input) return {ok: false, problems: ['record must be a plain object with exactly the schemaVersion 1 fields']};

  const problems: string[] = [];
  if (input.schemaVersion !== 1) problems.push('schemaVersion must be 1');
  for (const field of ['projectId', 'lineageId', 'rootModelVersionId', 'fullRegenerationSlotId']) {
    if (!isNonblankExactString(input[field])) problems.push(`${field} must be a nonblank string`);
  }

  const profileSnapshot = snapshotProfile(input.profileSnapshot);
  if (!profileSnapshot) problems.push('profileSnapshot must be a valid schema-1 manufacturing profile snapshot');
  else if (input.rootModelVersionId !== profileSnapshot.modelVersionId) {
    problems.push('rootModelVersionId must equal profileSnapshot.modelVersionId');
  }

  const fitResult = snapshotFitResult(input.fitResult);
  if (!fitResult) {
    problems.push('fitResult must be a positive canonical 4.3 scale result no greater than 1:1');
  }

  if (problems.length || !profileSnapshot || !fitResult) return {ok: false, problems};

  const frozenProfile = Object.freeze({
    ...profileSnapshot,
    buildVolumeMicrometers: Object.freeze({...profileSnapshot.buildVolumeMicrometers}),
  });
  const record: ManufacturingLineageRecord = Object.freeze({
    schemaVersion: 1,
    projectId: input.projectId as string,
    lineageId: input.lineageId as string,
    rootModelVersionId: input.rootModelVersionId as string,
    profileSnapshot: frozenProfile,
    fitResult,
    fullRegenerationSlotId: input.fullRegenerationSlotId as string,
  });
  return {ok: true, record};
}
