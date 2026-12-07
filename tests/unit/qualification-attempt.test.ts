import {describe, expect, it, vi} from 'vitest';
import {
  runManufacturingQualificationAttempt,
  type QualificationAttemptContextResolution,
  type QualificationAttemptSlotOutcome,
} from '../../lib/manufacturing/qualification-attempt';

const attemptId = 'attempt-opaque-01';

const context = () => ({
  schemaVersion: 1,
  projectId: 'project-opaque-01',
  lineage: {
    schemaVersion: 1,
    projectId: 'project-opaque-01',
    lineageId: 'lineage-opaque-01',
    rootModelVersionId: 'model-root-01',
    profileSnapshot: {
      schemaVersion: 1,
      modelVersionId: 'model-root-01',
      manifestDigest: 'a'.repeat(64),
      profileId: 'profile-a1-mini',
      profileRevisionId: 'profile-revision-07',
      manufacturer: 'Bambu Lab',
      printer: 'A1 mini',
      nozzle: '0.4 mm',
      material: 'PLA Silk+ Gold',
      buildVolumeMicrometers: {x: 180_000, y: 180_000, z: 180_000},
      layerHeightMicrometers: 200,
      perimeterCount: 3,
      orientationPolicy: 'fixed-frame',
    },
    fitResult: {kind: 'scale', numerator: '2', denominator: '3'},
    fullRegenerationSlotId: 'slot-opaque-01',
  },
  manifest: {manifestId: 'manifest-01', manifestDigest: 'a'.repeat(64)},
  fitResult: {
    modelVersionId: 'model-root-01',
    manifestId: 'manifest-01',
    manifestDigest: 'a'.repeat(64),
    kind: 'scale',
    numerator: '2',
    denominator: '3',
  },
  bounds: {
    schemaVersion: 1,
    modelVersionId: 'model-root-01',
    manifestId: 'manifest-01',
    manifestDigest: 'a'.repeat(64),
    units: 'mm',
    frame: 'right-handed-z-up-default-print',
    bounds: {
      x: {min: {numerator: '0', denominator: '1'}, max: {numerator: '40', denominator: '1'}},
      y: {min: {numerator: '0', denominator: '1'}, max: {numerator: '30', denominator: '1'}},
      z: {min: {numerator: '0', denominator: '1'}, max: {numerator: '20', denominator: '1'}},
    },
  },
  approval: {
    approvalId: 'approval-opaque-01',
    digest: 'approval-digest-01',
    modelVersionId: 'model-root-01',
    manifestId: 'manifest-01',
    manifestDigest: 'a'.repeat(64),
    profileId: 'profile-a1-mini',
    profileRevisionId: 'profile-revision-07',
  },
  validation: {
    schemaVersion: 1,
    identity: {
      meshDigest: 'b'.repeat(64),
      modelVersionId: 'model-root-01',
      manifestDigest: 'a'.repeat(64),
      profileId: 'profile-a1-mini',
      profileRevisionId: 'profile-revision-07',
      transformId: 'transform-print-frame-01',
      tessellationId: 'tessellation-01',
      validatorVersion: 'mesh-validator/1',
    },
    checks: [
      'units',
      'closed-volume',
      'manifold-edges',
      'outward-orientation',
      'positive-nondegenerate-geometry',
      'physical-bounds',
    ].map(id => ({id, status: 'pass', reasonCode: `pass_${id}`})),
  },
  slot: {slotId: 'slot-opaque-01', projectId: 'project-opaque-01', lineageId: 'lineage-opaque-01'},
});

function ports(options: {
  context?: unknown;
  resolution?: 'resolved' | 'denied' | 'unavailable';
  slot?: QualificationAttemptSlotOutcome;
} = {}) {
  const resolve = vi.fn(async (): Promise<QualificationAttemptContextResolution> => options.resolution === 'denied' || options.resolution === 'unavailable'
    ? {outcome: options.resolution}
    : {outcome: 'resolved', context: options.context ?? context()});
  const consume = vi.fn(async (): Promise<QualificationAttemptSlotOutcome> => options.slot ?? {outcome: 'consumed'});
  return {resolver: {resolve}, slotConsumer: {consume}};
}

