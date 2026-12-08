import {describe, expect, it, vi} from 'vitest';
import {createQualificationContextResolver} from '../../lib/manufacturing/qualification-context-resolver';

const profileSnapshot = () => ({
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
});

const context = () => ({
  schemaVersion: 1,
  projectId: 'project-opaque-01',
  lineage: {
    schemaVersion: 1,
    projectId: 'project-opaque-01',
    lineageId: 'lineage-opaque-01',
    rootModelVersionId: 'model-root-01',
    profileSnapshot: profileSnapshot(),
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

const request = () => ({
  projectId: 'project-opaque-01',
  lineageId: 'lineage-opaque-01',
  rootModelVersionId: 'model-root-01',
});

function resolverFor(sourceResult: unknown = context()) {
  const load = vi.fn(async (_lookup: unknown) => sourceResult);
  const consume = vi.fn();
  const source = {load, consume};
  return {resolver: createQualificationContextResolver(source), load, consume};
}

describe('trusted qualification context resolver', () => {
  it('resolves an exact immutable context using only opaque lookup identities', async () => {
    const {resolver, load, consume} = resolverFor();

    const result = await resolver.resolve(request());

    expect(result.outcome).toBe('resolved');
    if (result.outcome !== 'resolved') throw new Error('expected resolved context');
    expect(result.context.lineage.rootModelVersionId).toBe('model-root-01');
    expect(Object.isFrozen(result.context)).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith(request());
    expect(Object.keys(load.mock.calls[0][0] as object).sort()).toEqual([
      'lineageId',
      'projectId',
      'rootModelVersionId',
    ]);
    expect(Object.isFrozen(load.mock.calls[0][0])).toBe(true);
    expect(consume).not.toHaveBeenCalled();
  });

  it.each([
    ['project', (value: ReturnType<typeof context>) => { value.projectId = 'project-other'; }],
    ['lineage', (value: ReturnType<typeof context>) => { value.lineage.lineageId = 'lineage-other'; }],
    ['model', (value: ReturnType<typeof context>) => { value.lineage.rootModelVersionId = 'model-other'; }],
    ['profile', (value: ReturnType<typeof context>) => { value.lineage.profileSnapshot.profileRevisionId = 'profile-old'; }],
    ['manifest', (value: ReturnType<typeof context>) => { value.manifest.manifestDigest = 'c'.repeat(64); }],
    ['bounds', (value: ReturnType<typeof context>) => { value.bounds.modelVersionId = 'model-other'; }],
    ['fit', (value: ReturnType<typeof context>) => { value.fitResult.numerator = '1'; }],
    ['approval', (value: ReturnType<typeof context>) => { value.approval.profileId = 'profile-other'; }],
    ['validation', (value: ReturnType<typeof context>) => { value.validation.checks[0].status = 'warning'; }],
    ['stale validation identity', (value: ReturnType<typeof context>) => { value.validation.identity.profileRevisionId = 'profile-revision-old'; }],
    ['slot', (value: ReturnType<typeof context>) => { value.slot.slotId = 'slot-other'; }],
  ])('denies a context with mismatched %s identity or state', async (_label, mutate) => {
    const invalid = context();
    mutate(invalid);
    const {resolver} = resolverFor(invalid);

    const result = await resolver.resolve(request());

    expect(result).toEqual({outcome: 'denied'});
  });

  it('denies a returned context with unknown fields without exposing row data', async () => {
    const invalid = {...context(), secret: 'private-row-data'};
    const {resolver} = resolverFor(invalid);

    const result = await resolver.resolve(request());

    expect(result).toEqual({outcome: 'denied'});
    expect(result).not.toHaveProperty('context');
    expect(JSON.stringify(result)).not.toContain('private-row-data');
  });

  it('returns unavailable when no source is injected', async () => {
    const resolver = createQualificationContextResolver(undefined);

    await expect(resolver.resolve(request())).resolves.toEqual({outcome: 'unavailable'});
  });

  it('returns unavailable when the trusted source has no context', async () => {
    const {resolver} = resolverFor(null);

    await expect(resolver.resolve(request())).resolves.toEqual({outcome: 'unavailable'});
  });

  it('returns unavailable when the trusted source throws', async () => {
    const {resolver, load} = resolverFor();
    load.mockRejectedValue(new Error('private source detail'));

    await expect(resolver.resolve(request())).resolves.toEqual({outcome: 'unavailable'});
  });

  it.each([
    ['unknown authority field', {...request(), approved: true}],
    ['caller-supplied context', {...request(), context: context()}],
  ])('rejects request with %s before calling the source', async (_label, input) => {
    const {resolver, load} = resolverFor();

    const result = await resolver.resolve(input);

    expect(result).toEqual({outcome: 'denied'});
    expect(load).not.toHaveBeenCalled();
  });

  it('rejects invalid identifiers and accessor-backed requests without reading extra data', async () => {
    const {resolver, load} = resolverFor();
    const accessorRequest = request();
    Object.defineProperty(accessorRequest, 'projectId', {
      enumerable: true,
      get: () => { throw new Error('private request detail'); },
    });

    await expect(resolver.resolve({...request(), lineageId: ' lineage-opaque-01 '}))
      .resolves.toEqual({outcome: 'denied'});
    await expect(resolver.resolve(accessorRequest)).resolves.toEqual({outcome: 'denied'});
    expect(load).not.toHaveBeenCalled();
  });

  it.each([
    ['project', {...request(), projectId: 'project-other'}],
    ['lineage', {...request(), lineageId: 'lineage-other'}],
    ['root model', {...request(), rootModelVersionId: 'model-other'}],
  ])('denies a valid context that differs from requested %s identity', async (_label, input) => {
    const {resolver} = resolverFor();

    await expect(resolver.resolve(input)).resolves.toEqual({outcome: 'denied'});
  });
});
