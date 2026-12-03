import {describe, expect, it} from 'vitest';
import {validateManufacturingLineageRecord} from '../../packages/contracts/manufacturing-lineage-record';

const profileSnapshot = {
  schemaVersion: 1,
  modelVersionId: 'model-version-root-01',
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
} as const;

const rootPin = () => ({
  schemaVersion: 1,
  projectId: 'project-opaque-01',
  lineageId: 'lineage-opaque-01',
  rootModelVersionId: 'model-version-root-01',
  profileSnapshot: structuredClone(profileSnapshot),
  fitResult: {kind: 'scale', numerator: '2', denominator: '3'},
  fullRegenerationSlotId: 'full-regeneration-slot-opaque-01',
});

describe('manufacturing lineage root-pin record', () => {
  it('accepts a genesis pin bound to the exact profile snapshot and 4.3 fit result', () => {
    const result = validateManufacturingLineageRecord(rootPin());

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.problems.join(', '));
    expect(result.record).toEqual(rootPin());
    expect(result.record.rootModelVersionId).toBe(profileSnapshot.modelVersionId);
    expect(result.record.fitResult).toEqual({kind: 'scale', numerator: '2', denominator: '3'});
    expect(Object.isFrozen(result.record)).toBe(true);
    expect(Object.isFrozen(result.record.profileSnapshot)).toBe(true);
    expect(Object.isFrozen(result.record.profileSnapshot.buildVolumeMicrometers)).toBe(true);
    expect(Object.isFrozen(result.record.fitResult)).toBe(true);
    expect(Object.keys(result.record)).not.toContain('currentModelVersionId');
  });

  it('lets a successor retain the same root pin and full-regeneration slot', () => {
    const pin = rootPin();
    const successor = {modelVersionId: 'model-version-successor-02', rootPin: pin};
    const result = validateManufacturingLineageRecord(successor.rootPin);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.problems.join(', '));
    expect(successor.modelVersionId).not.toBe(result.record.rootModelVersionId);
    expect(result.record.rootModelVersionId).toBe('model-version-root-01');
    expect(result.record.fullRegenerationSlotId).toBe(pin.fullRegenerationSlotId);
  });

  it.each([
    ['missing project identity', (value: ReturnType<typeof rootPin>) => { delete (value as {projectId?: string}).projectId; }],
    ['extra current model identity', (value: ReturnType<typeof rootPin>) => { (value as Record<string, unknown>).currentModelVersionId = 'model-version-successor-02'; }],
    ['unsupported schema version', (value: ReturnType<typeof rootPin>) => { (value as {schemaVersion: number}).schemaVersion = 2; }],
    ['blank lineage identity', (value: ReturnType<typeof rootPin>) => { (value as {lineageId: string}).lineageId = '  '; }],
    ['root and snapshot model identity mismatch', (value: ReturnType<typeof rootPin>) => { (value as {rootModelVersionId: string}).rootModelVersionId = 'model-version-other'; }],
    ['invalid embedded profile snapshot', (value: ReturnType<typeof rootPin>) => { (value.profileSnapshot as {profileId: string}).profileId = ''; }],
    ['noncanonical numerator', (value: ReturnType<typeof rootPin>) => { (value.fitResult as {numerator: string}).numerator = '02'; }],
    ['noncanonical denominator', (value: ReturnType<typeof rootPin>) => { (value.fitResult as {denominator: string}).denominator = '03'; }],
    ['nonreduced ratio', (value: ReturnType<typeof rootPin>) => { value.fitResult = {kind: 'scale', numerator: '4', denominator: '6'}; }],
    ['scale above one to one', (value: ReturnType<typeof rootPin>) => { value.fitResult = {kind: 'scale', numerator: '4', denominator: '3'}; }],
    ['fit ratio beyond 4.3 safe-integer inputs', (value: ReturnType<typeof rootPin>) => { value.fitResult = {kind: 'scale', numerator: '9007199254740992', denominator: '9007199254740992'}; }],
    ['rejected fit result', (value: ReturnType<typeof rootPin>) => { value.fitResult = {kind: 'rejected', numerator: '', denominator: ''}; }],
    ['blank full-regeneration slot identity', (value: ReturnType<typeof rootPin>) => { (value as {fullRegenerationSlotId: string}).fullRegenerationSlotId = ''; }],
  ])('rejects %s', (_caseName, mutate) => {
    const invalid = rootPin();
    mutate(invalid);

    expect(validateManufacturingLineageRecord(invalid).ok).toBe(false);
  });

  it.each([
    ['missing field', (value: Record<string, unknown>) => { delete value.projectId; }],
    ['extra field', (value: Record<string, unknown>) => { value.currentModelVersionId = 'model-version-successor-02'; }],
  ])('rejects a root record with an %s', (_caseName, mutate) => {
    const invalid = rootPin() as unknown as Record<string, unknown>;
    mutate(invalid);

    expect(validateManufacturingLineageRecord(invalid).ok).toBe(false);
  });
});
