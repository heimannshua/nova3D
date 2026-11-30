import {describe, expect, it} from 'vitest';
import {resolveComparisonOperands} from '@/lib/revisions/comparison-operands';

describe('resolveComparisonOperands', () => {
  it('returns visible operands in the requested order', () => {
    expect(
      resolveComparisonOperands(['version-a', 'version-b'], {
        leftId: 'version-b',
        rightId: 'version-a',
      }),
    ).toEqual({leftId: 'version-b', rightId: 'version-a'});
  });

  it('allows the same visible ID in both operand slots', () => {
    expect(
      resolveComparisonOperands(['version-a'], {
        leftId: 'version-a',
        rightId: 'version-a',
      }),
    ).toEqual({leftId: 'version-a', rightId: 'version-a'});
  });

  it.each([
    {
      label: 'an empty visible list',
      visibleIds: [],
      requested: {leftId: 'version-a', rightId: 'version-b'},
    },
    {
      label: 'an empty left ID',
      visibleIds: ['version-b'],
      requested: {leftId: '', rightId: 'version-b'},
    },
    {
      label: 'an empty right ID',
      visibleIds: ['version-a'],
      requested: {leftId: 'version-a', rightId: ''},
    },
    {
      label: 'a missing left ID',
      visibleIds: ['version-b'],
      requested: {leftId: 'version-a', rightId: 'version-b'},
    },
    {
      label: 'a foreign right ID',
      visibleIds: ['version-a'],
      requested: {leftId: 'version-a', rightId: 'version-b'},
    },
  ])('returns null for $label', ({visibleIds, requested}) => {
    expect(resolveComparisonOperands(visibleIds, requested)).toBeNull();
  });
});
