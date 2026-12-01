import {describe, expect, it} from 'vitest';
import {evaluateModelComparisonVerdict} from '../../lib/cad/model-comparison-verdict';

const validMetrics = {
  frameMatches: true,
  topologyMatches: true,
  featureIdsMatch: true,
  maxBidirectionalDeviationMicrometers: 10,
  boundsDeltaMicrometers: [10, 0, 0] as const,
  actualVolumeCubicMicrometers: 10_010,
  referenceVolumeCubicMicrometers: 10_000,
};

describe('evaluateModelComparisonVerdict', () => {
  it('passes when all fixed-frame metrics are within the inclusive thresholds', () => {
    expect(evaluateModelComparisonVerdict(validMetrics)).toEqual({kind: 'pass'});
  });

  it.each([0, 1, 2])('accepts a 10 micrometer bounds delta on axis %i', (axis) => {
    const boundsDeltaMicrometers: [number, number, number] = [0, 0, 0];
    boundsDeltaMicrometers[axis] = 10;

    expect(evaluateModelComparisonVerdict({...validMetrics, boundsDeltaMicrometers})).toEqual({kind: 'pass'});
  });

  it.each([
    ['bidirectional distance', {maxBidirectionalDeviationMicrometers: 11}],
    ['first bounds axis', {boundsDeltaMicrometers: [11, 0, 0]}],
    ['second bounds axis', {boundsDeltaMicrometers: [0, 11, 0]}],
    ['third bounds axis', {boundsDeltaMicrometers: [0, 0, 11]}],
    ['volume error', {actualVolumeCubicMicrometers: 10_011}],
  ] as const)('rejects metrics just beyond the %s threshold', (_label, override) => {
    expect(evaluateModelComparisonVerdict({...validMetrics, ...override})).toEqual({kind: 'rejected'});
  });

  it.each([
    ['frame', {frameMatches: false}],
    ['topology', {topologyMatches: false}],
    ['semantic feature identity', {featureIdsMatch: false}],
  ] as const)('rejects a %s mismatch', (_label, override) => {
    expect(evaluateModelComparisonVerdict({...validMetrics, ...override})).toEqual({kind: 'rejected'});
  });

  it.each([
    ['negative distance', {maxBidirectionalDeviationMicrometers: -1}],
    ['fractional distance', {maxBidirectionalDeviationMicrometers: 1.5}],
    ['non-finite distance', {maxBidirectionalDeviationMicrometers: Number.NaN}],
    ['wrong bounds length', {boundsDeltaMicrometers: [1, 2]}],
    ['negative bounds delta', {boundsDeltaMicrometers: [0, -1, 0]}],
    ['fractional bounds delta', {boundsDeltaMicrometers: [0, 1.5, 0]}],
    ['negative actual volume', {actualVolumeCubicMicrometers: -1}],
    ['fractional actual volume', {actualVolumeCubicMicrometers: 1.5}],
    ['zero reference volume', {referenceVolumeCubicMicrometers: 0}],
    ['negative reference volume', {referenceVolumeCubicMicrometers: -1}],
  ] as const)('rejects malformed or invalid %s', (_label, override) => {
    expect(evaluateModelComparisonVerdict({...validMetrics, ...override} as never)).toEqual({kind: 'rejected'});
  });

  it('compares large integer volume ratios exactly at the 0.1% boundary', () => {
    expect(evaluateModelComparisonVerdict({
      ...validMetrics,
      maxBidirectionalDeviationMicrometers: 0,
      boundsDeltaMicrometers: [0, 0, 0],
      referenceVolumeCubicMicrometers: 8_000_000_000_000_000,
      actualVolumeCubicMicrometers: 8_008_000_000_000_000,
    })).toEqual({kind: 'pass'});
  });

  it('rejects a missing metrics object', () => {
    expect(evaluateModelComparisonVerdict(null as never)).toEqual({kind: 'rejected'});
  });
});
