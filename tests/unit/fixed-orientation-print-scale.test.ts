import {describe, expect, it} from 'vitest';
import fixtureData from '../fixtures/story-4.3-print-frame-rational.json' with {type: 'json'};
import {fixedOrientationPrintScale} from '../../lib/cad/fixed-orientation-print-scale';

type FixtureCase = {
  id: string;
  input: {
    alreadyOrientedExtentMicrometers: number[];
    cubeEdgeMicrometers: number;
  };
  expected:
    | {kind: 'scale'; numerator: string; denominator: string}
    | {kind: 'rejected'};
};

const fixture = fixtureData as unknown as {defaultMarginMicrometersPerSide: number; cases: FixtureCase[]};

describe('fixed orientation print scale', () => {
  it.each(fixture.cases)('matches the fixture case $id', ({input, expected}) => {
    expect(fixedOrientationPrintScale({
      ...input,
      marginMicrometersPerSide: fixture.defaultMarginMicrometersPerSide,
    })).toEqual(expected);
  });

  it.each([0, 1, 2])('uses the largest extent on axis %i', (largestAxis) => {
    const extents: [number, number, number] = [50_000, 70_000, 90_000];
    extents[largestAxis] = 150_000;

    expect(fixedOrientationPrintScale({
      alreadyOrientedExtentMicrometers: extents,
      cubeEdgeMicrometers: 102_000,
      marginMicrometersPerSide: 1_000,
    })).toEqual({kind: 'scale', numerator: '2', denominator: '3'});
  });

  it.each([
    {alreadyOrientedExtentMicrometers: [1, 2] as number[], cubeEdgeMicrometers: 102_000, marginMicrometersPerSide: 1_000},
    {alreadyOrientedExtentMicrometers: [1, , 3] as number[], cubeEdgeMicrometers: 102_000, marginMicrometersPerSide: 1_000},
    {alreadyOrientedExtentMicrometers: [1, 2, 3] as number[], cubeEdgeMicrometers: 0, marginMicrometersPerSide: 1_000},
    {alreadyOrientedExtentMicrometers: [1, 2, 3] as number[], cubeEdgeMicrometers: 102_000, marginMicrometersPerSide: 0},
    {alreadyOrientedExtentMicrometers: [1, 2, 3] as number[], cubeEdgeMicrometers: 102_000, marginMicrometersPerSide: 1.5},
  ])('rejects malformed or nonpositive geometry: $cubeEdgeMicrometers edge', (input) => {
    expect(fixedOrientationPrintScale(input)).toEqual({kind: 'rejected'});
  });

  it('rejects a missing geometry object', () => {
    expect(fixedOrientationPrintScale(null as never)).toEqual({kind: 'rejected'});
  });
});
