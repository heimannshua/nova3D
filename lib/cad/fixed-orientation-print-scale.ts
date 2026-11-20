export type FixedOrientationPrintScaleResult =
  | {kind: 'scale'; numerator: string; denominator: string}
  | {kind: 'rejected'};

export type FixedOrientationPrintScaleInput = {
  alreadyOrientedExtentMicrometers: readonly number[];
  cubeEdgeMicrometers: number;
  marginMicrometersPerSide: number;
};

function isPositiveSafeInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function greatestCommonDivisor(left: bigint, right: bigint): bigint {
  while (right !== BigInt(0)) {
    [left, right] = [right, left % right];
  }
  return left;
}

export function fixedOrientationPrintScale(
  input: FixedOrientationPrintScaleInput,
): FixedOrientationPrintScaleResult {
  if (typeof input !== 'object' || input === null) return {kind: 'rejected'};

  const {alreadyOrientedExtentMicrometers, cubeEdgeMicrometers, marginMicrometersPerSide} = input;
  if (
    !Array.isArray(alreadyOrientedExtentMicrometers)
    || alreadyOrientedExtentMicrometers.length !== 3
    || !Object.hasOwn(alreadyOrientedExtentMicrometers, 0)
    || !Object.hasOwn(alreadyOrientedExtentMicrometers, 1)
    || !Object.hasOwn(alreadyOrientedExtentMicrometers, 2)
    || !alreadyOrientedExtentMicrometers.every(isPositiveSafeInteger)
    || !isPositiveSafeInteger(cubeEdgeMicrometers)
    || !isPositiveSafeInteger(marginMicrometersPerSide)
  ) {
    return {kind: 'rejected'};
  }

  const interior = BigInt(cubeEdgeMicrometers) - BigInt(2) * BigInt(marginMicrometersPerSide);
  if (interior <= BigInt(0)) return {kind: 'rejected'};

  const largestExtent = BigInt(Math.max(...alreadyOrientedExtentMicrometers));
  if (interior >= largestExtent) {
    return {kind: 'scale', numerator: '1', denominator: '1'};
  }

  const divisor = greatestCommonDivisor(interior, largestExtent);
  return {
    kind: 'scale',
    numerator: String(interior / divisor),
    denominator: String(largestExtent / divisor),
  };
}
