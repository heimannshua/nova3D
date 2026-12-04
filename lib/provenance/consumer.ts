import type {ProvenanceEnvelope, ProvenanceEnvelopeValidation} from './validate.js';

export type ProvenanceConsumerValidator = (value: unknown) => ProvenanceEnvelopeValidation;

export type ProvenanceConsumerResult<TResult> =
  | {readonly ok: true; readonly value: TResult}
  | {readonly ok: false; readonly errors: readonly string[]};

const validationFailure = (): ProvenanceConsumerResult<never> => ({
  ok: false,
  errors: ['provenance validation failed'],
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Runs a consumer only with an envelope returned by successful structural validation. */
export async function consumeProvenanceEnvelope<TResult>(
  value: unknown,
  validate: ProvenanceConsumerValidator,
  consume: (envelope: ProvenanceEnvelope) => TResult,
): Promise<ProvenanceConsumerResult<Awaited<TResult>>> {
  let envelope: ProvenanceEnvelope;

  try {
    const result: unknown = validate(value);
    if (!isRecord(result)) return validationFailure();

    if (result.ok === true && isRecord(result.envelope)) {
      const candidate = result.envelope;

      // Check the returned envelope itself; a validator result can be malformed
      // even when its `ok` flag says true.
      const candidateResult: unknown = validate(candidate);
      if (
        !isRecord(candidateResult) ||
        candidateResult.ok !== true ||
        candidateResult.envelope !== candidate
      ) {
        return validationFailure();
      }

      envelope = candidate as unknown as ProvenanceEnvelope;
    } else if (
      result.ok === false &&
      Array.isArray(result.errors) &&
      result.errors.every(error => typeof error === 'string')
    ) {
      return {ok: false, errors: result.errors};
    } else {
      return validationFailure();
    }
  } catch {
    return validationFailure();
  }

  // Deliberately outside the validation catch: consumer failures are never reported as success.
  return {ok: true, value: await consume(envelope)};
}
