/**
 * A server-derived authorization context. This module never parses or creates
 * one; the server/resolver boundary supplies it separately from request data.
 */
declare const authorizedPrincipalBrand: unique symbol;
export type ExportManifestAuthorizedPrincipal = {
  readonly [authorizedPrincipalBrand]: true;
};

export type ExportManifestRequest = {
  readonly projectId: string;
  readonly exportId: string;
  readonly manifestId: string;
};

/** The trusted principal is injected separately after the request is parsed. */
export type ExportManifestResolver = (
  request: ExportManifestRequest,
  principal: ExportManifestAuthorizedPrincipal,
) => unknown;

export type ExportManifestEntryDescriptor = {
  readonly entryId: string;
  readonly byteLength: number;
  readonly digest: string;
};

export type ExportManifestResult =
  | {
      readonly status: 'available';
      readonly manifestId: string;
      readonly entries: readonly ExportManifestEntryDescriptor[];
      readonly cursor: string;
    }
  | {readonly status: 'unavailable'}
  | {readonly status: 'retry'};

const sha256Pattern = /^[a-f0-9]{64}$/;
const requestFields = new Set(['projectId', 'exportId', 'manifestId']);
const availableFields = new Set(['status', 'manifestId', 'entries', 'cursor']);
const entryFields = new Set(['entryId', 'byteLength', 'digest']);

function snapshotExactFields(value: unknown, fields: ReadonlySet<string>): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;

  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;

  const keys = Reflect.ownKeys(value);
  if (keys.some((key) => typeof key !== 'string' || !fields.has(key))) return null;
  if (keys.length !== fields.size) return null;

  const snapshot: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const key of keys as string[]) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) return null;
    snapshot[key] = descriptor.value;
  }
  return snapshot;
}

function isNonemptyOpaqueId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Parses only the exact opaque identifier request shape. Authority-bearing
 * fields are never read from caller data; the trusted principal is injected
 * separately by the server/resolver boundary.
 */
export function parseExportManifestRequest(value: unknown): ExportManifestRequest | null {
  try {
    const request = snapshotExactFields(value, requestFields);
    if (!request) return null;
    if (!isNonemptyOpaqueId(request.projectId) || !isNonemptyOpaqueId(request.exportId) ||
      !isNonemptyOpaqueId(request.manifestId)) return null;

    return Object.freeze({
      projectId: request.projectId,
      exportId: request.exportId,
      manifestId: request.manifestId,
    });
  } catch {
    return null;
  }
}

function snapshotEntries(value: unknown): readonly ExportManifestEntryDescriptor[] | null {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return null;
  const keys = Reflect.ownKeys(value);
  const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
  const length = lengthDescriptor?.value;
  if (!Number.isSafeInteger(length) || typeof length !== 'number' || length < 0) return null;
  if (keys.length !== length + 1 || keys.some((key) => key !== 'length' &&
    (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= length))) return null;

  const entries: ExportManifestEntryDescriptor[] = [];
  for (let index = 0; index < length; index += 1) {
    const item = Object.getOwnPropertyDescriptor(value, String(index));
    if (!item?.enumerable || !Object.hasOwn(item, 'value')) return null;
    const descriptor = snapshotExactFields(item.value, entryFields);
    if (!descriptor || !isNonemptyOpaqueId(descriptor.entryId) ||
      typeof descriptor.byteLength !== 'number' || !Number.isSafeInteger(descriptor.byteLength) || descriptor.byteLength < 0 ||
      typeof descriptor.digest !== 'string' || descriptor.digest.length !== 64 || !sha256Pattern.test(descriptor.digest)) return null;
    entries.push(Object.freeze({
      entryId: descriptor.entryId,
      byteLength: descriptor.byteLength,
      digest: descriptor.digest,
    }));
  }
  return Object.freeze(entries);
}

/** Projects internal resolver outcomes onto the small consumer-facing contract. */
export function exportManifestResult(value: unknown): ExportManifestResult | null {
  try {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
    const status = (value as {status?: unknown}).status;
    if (status === 'unavailable') return Object.freeze({status: 'unavailable'});
    if (status === 'retry') return Object.freeze({status: 'retry'});
    if (status !== 'available') return null;

    const result = snapshotExactFields(value, availableFields);
    if (!result || !isNonemptyOpaqueId(result.manifestId) || !isNonemptyOpaqueId(result.cursor)) return null;
    const entries = snapshotEntries(result.entries);
    if (!entries) return null;
    return Object.freeze({
      status: 'available',
      manifestId: result.manifestId,
      entries,
      cursor: result.cursor,
    });
  } catch {
    return null;
  }
}
