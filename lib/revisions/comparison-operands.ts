export function resolveComparisonOperands(
  visibleIds: readonly string[],
  requested: {leftId: string; rightId: string},
): {leftId: string; rightId: string} | null {
  if (
    requested.leftId.length === 0 ||
    requested.rightId.length === 0 ||
    !visibleIds.includes(requested.leftId) ||
    !visibleIds.includes(requested.rightId)
  ) {
    return null;
  }

  return {leftId: requested.leftId, rightId: requested.rightId};
}
