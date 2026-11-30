export function isEligibleRestoreSource(source: {
  tombstoned: boolean;
  manifestVerified: boolean;
}): boolean {
  return source.manifestVerified && !source.tombstoned;
}
