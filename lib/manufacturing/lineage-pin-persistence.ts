import {
  validateManufacturingLineageRecord,
  type ManufacturingLineageRecord,
} from '../../packages/contracts/manufacturing-lineage-record';
import {
  validateModelBounds,
  type ModelBounds,
  type ModelBoundsIdentity,
} from '../../packages/contracts/model-bounds';

const MAX_RATIONAL_TEXT_LENGTH = 128;
const recordFields = [
  'schemaVersion',
  'projectId',
  'lineageId',
  'rootModelVersionId',
  'profileSnapshot',
  'fitResult',
  'fullRegenerationSlotId',
] as const;
const fitFields = ['kind', 'numerator', 'denominator'] as const;
const boundsFields = ['schemaVersion', 'modelVersionId', 'manifestId', 'manifestDigest', 'units', 'frame', 'bounds'] as const;
const axisNames = ['x', 'y', 'z'] as const;
const axisFields = ['min', 'max'] as const;
const rationalFields = ['numerator', 'denominator'] as const;

export type ManufacturingLineagePinExpectedIdentity = ModelBoundsIdentity & {
  readonly projectId: string;
};

export type ManufacturingLineagePinResult =
  | {readonly ok: true; readonly outcome: 'created' | 'replayed'}
  | {readonly ok: false; readonly reason: 'invalid_input' | 'identity_mismatch' | 'conflict' | 'persistence_rejected'};

type QueryClient = {
  query(text: string, values?: unknown[]): Promise<{rows: Record<string, unknown>[]}>;
};

type ValidatedInput = {
  readonly pin: ManufacturingLineageRecord;
  readonly bounds: ModelBounds;
};

function exactDataFields(value: unknown, fields: readonly string[]): Record<string, unknown> | null {
  try {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;
    const keys = Reflect.ownKeys(value);
    if (keys.length !== fields.length || keys.some((key) => typeof key !== 'string' || !fields.includes(key))) return null;

    const result: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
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

function boundedAsciiRational(value: unknown): boolean {
  const rational = exactDataFields(value, rationalFields);
  if (!rational) return false;
  return rationalFields.every((field) => {
    const text = rational[field];
    return typeof text === 'string'
      && text.length <= MAX_RATIONAL_TEXT_LENGTH
      && /^[\x00-\x7f]*$/.test(text);
  });
}

/** Reject unbounded or non-ASCII rational text before either contract validator performs BigInt work. */
function rationalInputsAreBounded(pinValue: unknown, boundsValue: unknown): boolean {
  const pin = exactDataFields(pinValue, recordFields);
  if (!pin) return false;
  const fit = exactDataFields(pin.fitResult, fitFields);
  if (!fit || fit.kind !== 'scale' || !boundedAsciiRational({numerator: fit.numerator, denominator: fit.denominator})) return false;

  const bounds = exactDataFields(boundsValue, boundsFields);
  if (!bounds) return false;
  const axes = exactDataFields(bounds.bounds, axisNames);
  if (!axes) return false;
  return axisNames.every((axisName) => {
    const axis = exactDataFields(axes[axisName], axisFields);
    return axis !== null && axisFields.every((part) => boundedAsciiRational(axis[part]));
  });
}

function nonblankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function validateInput(input: {
  readonly pin: unknown;
  readonly bounds: unknown;
  readonly expected: ManufacturingLineagePinExpectedIdentity;
}): {readonly ok: true; readonly value: ValidatedInput} | {readonly ok: false; readonly reason: 'invalid_input' | 'identity_mismatch'} {
  try {
    if (!input || !input.expected || !nonblankString(input.expected.projectId)) {
      return {ok: false, reason: 'invalid_input'};
    }
    // This guard must stay before both validators: they parse rational strings as BigInt.
    if (!rationalInputsAreBounded(input.pin, input.bounds)) return {ok: false, reason: 'invalid_input'};

    const pinValidation = validateManufacturingLineageRecord(input.pin);
    if (!pinValidation.ok) return {ok: false, reason: 'invalid_input'};
    const {record: pin} = pinValidation;
    const rawBounds = exactDataFields(input.bounds, boundsFields);
    if (!rawBounds) return {ok: false, reason: 'invalid_input'};
    if (
      pin.projectId !== input.expected.projectId
      || pin.rootModelVersionId !== input.expected.modelVersionId
      || pin.profileSnapshot.manifestDigest !== input.expected.manifestDigest
      || rawBounds.modelVersionId !== input.expected.modelVersionId
      || rawBounds.manifestId !== input.expected.manifestId
      || rawBounds.manifestDigest !== input.expected.manifestDigest
    ) return {ok: false, reason: 'identity_mismatch'};

    const boundsValidation = validateModelBounds(input.bounds, input.expected);
    if (!boundsValidation.ok) return {ok: false, reason: 'invalid_input'};
    const {bounds} = boundsValidation;

    // The validators have accepted exact plain data only; clone bounds before retaining it.
    const snapshotBounds = JSON.parse(JSON.stringify(bounds)) as ModelBounds;
    return {ok: true, value: {pin, bounds: snapshotBounds}};
  } catch {
    return {ok: false, reason: 'invalid_input'};
  }
}

const persistPinSql = `select api.persist_manufacturing_lineage_root_pin(
  $1::text, $2::text, $3::text, $4::jsonb, $5::jsonb, $6::jsonb, $7::text
) as outcome`;

/** Persist an already-resolved immutable root pin. This adapter does no lookup, authorization, or identity resolution. */
export async function persistManufacturingLineageRootPin(
  client: QueryClient,
  input: {
    readonly pin: unknown;
    readonly bounds: unknown;
    readonly expected: ManufacturingLineagePinExpectedIdentity;
  },
): Promise<ManufacturingLineagePinResult> {
  const validation = validateInput(input);
  if (!validation.ok) return validation;

  const {pin, bounds} = validation.value;
  try {
    const result = await client.query(persistPinSql, [
      pin.projectId,
      pin.lineageId,
      pin.rootModelVersionId,
      JSON.stringify(pin.profileSnapshot),
      JSON.stringify(pin.fitResult),
      JSON.stringify(bounds),
      pin.fullRegenerationSlotId,
    ]);
    const outcome = result.rows[0]?.outcome;
    if (outcome === 'created' || outcome === 'replayed') return {ok: true, outcome};
    if (outcome === 'conflict') return {ok: false, reason: 'conflict'};
    return {ok: false, reason: 'persistence_rejected'};
  } catch (error) {
    if ((error as {code?: unknown})?.code === '22023') return {ok: false, reason: 'invalid_input'};
    return {ok: false, reason: 'persistence_rejected'};
  }
}
