import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import {
  emitVisibleRevisionSelection,
  RevisionPairSelector,
} from '@/components/models/revision-pair-selector';

const visibleRevisions = [
  { id: 'opaque-rev-older', label: 'Earlier revision' },
  { id: 'opaque-rev-newer', label: 'Current revision' },
] as const;

const selectorProps = {
  visibleRevisions,
  leftRevisionId: 'opaque-rev-older',
  rightRevisionId: 'opaque-rev-newer',
  onLeftRevisionChange: vi.fn(),
  onRightRevisionChange: vi.fn(),
} satisfies Parameters<typeof RevisionPairSelector>[0];

describe('RevisionPairSelector', () => {
  it('renders only the caller supplied revisions in their supplied order', () => {
    const markup = renderToStaticMarkup(<RevisionPairSelector {...selectorProps} />);
    const renderedIdsBySelector = Array.from(
      markup.matchAll(/<select\b[^>]*>([\s\S]*?)<\/select>/g),
      ([, selectorMarkup]) =>
        Array.from(
          selectorMarkup.matchAll(/<option\b(?=[^>]*data-revision-id="([^"]+)")[^>]*>/g),
          (match) => match[1],
        ),
    );

    expect(renderedIdsBySelector).toEqual([
      visibleRevisions.map(({ id }) => id),
      visibleRevisions.map(({ id }) => id),
    ]);
    expect(markup).toContain('Earlier revision');
    expect(markup).toContain('Current revision');
  });

  it('fails closed when a current selection is outside the visible set', () => {
    const markup = renderToStaticMarkup(
      <RevisionPairSelector {...selectorProps} leftRevisionId="unknown-revision" />,
    );
    const selects = Array.from(markup.matchAll(/<select\b[^>]*>([\s\S]*?)<\/select>/g));

    expect(selects).toHaveLength(2);
    expect(selects[0][1]).toContain('selected=""');
    expect(selects[0][1]).not.toMatch(/<option\b(?=[^>]*data-revision-id)(?=[^>]*selected=)/);
    expect(selects[1][1]).toMatch(/<option\b(?=[^>]*data-revision-id)(?=[^>]*selected=)/);
  });

  it('preserves the same supplied revision as both operands', () => {
    const markup = renderToStaticMarkup(
      <RevisionPairSelector
        {...selectorProps}
        leftRevisionId="opaque-rev-older"
        rightRevisionId="opaque-rev-older"
      />,
    );
    const selectedIds = Array.from(
      markup.matchAll(/<option\b(?=[^>]*data-revision-id="([^"]+)")(?=[^>]*selected=)[^>]*>/g),
      (match) => match[1],
    );

    expect(selectedIds).toEqual(['opaque-rev-older', 'opaque-rev-older']);
  });

  it('associates accessible labels with unique select ids', () => {
    const markup = renderToStaticMarkup(
      <>
        <RevisionPairSelector {...selectorProps} />
        <RevisionPairSelector {...selectorProps} />
      </>,
    );
    const labelIds = Array.from(markup.matchAll(/<label\b[^>]*for="([^"]+)"/g), (match) => match[1]);
    const selectIds = Array.from(markup.matchAll(/<select\b[^>]*id="([^"]+)"/g), (match) => match[1]);

    expect(labelIds).toHaveLength(4);
    expect(selectIds).toHaveLength(4);
    expect(new Set(selectIds).size).toBe(4);
    expect(labelIds).toEqual(selectIds);
  });

  it('emits a selection only when the opaque id is in the supplied visible set', () => {
    const onSelect = vi.fn();

    emitVisibleRevisionSelection(visibleRevisions, 'opaque-rev-newer', onSelect);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('opaque-rev-newer');

    onSelect.mockClear();
    emitVisibleRevisionSelection(visibleRevisions, 'unknown-revision', onSelect);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
