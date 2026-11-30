export function orderExportArchiveEntries<
  T extends { readonly archivePath: string },
>(entries: readonly T[]): readonly T[] | null {
  const seenPaths = new Set<string>();

  for (const { archivePath } of entries) {
    if (archivePath.length === 0 || seenPaths.has(archivePath)) {
      return null;
    }

    seenPaths.add(archivePath);
  }

  return [...entries].sort((left, right) => {
    if (left.archivePath < right.archivePath) {
      return -1;
    }

    if (left.archivePath > right.archivePath) {
      return 1;
    }

    return 0;
  });
}
