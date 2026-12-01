import {randomUUID} from 'node:crypto';
import {describe, expect, it} from 'vitest';
import {type ArtifactManifest, validateArtifactManifest} from '../../packages/contracts/artifact-manifest';
import {isWorkerArtifactPublicationEligible} from '../../lib/worker-artifact-publication';

const validManifest = (): ArtifactManifest => {
  const validated = validateArtifactManifest({
    id: randomUUID(),
    accountId: randomUUID(),
    digest: 'a'.repeat(64),
    byteLength: 42,
    kind: 'model-revision',
    serializationVersion: 1,
    producingActivityId: randomUUID(),
    producingAttemptId: randomUUID(),
    childRefs: [],
  });
  if (!validated.ok) throw new Error('test manifest fixture must be valid');
  return validated.manifest;
};

describe('isWorkerArtifactPublicationEligible', () => {
  it('accepts a manifest when every immutable publication field matches the current context', () => {
    const manifest = validManifest();

    expect(isWorkerArtifactPublicationEligible(manifest, {
      currentAttemptId: manifest.producingAttemptId,
      accountId: manifest.accountId,
      digest: manifest.digest,
      byteLength: manifest.byteLength,
      kind: manifest.kind,
      producingActivityId: manifest.producingActivityId,
    })).toBe(true);
  });

  it('rejects each mismatched immutable publication field', () => {
    const manifest = validManifest();
    const context = {
      currentAttemptId: manifest.producingAttemptId,
      accountId: manifest.accountId,
      digest: manifest.digest,
      byteLength: manifest.byteLength,
      kind: manifest.kind,
      producingActivityId: manifest.producingActivityId,
    };

    expect(isWorkerArtifactPublicationEligible(manifest, {...context, currentAttemptId: randomUUID()})).toBe(false);
    expect(isWorkerArtifactPublicationEligible(manifest, {...context, accountId: randomUUID()})).toBe(false);
    expect(isWorkerArtifactPublicationEligible(manifest, {...context, digest: 'b'.repeat(64)})).toBe(false);
    expect(isWorkerArtifactPublicationEligible(manifest, {...context, byteLength: 43})).toBe(false);
    expect(isWorkerArtifactPublicationEligible(manifest, {...context, kind: 'other-kind'})).toBe(false);
    expect(isWorkerArtifactPublicationEligible(manifest, {...context, producingActivityId: randomUUID()})).toBe(false);
  });

  it('fails closed for missing manifests and malformed expected values', () => {
    const manifest = validManifest();
    const context = {
      currentAttemptId: manifest.producingAttemptId,
      accountId: manifest.accountId,
      digest: manifest.digest,
      byteLength: manifest.byteLength,
      kind: manifest.kind,
      producingActivityId: manifest.producingActivityId,
    };

    expect(isWorkerArtifactPublicationEligible(undefined, context)).toBe(false);
    expect(isWorkerArtifactPublicationEligible(manifest, undefined)).toBe(false);
    expect(isWorkerArtifactPublicationEligible(manifest, {
      ...context,
      currentAttemptId: '',
    })).toBe(false);
    expect(isWorkerArtifactPublicationEligible(manifest, {
      ...context,
      accountId: '',
    })).toBe(false);
    expect(isWorkerArtifactPublicationEligible(manifest, {
      ...context,
      digest: 'bad-digest',
    })).toBe(false);
    expect(isWorkerArtifactPublicationEligible(manifest, {
      ...context,
      byteLength: -1,
    })).toBe(false);
    expect(isWorkerArtifactPublicationEligible(manifest, {
      ...context,
      kind: '',
    })).toBe(false);
    expect(isWorkerArtifactPublicationEligible(manifest, {
      ...context,
      producingActivityId: '',
    })).toBe(false);
  });
});
