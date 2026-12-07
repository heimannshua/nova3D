import {describe, expect, it} from 'vitest';
import {validateManufacturingQualificationAuthorityContext} from '../../packages/contracts/manufacturing-qualification-authority';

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

const lineage = () => ({
  schemaVersion: 1,
  projectId: 'project-opaque-01',
  lineageId: 'lineage-opaque-01',
  rootModelVersionId: 'model-root-01',
  profileSnapshot: profileSnapshot(),
  fitResult: {kind: 'scale', numerator: '2', denominator: '3'},
  fullRegenerationSlotId: 'slot-opaque-01',
});

const context = () => ({
  schemaVersion: 1,
  projectId: 'project-opaque-01',
  lineage: lineage(),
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

describe('manufacturing qualification authority context', () => {
  it('accepts and freezes a complete exact v1 context without granting authority', () => {
    const result = validateManufacturingQualificationAuthorityContext(context());

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.problems.join(', '));
    expect(result.context.lineage.rootModelVersionId).toBe('model-root-01');
    expect(result.context.lineage.fitResult).toEqual({kind: 'scale', numerator: '2', denominator: '3'});
    expect(result.context.approval.digest).toBe('approval-digest-01');
    expect(Object.isFrozen(result.context)).toBe(true);
    expect(Object.isFrozen(result.context.lineage.profileSnapshot.buildVolumeMicrometers)).toBe(true);
    expect(Object.isFrozen(result.context.bounds.bounds.x.max)).toBe(true);
    expect(Object.isFrozen(result.context.validation.checks[0])).toBe(true);
    expect(Object.isFrozen(result.context.slot)).toBe(true);
  });

  it.each([
    ['missing top-level field', (value: Record<string, unknown>) => { delete value.approval; }],
    ['extra top-level field', (value: Record<string, unknown>) => { value.authorized = true; }],
    ['unsupported schema version', (value: Record<string, unknown>) => { value.schemaVersion = 2; }],
    ['project differs from lineage', (value: ReturnType<typeof context>) => { value.projectId = 'project-other'; }],
    ['root model differs from stored bounds', (value: ReturnType<typeof context>) => { value.bounds.modelVersionId = 'model-other'; }],
    ['manifest differs from stored bounds', (value: ReturnType<typeof context>) => { value.manifest.manifestId = 'manifest-other'; }],
    ['manifest digest differs from profile snapshot', (value: ReturnType<typeof context>) => { value.manifest.manifestDigest = 'c'.repeat(64); }],
    ['fit references a different model', (value: ReturnType<typeof context>) => { value.fitResult.modelVersionId = 'model-other'; }],
    ['fit ratio differs from pinned lineage fit', (value: ReturnType<typeof context>) => { value.fitResult.numerator = '1'; }],
    ['approval differs from the exact profile revision', (value: ReturnType<typeof context>) => { value.approval.profileRevisionId = 'profile-revision-old'; }],
    ['validation differs from the approved model', (value: ReturnType<typeof context>) => { value.validation.identity.modelVersionId = 'model-other'; }],
    ['validation accessors are rejected as untrusted input', (value: ReturnType<typeof context>) => {
      Object.defineProperty(value.validation.identity, 'modelVersionId', {
        configurable: true,
        enumerable: true,
        get: () => { throw new Error('validation accessor must not be evaluated'); },
      });
    }],
    ['slot is for a different lineage', (value: ReturnType<typeof context>) => { value.slot.lineageId = 'lineage-other'; }],
    ['slot differs from the pinned one-use slot', (value: ReturnType<typeof context>) => { value.slot.slotId = 'slot-other'; }],
    ['warning validation is not current passing evidence', (value: ReturnType<typeof context>) => { value.validation.checks[0].status = 'warning'; }],
    ['fit result cannot exceed one-to-one', (value: ReturnType<typeof context>) => { value.lineage.fitResult = {kind: 'scale', numerator: '4', denominator: '3'}; }],
  ])('rejects %s', (_caseName, mutate) => {
    const invalid = context();
    mutate(invalid as never);

    expect(validateManufacturingQualificationAuthorityContext(invalid).ok).toBe(false);
  });

  it('rejects an oversized rational before parsing it', () => {
    const invalid = context();
    invalid.bounds.bounds.x.max.numerator = '9'.repeat(129);

    expect(validateManufacturingQualificationAuthorityContext(invalid).ok).toBe(false);
  });
});
