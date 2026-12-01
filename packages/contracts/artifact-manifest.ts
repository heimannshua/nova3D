export const ARTIFACT_MANIFEST_SERIALIZATION_VERSION = 1 as const;

export type ArtifactManifestChildReference = {
  readonly id: string;
};

export type ArtifactManifest = {
  readonly id: string;
  readonly accountId: string;
  readonly digest: string;
  readonly byteLength: number;
  readonly kind: string;
  readonly serializationVersion: typeof ARTIFACT_MANIFEST_SERIALIZATION_VERSION;
  readonly producingActivityId: string;
  readonly producingAttemptId: string;
  readonly childRefs: readonly ArtifactManifestChildReference[];
};

export type ArtifactManifestValidation =
  | {readonly ok: true; readonly manifest: ArtifactManifest}
  | {readonly ok: false; readonly problems: readonly string[]};

const sha256Pattern = /^[a-f0-9]{64}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const arrayIndexPattern = /^(0|[1-9][0-9]*)$/;
const rootFields = new Set([
  'id',
  'accountId',
  'digest',
  'byteLength',
  'kind',
  'serializationVersion',
  'producingActivityId',
  'producingAttemptId',
  'childRefs',
]);

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function snapshotOwnDataFields(value: unknown, allowedFields: ReadonlySet<string>): Record<string, unknown> | null {
  if (!isObjectRecord(value)) return null;

  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;

  const fieldNames = Reflect.ownKeys(value);
  const ownFieldNames = new Set<string>();
  for (const field of fieldNames) {
    if (typeof field !== 'string' || !allowedFields.has(field)) return null;
    ownFieldNames.add(field);
  }
  if ([...allowedFields].some((field) => !ownFieldNames.has(field))) return null;
  if (prototype !== null && Object.keys(prototype).some((field) => !ownFieldNames.has(field))) return null;

  const snapshot: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const field of fieldNames as string[]) {
    const descriptor = Object.getOwnPropertyDescriptor(value, field);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) return null;
    snapshot[field] = descriptor.value;
  }
  return snapshot;
}

function snapshotChildValues(value: unknown): unknown[] | null {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return null;

  const keys = Reflect.ownKeys(value);
  const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
  if (!lengthDescriptor || !Object.hasOwn(lengthDescriptor, 'value')) return null;
  const length: unknown = lengthDescriptor.value;
  if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) return null;

  const ownFieldNames = new Set(keys.filter((key): key is string => typeof key === 'string'));
  if (keys.some((key) =>
    key !== 'length' &&
    (typeof key !== 'string' || !arrayIndexPattern.test(key) || Number(key) >= length),
  )) return null;
  if (Object.keys(Array.prototype).some((field) => !ownFieldNames.has(field))) return null;

  const snapshot: unknown[] = [];
  for (let index = 0; index < length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) return null;
    snapshot.push(descriptor.value);
  }
  return snapshot;
}

function isCanonicalUuid(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 && uuidPattern.test(value);
}

/** Validates a manifest's JSON shape and returns a defensive, deeply frozen snapshot. */
function validateArtifactManifestInternal(value: unknown): ArtifactManifestValidation {
  const problems: string[] = [];
  const input = snapshotOwnDataFields(value, rootFields);
  if (!input) {
    return {ok: false, problems: ['the manifest must be a plain object with supported own data fields']};
  }

  for (const field of ['id', 'accountId', 'producingActivityId', 'producingAttemptId'] as const) {
    if (!isCanonicalUuid(input[field])) problems.push(`${field} must be a canonical lowercase UUID`);
  }
  if (typeof input.digest !== 'string' || input.digest.length !== 64 || !sha256Pattern.test(input.digest)) {
    problems.push('digest must be a lowercase SHA-256 hex string');
  }
  if (typeof input.byteLength !== 'number' || !Number.isSafeInteger(input.byteLength) || input.byteLength < 0) {
    problems.push('byteLength must be a non-negative safe integer');
  }
  if (typeof input.kind !== 'string' || input.kind.trim().length === 0) {
    problems.push('kind must be a non-empty string');
  }
  if (input.serializationVersion !== ARTIFACT_MANIFEST_SERIALIZATION_VERSION) {
    problems.push(`serializationVersion must be ${ARTIFACT_MANIFEST_SERIALIZATION_VERSION}`);
  }

  const childRefs: ArtifactManifestChildReference[] = [];
  const childValues = snapshotChildValues(input.childRefs);
  if (!childValues) {
    problems.push('childRefs must be a plain list');
  } else {
    for (let index = 0; index < childValues.length; index += 1) {
      const child = snapshotOwnDataFields(childValues[index], new Set(['id']));
      if (!child) {
        problems.push(`childRefs[${index}] must be a plain object with only id`);
        continue;
      }
      if (!isCanonicalUuid(child.id)) {
        problems.push(`childRefs[${index}].id must be a canonical lowercase UUID`);
        continue;
      }
      childRefs.push(Object.freeze({id: child.id}));
    }
  }

  if (problems.length) return {ok: false, problems: Object.freeze(problems)};

  const manifest: ArtifactManifest = Object.freeze({
    id: input.id as string,
    accountId: input.accountId as string,
    digest: input.digest as string,
    byteLength: input.byteLength as number,
    kind: input.kind as string,
    serializationVersion: ARTIFACT_MANIFEST_SERIALIZATION_VERSION,
    producingActivityId: input.producingActivityId as string,
    producingAttemptId: input.producingAttemptId as string,
    childRefs: Object.freeze(childRefs),
  });
  return {ok: true, manifest};
}

/** Fails closed when a hostile or revoked proxy throws during reflection. */
export function validateArtifactManifest(value: unknown): ArtifactManifestValidation {
  try {
    return validateArtifactManifestInternal(value);
  } catch {
    return {
      ok: false,
      problems: Object.freeze(['the manifest could not be inspected safely']),
    };
  }
}
