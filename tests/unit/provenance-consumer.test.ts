import {describe, expect, it, vi} from 'vitest';
import {
  consumeProvenanceEnvelope,
  type ProvenanceConsumerValidator,
} from '../../lib/provenance/consumer.js';
import type {ProvenanceEnvelope} from '../../lib/provenance/validate.js';

const input = {untrusted: 'payload'};
const validatedEnvelope = {
  schemaVersion: '1.0.0',
  header: {envelopeId: 'validated'},
} as ProvenanceEnvelope;

describe('consumeProvenanceEnvelope', () => {
  it('passes only the validator-produced envelope to the consumer', async () => {
    const validate = vi.fn(() => ({ok: true as const, envelope: validatedEnvelope}));
    const consume = vi.fn((envelope: ProvenanceEnvelope) => envelope.header.envelopeId);

    const result = await consumeProvenanceEnvelope(input, validate, consume);

    expect(validate).toHaveBeenCalledWith(input);
    expect(consume).toHaveBeenCalledOnce();
    expect(consume).toHaveBeenCalledWith(validatedEnvelope);
    expect(result).toEqual({ok: true, value: 'validated'});
  });

  it('does not call the consumer for an invalid validator result', async () => {
    const validate = vi.fn(() => ({ok: false as const, errors: ['invalid']}));
    const consume = vi.fn();

    expect(await consumeProvenanceEnvelope(input, validate, consume)).toEqual({
      ok: false,
      errors: ['invalid'],
    });
    expect(consume).not.toHaveBeenCalled();
  });

  it('fails closed when a successful validator result contains a malformed envelope', async () => {
    const malformedEnvelope = input;
    let validationCalls = 0;
    const validate = vi.fn((value: unknown) => {
      validationCalls += 1;
      return validationCalls === 1
        ? ({ok: true as const, envelope: malformedEnvelope} as never)
        : ({ok: false as const, errors: ['malformed envelope']} as never);
    });
    const consume = vi.fn();

    expect(await consumeProvenanceEnvelope(input, validate, consume)).toMatchObject({ok: false});
    expect(validate).toHaveBeenNthCalledWith(1, input);
    expect(validate).toHaveBeenNthCalledWith(2, malformedEnvelope);
    expect(consume).not.toHaveBeenCalled();
  });

  it.each([
    null,
    undefined,
    {},
    {ok: true},
    {ok: true, envelope: null},
    {ok: false, errors: 'invalid'},
  ])('fails closed for malformed validator result %j', async malformedResult => {
    const validate = vi.fn(() => malformedResult as never);
    const consume = vi.fn();

    expect(await consumeProvenanceEnvelope(input, validate, consume)).toMatchObject({ok: false});
    expect(consume).not.toHaveBeenCalled();
  });

  it('fails closed when the validator throws', async () => {
    const validate = vi.fn(() => {
      throw new Error('validator failure');
    });
    const consume = vi.fn();

    expect(await consumeProvenanceEnvelope(input, validate, consume)).toMatchObject({ok: false});
    expect(consume).not.toHaveBeenCalled();
  });

  it('does not report success when the consumer throws', async () => {
    const validate: ProvenanceConsumerValidator = () => ({
      ok: true,
      envelope: validatedEnvelope,
    });
    const consume = vi.fn(() => {
      throw new Error('consumer failure');
    });

    await expect(consumeProvenanceEnvelope(input, validate, consume)).rejects.toThrow('consumer failure');
    expect(consume).toHaveBeenCalledWith(validatedEnvelope);
  });
});
