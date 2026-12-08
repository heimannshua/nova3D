import {
  validateManufacturingQualificationAuthorityContext,
  type ManufacturingQualificationAuthorityContext,
} from '../../packages/contracts/manufacturing-qualification-authority';

/** Opaque keys accepted by the trusted context source; this carries no authority. */
export type QualificationContextLookup = {
  readonly projectId: string;
  readonly lineageId: string;
  readonly rootModelVersionId: string;
};

export type QualificationContextResolution =
  | {readonly outcome: 'resolved'; readonly context: ManufacturingQualificationAuthorityContext}
  | {readonly outcome: 'unavailable'}
  | {readonly outcome: 'denied'};

/** Injected source for synthetic, already-resolved records. It performs no slot action. */
export type QualificationContextSource = {
  load(lookup: QualificationContextLookup): Promise<unknown>;
};

type DataRecord = Record<string, unknown>;
const lookupFields = ['projectId', 'lineageId', 'rootModelVersionId'] as const;

/** Copy exact plain own-data fields without evaluating accessors or proxy values. */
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

function isOpaqueId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim() === value;
}

function parseLookup(value: unknown): QualificationContextLookup | null {
  const fields = exactDataFields(value, lookupFields);
  if (!fields || !lookupFields.every(field => isOpaqueId(fields[field]))) return null;
  return Object.freeze({
    projectId: fields.projectId as string,
    lineageId: fields.lineageId as string,
    rootModelVersionId: fields.rootModelVersionId as string,
  });
}

/**
 * Build a deterministic resolver over an injected source. This only validates and
 * returns a synthetic context; it performs no lookup beyond the supplied source,
 * authorization, persistence, slot consumption, or qualification.
 */
export function createQualificationContextResolver(
  source: QualificationContextSource | null | undefined,
): {resolve(request: unknown): Promise<QualificationContextResolution>} {
  return {
    async resolve(request: unknown): Promise<QualificationContextResolution> {
      const lookup = parseLookup(request);
      if (!lookup) return {outcome: 'denied'};

      let rawContext: unknown;
      try {
        if (!source || typeof source.load !== 'function') return {outcome: 'unavailable'};
        rawContext = await source.load(lookup);
      } catch {
        return {outcome: 'unavailable'};
      }
      if (rawContext === null || rawContext === undefined) return {outcome: 'unavailable'};

      const validation = validateManufacturingQualificationAuthorityContext(rawContext);
      if (!validation.ok) return {outcome: 'denied'};
      const context = validation.context;
      if (context.projectId !== lookup.projectId
        || context.lineage.projectId !== lookup.projectId
        || context.lineage.lineageId !== lookup.lineageId
        || context.lineage.rootModelVersionId !== lookup.rootModelVersionId) {
        return {outcome: 'denied'};
      }

      return {outcome: 'resolved', context};
    },
  };
}
