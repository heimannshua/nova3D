export type RegenerationSlotConsumptionIdentity = {
  readonly projectId: string;
  readonly lineageId: string;
  readonly rootModelVersionId: string;
  readonly slotId: string;
  readonly attemptId: string;
};

export type RegenerationSlotConsumptionOutcome =
  | {readonly outcome: 'consumed'}
  | {readonly outcome: 'replayed'}
  | {readonly outcome: 'unavailable'}
  | {readonly outcome: 'conflict'};

function exactObject(value: unknown, fields: readonly string[]): Record<string, unknown> | null {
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

function mapResponse(response: unknown, attemptId: string): RegenerationSlotConsumptionOutcome {
  const outcomeOnly = exactObject(response, ['outcome']);
  if (outcomeOnly?.outcome === 'consumed') return {outcome: 'consumed'};
  if (outcomeOnly?.outcome === 'unavailable') return {outcome: 'unavailable'};
  if (outcomeOnly?.outcome === 'conflict') return {outcome: 'conflict'};

  const replay = exactObject(response, ['outcome', 'attemptId']);
  if (replay?.outcome !== 'replayed' || typeof replay.attemptId !== 'string' || replay.attemptId.trim().length === 0) {
    return {outcome: 'unavailable'};
  }
  return replay.attemptId === attemptId ? {outcome: 'replayed'} : {outcome: 'conflict'};
}

/** Consume a trusted, already-resolved one-use slot through an injected persistence operation. */
export async function consumeRegenerationSlot(
  identity: RegenerationSlotConsumptionIdentity,
  persist: (identity: RegenerationSlotConsumptionIdentity) => Promise<unknown>,
): Promise<RegenerationSlotConsumptionOutcome> {
  try {
    const originalAttemptId = identity.attemptId;
    const persistenceIdentity = Object.freeze({...identity});
    const response = await persist(persistenceIdentity);
    return mapResponse(response, originalAttemptId);
  } catch {
    return {outcome: 'unavailable'};
  }
}
