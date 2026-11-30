import {describe, expect, it} from 'vitest';
import fixture from '../fixtures/story-7.7-private-push-envelope.json';
import {projectPrivatePushEnvelope, type PrivatePushEnvelopeInput} from '@/lib/notifications/private-push-envelope';

describe('projectPrivatePushEnvelope', () => {
  it.each(fixture.valid)('projects only the allowlisted fields for $expected.category', ({input, expected}) => {
    const envelope = projectPrivatePushEnvelope(input as PrivatePushEnvelopeInput);

    expect(envelope).toEqual(expected);
    expect(Object.keys(envelope ?? {}).sort()).toEqual(['category', 'reference']);
    expect(envelope).not.toBe(input);
    expect(envelope).not.toHaveProperty('projectName');
    expect(envelope).not.toHaveProperty('sourceExcerpt');
    expect(envelope).not.toHaveProperty('provider');
    expect(envelope).not.toHaveProperty('imageUrl');
  });

  it.each(fixture.denied)('rejects $name', ({input}) => {
    expect(projectPrivatePushEnvelope(input as PrivatePushEnvelopeInput)).toBeNull();
  });
});
