/** Immutable, resolved print-profile facts pinned to opaque model and profile identities. */
export type ManufacturingProfileSnapshot = {
  readonly schemaVersion: 1;
  readonly modelVersionId: string;
  readonly manifestDigest: string;
  readonly profileId: string;
  readonly profileRevisionId: string;
  readonly manufacturer: string;
  readonly printer: string;
  readonly nozzle: string;
  readonly material: string;
  readonly buildVolumeMicrometers: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
  };
  readonly layerHeightMicrometers: number;
  readonly perimeterCount: number;
  readonly orientationPolicy: 'fixed-frame';
};

export type ManufacturingProfileSnapshotValidation =
  | {readonly ok: true; readonly snapshot: ManufacturingProfileSnapshot}
  | {readonly ok: false; readonly problems: readonly string[]};

const snapshotFields = [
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
const dimensionFields = ['x', 'y', 'z'] as const;
const identityFields = ['modelVersionId', 'profileId', 'profileRevisionId'] as const;
const profileLabelFields = ['manufacturer', 'printer', 'nozzle', 'material'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const hasExactFields = (value: Record<string, unknown>, fields: readonly string[]): boolean => {
  const actual = Object.keys(value);
  return actual.length === fields.length && fields.every((field) => Object.hasOwn(value, field));
};

const isNonblankExactString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const isPositiveSafeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

/** Validate the strict schema-1 snapshot shape without resolving or authorizing any supplied identity. */
export function validateManufacturingProfileSnapshot(value: unknown): ManufacturingProfileSnapshotValidation {
  const problems: string[] = [];
  if (!isRecord(value)) return {ok: false, problems: ['snapshot must be an object']};

  if (!hasExactFields(value, snapshotFields)) problems.push('snapshot must contain exactly the schemaVersion 1 fields');
  if (value.schemaVersion !== 1) problems.push('schemaVersion must be 1');

  for (const field of identityFields) {
    if (!isNonblankExactString(value[field])) problems.push(`${field} must be a nonblank string`);
  }
  if (typeof value.manifestDigest !== 'string' || !/^[0-9a-f]{64}$/.test(value.manifestDigest)) {
    problems.push('manifestDigest must be 64 lowercase hexadecimal characters');
  }
  for (const field of profileLabelFields) {
    if (!isNonblankExactString(value[field])) problems.push(`${field} must be a nonblank string`);
  }

  const volume = value.buildVolumeMicrometers;
  if (!isRecord(volume)) {
    problems.push('buildVolumeMicrometers must be an object');
  } else {
    if (!hasExactFields(volume, dimensionFields)) problems.push('buildVolumeMicrometers must contain exactly x, y, and z');
    for (const dimension of dimensionFields) {
      if (!isPositiveSafeInteger(volume[dimension])) {
        problems.push(`buildVolumeMicrometers.${dimension} must be a positive safe integer`);
      }
    }
  }

  if (!isPositiveSafeInteger(value.layerHeightMicrometers)) {
    problems.push('layerHeightMicrometers must be a positive safe integer');
  }
  if (!isPositiveSafeInteger(value.perimeterCount)) problems.push('perimeterCount must be a positive safe integer');
  if (value.orientationPolicy !== 'fixed-frame') problems.push('orientationPolicy must be fixed-frame');

  return problems.length
    ? {ok: false, problems}
    : {ok: true, snapshot: value as unknown as ManufacturingProfileSnapshot};
}
