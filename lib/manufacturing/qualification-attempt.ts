import {
  validateManufacturingQualificationAuthorityContext,
  type ManufacturingQualificationAuthorityContext,
} from '../../packages/contracts/manufacturing-qualification-authority';

export type QualificationAttemptContextResolution =
  | {readonly outcome: 'resolved'; readonly context: unknown}
  | {readonly outcome: 'denied'}
  | {readonly outcome: 'unavailable'};

export type QualificationAttemptSlotRequest = {
  readonly projectId: string;
  readonly lineageId: string;
  readonly rootModelVersionId: string;
  readonly slotId: string;
  readonly attemptId: string;
};

export type QualificationAttemptSlotOutcome =
  | {readonly outcome: 'consumed'}
  | {readonly outcome: 'replayed'; readonly attemptId: string}
  | {readonly outcome: 'denied'}
  | {readonly outcome: 'unavailable'}
  | {readonly outcome: 'conflict'};

export type QualificationAttemptPorts = {
  readonly resolver: {
    resolve(input: {readonly attemptId: string}): Promise<QualificationAttemptContextResolution>;
  };
  readonly slotConsumer: {
    consume(input: QualificationAttemptSlotRequest): Promise<QualificationAttemptSlotOutcome>;
  };
};

export type ManufacturingQualificationAttemptResult =
  | {readonly ok: true; readonly outcome: 'consumed' | 'replayed'; readonly attemptId: string}
  | {
    readonly ok: false;
    readonly reason:
      | 'invalid_attempt'
      | 'context_denied'
      | 'context_unavailable'
      | 'invalid_context'
      | 'slot_denied'
      | 'slot_unavailable'
      | 'slot_conflict'
      | 'replay_mismatch'
      | 'invalid_slot_response';
  };

function exactDataFields(value: unknown, fields: readonly string[]): Record<string, unknown> | null {
  try {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;
    const ownKeys = Reflect.ownKeys(value);
    if (ownKeys.length !== fields.length
      || ownKeys.some(key => typeof key !== 'string' || !fields.includes(key))) return null;

    const copy: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const field of fields) {
      const descriptor = Object.getOwnPropertyDescriptor(value, field);
      if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) return null;
      copy[field] = descriptor.value;
    }
    return copy;
  } catch {
    return null;
  }
}

type NormalizedContextResolution =
  | {readonly outcome: 'resolved'; readonly context: unknown}
  | {readonly outcome: 'denied'}
  | {readonly outcome: 'unavailable'};

function parseResolution(value: unknown): NormalizedContextResolution | null {
  const resolvedFields = exactDataFields(value, ['outcome', 'context']);
  if (resolvedFields?.outcome === 'resolved') {
    return {outcome: 'resolved', context: resolvedFields.context};
  }
  const closedFields = exactDataFields(value, ['outcome']);
  if (closedFields?.outcome === 'denied' || closedFields?.outcome === 'unavailable') {
    return {outcome: closedFields.outcome};
  }
  return null;
}

type NormalizedSlotOutcome =
  | {readonly outcome: 'consumed'}
  | {readonly outcome: 'replayed'; readonly attemptId: string}
  | {readonly outcome: 'denied'}
  | {readonly outcome: 'unavailable'}
  | {readonly outcome: 'conflict'};

function parseSlotOutcome(value: unknown): NormalizedSlotOutcome | null {
  const replayed = exactDataFields(value, ['outcome', 'attemptId']);
  if (replayed?.outcome === 'replayed' && typeof replayed.attemptId === 'string') {
    return {outcome: 'replayed', attemptId: replayed.attemptId};
  }
  const closed = exactDataFields(value, ['outcome']);
  if (closed?.outcome === 'consumed'
    || closed?.outcome === 'denied'
    || closed?.outcome === 'unavailable'
    || closed?.outcome === 'conflict') {
    return {outcome: closed.outcome};
  }
  return null;
}

function validAttemptId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim() === value;
}

function slotRequest(context: ManufacturingQualificationAuthorityContext, attemptId: string): QualificationAttemptSlotRequest {
  return Object.freeze({
    projectId: context.projectId,
    lineageId: context.lineage.lineageId,
    rootModelVersionId: context.lineage.rootModelVersionId,
    slotId: context.slot.slotId,
    attemptId,
  });
}

/** Resolve, validate, and consume one qualification slot without producing qualification authority. */
export async function runManufacturingQualificationAttempt(
  attemptId: string,
  ports: QualificationAttemptPorts,
): Promise<ManufacturingQualificationAttemptResult> {
  if (!validAttemptId(attemptId)) return {ok: false, reason: 'invalid_attempt'};

  let resolution: unknown;
  try {
    resolution = await ports.resolver.resolve({attemptId});
  } catch {
    return {ok: false, reason: 'context_unavailable'};
  }
  const parsedResolution = parseResolution(resolution);
  if (!parsedResolution) return {ok: false, reason: 'context_unavailable'};
  if (parsedResolution.outcome === 'denied') return {ok: false, reason: 'context_denied'};
  if (parsedResolution.outcome === 'unavailable') return {ok: false, reason: 'context_unavailable'};

  let validated: ReturnType<typeof validateManufacturingQualificationAuthorityContext>;
  try {
    validated = validateManufacturingQualificationAuthorityContext(parsedResolution.context);
  } catch {
    return {ok: false, reason: 'invalid_context'};
  }
  if (!validated.ok) return {ok: false, reason: 'invalid_context'};

  let outcome: unknown;
  try {
    outcome = await ports.slotConsumer.consume(slotRequest(validated.context, attemptId));
  } catch {
    return {ok: false, reason: 'slot_unavailable'};
  }
  const parsedOutcome = parseSlotOutcome(outcome);
  if (!parsedOutcome) return {ok: false, reason: 'invalid_slot_response'};
  if (parsedOutcome.outcome === 'denied') return {ok: false, reason: 'slot_denied'};
  if (parsedOutcome.outcome === 'unavailable') return {ok: false, reason: 'slot_unavailable'};
  if (parsedOutcome.outcome === 'conflict') return {ok: false, reason: 'slot_conflict'};
  if (parsedOutcome.outcome === 'replayed' && parsedOutcome.attemptId !== attemptId) {
    return {ok: false, reason: 'replay_mismatch'};
  }
  return {ok: true, outcome: parsedOutcome.outcome, attemptId};
}
