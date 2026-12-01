export type ModelComparisonMetrics = {
  frameMatches: boolean;
  topologyMatches: boolean;
  featureIdsMatch: boolean;
  maxBidirectionalDeviationMicrometers: number;
  boundsDeltaMicrometers: readonly [number, number, number];
  actualVolumeCubicMicrometers: number;
  referenceVolumeCubicMicrometers: number;
};

export type ModelComparisonVerdict =
  | {kind: 'pass'}
  | {kind: 'rejected'};

function ownDataValue(value: object, key: PropertyKey): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return descriptor !== undefined && Object.hasOwn(descriptor, 'value')
    ? descriptor.value
    : undefined;
}

function isSafeNonnegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function reject(): ModelComparisonVerdict {
  return {kind: 'rejected'};
}

export function evaluateModelComparisonVerdict(
  input: ModelComparisonMetrics,
): ModelComparisonVerdict {
  try {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) return reject();

    const frameMatches = ownDataValue(input, 'frameMatches');
    const topologyMatches = ownDataValue(input, 'topologyMatches');
    const featureIdsMatch = ownDataValue(input, 'featureIdsMatch');
    const maxDistance = ownDataValue(input, 'maxBidirectionalDeviationMicrometers');
    const bounds = ownDataValue(input, 'boundsDeltaMicrometers');
    const actualVolume = ownDataValue(input, 'actualVolumeCubicMicrometers');
    const referenceVolume = ownDataValue(input, 'referenceVolumeCubicMicrometers');

    if (
      frameMatches !== true
      || topologyMatches !== true
      || featureIdsMatch !== true
      || !isSafeNonnegativeInteger(maxDistance)
      || !Array.isArray(bounds)
      || ownDataValue(bounds, 'length') !== 3
      || !isSafeNonnegativeInteger(ownDataValue(bounds, 0))
      || !isSafeNonnegativeInteger(ownDataValue(bounds, 1))
      || !isSafeNonnegativeInteger(ownDataValue(bounds, 2))
      || !isSafeNonnegativeInteger(actualVolume)
      || actualVolume === 0
      || !isSafeNonnegativeInteger(referenceVolume)
      || referenceVolume === 0
    ) {
      return reject();
    }

    const boundsDeltas = [
      ownDataValue(bounds, 0),
      ownDataValue(bounds, 1),
      ownDataValue(bounds, 2),
    ] as number[];

    const volumeDifference = BigInt(actualVolume) >= BigInt(referenceVolume)
      ? BigInt(actualVolume) - BigInt(referenceVolume)
      : BigInt(referenceVolume) - BigInt(actualVolume);

    if (
      maxDistance > 10
      || boundsDeltas.some((delta) => delta > 10)
      || volumeDifference * BigInt(1_000) > BigInt(referenceVolume)
    ) {
      return reject();
    }

    return {kind: 'pass'};
  } catch {
    return reject();
  }
}