describe('manufacturing qualification attempt coordinator', () => {
  it('rejects an invalid attempt id before resolving context', async () => {
    const injected = ports();

    const result = await runManufacturingQualificationAttempt(' attempt-opaque-01 ', injected);

    expect(result).toEqual({ok: false, reason: 'invalid_attempt'});
    expect(injected.resolver.resolve).not.toHaveBeenCalled();
    expect(injected.slotConsumer.consume).not.toHaveBeenCalled();
  });

  it.each(['denied', 'unavailable'] as const)('does not consume a slot when context resolution is %s', async (resolution) => {
    const injected = ports({resolution});

    const result = await runManufacturingQualificationAttempt(attemptId, injected);

    expect(result).toMatchObject({ok: false});
    expect(injected.resolver.resolve).toHaveBeenCalledTimes(1);
    expect(injected.slotConsumer.consume).not.toHaveBeenCalled();
  });

  it('fails closed when context resolution throws', async () => {
    const injected = ports();
    injected.resolver.resolve.mockRejectedValue(new Error('resolver unavailable'));

    const result = await runManufacturingQualificationAttempt(attemptId, injected);

    expect(result).toEqual({ok: false, reason: 'context_unavailable'});
    expect(injected.slotConsumer.consume).not.toHaveBeenCalled();
  });

  it('uses the copied resolver response instead of rereading a Proxy', async () => {
    const injected = ports();
    const response = new Proxy(
      {outcome: 'resolved', context: context()},
      {get: (_target, property) => {
        if (property === 'then') return undefined;
        throw new Error(`private resolver detail: ${String(property)}`);
      }},
    );
    injected.resolver.resolve.mockResolvedValue(response as unknown as QualificationAttemptContextResolution);

    await expect(runManufacturingQualificationAttempt(attemptId, injected))
      .resolves.toEqual({ok: true, outcome: 'consumed', attemptId});
    expect(injected.slotConsumer.consume).toHaveBeenCalledTimes(1);
  });

  it('uses the copied slot response instead of rereading a Proxy', async () => {
    const injected = ports();
    const response = new Proxy(
      {outcome: 'replayed', attemptId},
      {get: (_target, property) => {
        if (property === 'then') return undefined;
        throw new Error(`private slot detail: ${String(property)}`);
      }},
    );
    injected.slotConsumer.consume.mockResolvedValue(response as unknown as QualificationAttemptSlotOutcome);

    await expect(runManufacturingQualificationAttempt(attemptId, injected))
      .resolves.toEqual({ok: true, outcome: 'replayed', attemptId});
  });

  it('rejects throwing accessors without exposing their private error', async () => {
    const injected = ports();
    const response = Object.defineProperty(
      {context: context()},
      'outcome',
      {enumerable: true, get: () => { throw new Error('private getter detail'); }},
    );
    injected.resolver.resolve.mockResolvedValue(response as unknown as QualificationAttemptContextResolution);

    await expect(runManufacturingQualificationAttempt(attemptId, injected))
      .resolves.toEqual({ok: false, reason: 'context_unavailable'});
    expect(injected.slotConsumer.consume).not.toHaveBeenCalled();
  });

  it.each([
    ['mismatched project', (value: ReturnType<typeof context>) => { value.projectId = 'project-other'; }],
    ['unapproved profile revision', (value: ReturnType<typeof context>) => { value.approval.profileRevisionId = 'profile-old'; }],
    ['non-passing validation', (value: ReturnType<typeof context>) => { value.validation.checks[0].status = 'warning'; }],
  ])('does not consume a slot for %s context', async (_label, mutate) => {
    const invalid = context();
    mutate(invalid as never);
    const injected = ports({context: invalid});

    const result = await runManufacturingQualificationAttempt(attemptId, injected);

    expect(result).toMatchObject({ok: false});
    expect(injected.slotConsumer.consume).not.toHaveBeenCalled();
  });

  it('passes only validated identities to one slot call and reports consumption without qualifying the model', async () => {
    const injected = ports();

    const result = await runManufacturingQualificationAttempt(attemptId, injected);

    expect(injected.slotConsumer.consume).toHaveBeenCalledTimes(1);
    expect(injected.slotConsumer.consume).toHaveBeenCalledWith({
      projectId: 'project-opaque-01',
      lineageId: 'lineage-opaque-01',
      rootModelVersionId: 'model-root-01',
      slotId: 'slot-opaque-01',
      attemptId,
    });
    expect(result).toEqual({ok: true, outcome: 'consumed', attemptId});
    expect(result).not.toHaveProperty('qualified');
  });

  it('accepts a replay only when it names the exact same attempt', async () => {
    const matching = ports({slot: {outcome: 'replayed', attemptId}});
    const other = ports({slot: {outcome: 'replayed', attemptId: 'attempt-other'}});

    await expect(runManufacturingQualificationAttempt(attemptId, matching))
      .resolves.toEqual({ok: true, outcome: 'replayed', attemptId});
    await expect(runManufacturingQualificationAttempt(attemptId, other))
      .resolves.toMatchObject({ok: false});
  });

  it.each(['denied', 'unavailable', 'conflict'] as const)('fails closed when slot consumption is %s', async (outcome) => {
    const injected = ports({slot: {outcome}});

    const result = await runManufacturingQualificationAttempt(attemptId, injected);

    expect(result).toMatchObject({ok: false});
    expect(injected.slotConsumer.consume).toHaveBeenCalledTimes(1);
  });

  it('fails closed when slot consumption throws', async () => {
    const injected = ports();
    injected.slotConsumer.consume.mockRejectedValue(new Error('slot unavailable'));

    const result = await runManufacturingQualificationAttempt(attemptId, injected);

    expect(result).toEqual({ok: false, reason: 'slot_unavailable'});
    expect(injected.slotConsumer.consume).toHaveBeenCalledTimes(1);
  });
});
