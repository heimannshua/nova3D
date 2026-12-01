'use client';

import { useId } from 'react';

export type VisibleRevisionOption = {
  id: string;
  label: string;
};

type RevisionPairSelectorProps = {
  visibleRevisions: readonly VisibleRevisionOption[];
  leftRevisionId: string;
  rightRevisionId: string;
  onLeftRevisionChange: (revisionId: string) => void;
  onRightRevisionChange: (revisionId: string) => void;
};

export function emitVisibleRevisionSelection(
  visibleRevisions: readonly VisibleRevisionOption[],
  requestedId: string,
  onSelect: (revisionId: string) => void,
) {
  if (visibleRevisions.some(({ id }) => id === requestedId)) {
    onSelect(requestedId);
  }
}

export function RevisionPairSelector({
  visibleRevisions,
  leftRevisionId,
  rightRevisionId,
  onLeftRevisionChange,
  onRightRevisionChange,
}: RevisionPairSelectorProps) {
  const selectorId = useId();
  let unselectedValue = `__unselected-${selectorId}__`;

  while (visibleRevisions.some(({ id }) => id === unselectedValue)) {
    unselectedValue += '_';
  }

  const leftIsVisible = visibleRevisions.some(({ id }) => id === leftRevisionId);
  const rightIsVisible = visibleRevisions.some(({ id }) => id === rightRevisionId);
  const leftSelectId = `${selectorId}-left`;
  const rightSelectId = `${selectorId}-right`;

  return (
    <fieldset className="space-y-3">
      <legend className="font-medium">Revision pair</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label className="block text-sm" htmlFor={leftSelectId}>
            Left revision
          </label>
          <select
            className="w-full rounded-md border p-2"
            id={leftSelectId}
            onChange={(event) =>
              emitVisibleRevisionSelection(
                visibleRevisions,
                event.currentTarget.value,
                onLeftRevisionChange,
              )
            }
            value={leftIsVisible ? leftRevisionId : unselectedValue}
          >
            <option disabled value={unselectedValue}>
              Choose a revision
            </option>
            {visibleRevisions.map(({ id, label }) => (
              <option data-revision-id={id} key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label className="block text-sm" htmlFor={rightSelectId}>
            Right revision
          </label>
          <select
            className="w-full rounded-md border p-2"
            id={rightSelectId}
            onChange={(event) =>
              emitVisibleRevisionSelection(
                visibleRevisions,
                event.currentTarget.value,
                onRightRevisionChange,
              )
            }
            value={rightIsVisible ? rightRevisionId : unselectedValue}
          >
            <option disabled value={unselectedValue}>
              Choose a revision
            </option>
            {visibleRevisions.map(({ id, label }) => (
              <option data-revision-id={id} key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </fieldset>
  );
}
