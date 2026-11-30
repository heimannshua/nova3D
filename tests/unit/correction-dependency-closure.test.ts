import {describe, expect, it} from 'vitest';
import {correctionDependencyClosure} from '@/lib/revisions/correction-dependency-closure';

describe('correctionDependencyClosure', () => {
  it('includes roots and every transitive dependent in deterministic order', () => {
    expect(correctionDependencyClosure({
      featureIds: ['finish', 'body', 'paint'],
      dependencies: [
        {prerequisiteId: 'body', dependentId: 'paint'},
        {prerequisiteId: 'paint', dependentId: 'finish'},
      ],
      roots: ['body'],
    })).toEqual({status: 'valid', featureIds: ['body', 'finish', 'paint']});
  });

  it('includes both branches once when they converge and excludes unrelated features', () => {
    expect(correctionDependencyClosure({
      featureIds: ['root', 'left', 'right', 'shared', 'unrelated'],
      dependencies: [
        {prerequisiteId: 'root', dependentId: 'left'},
        {prerequisiteId: 'root', dependentId: 'right'},
        {prerequisiteId: 'left', dependentId: 'shared'},
        {prerequisiteId: 'right', dependentId: 'shared'},
      ],
      roots: ['root'],
    })).toEqual({status: 'valid', featureIds: ['left', 'right', 'root', 'shared']});
  });

  it('deduplicates repeated roots and edges', () => {
    expect(correctionDependencyClosure({
      featureIds: ['root', 'child'],
      dependencies: [
        {prerequisiteId: 'root', dependentId: 'child'},
        {prerequisiteId: 'root', dependentId: 'child'},
      ],
      roots: ['root', 'root'],
    })).toEqual({status: 'valid', featureIds: ['child', 'root']});
  });

  it('rejects a root that is not in the feature set', () => {
    expect(correctionDependencyClosure({
      featureIds: ['known'],
      dependencies: [],
      roots: ['missing'],
    })).toEqual({status: 'invalid', reason: 'missing_root'});
  });

  it('rejects an edge with a missing endpoint', () => {
    expect(correctionDependencyClosure({
      featureIds: ['known'],
      dependencies: [{prerequisiteId: 'known', dependentId: 'missing'}],
      roots: ['known'],
    })).toEqual({status: 'invalid', reason: 'missing_node'});
  });

  it('rejects cycles, including cycles outside the selected closure', () => {
    expect(correctionDependencyClosure({
      featureIds: ['root', 'a', 'b'],
      dependencies: [
        {prerequisiteId: 'a', dependentId: 'b'},
        {prerequisiteId: 'b', dependentId: 'a'},
      ],
      roots: ['root'],
    })).toEqual({status: 'invalid', reason: 'cycle'});
  });
});
