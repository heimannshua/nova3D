import {buildExportChecksums} from './export-checksums';
import {serializeExportArchive, type ExportArchiveEntry} from './export-archive';

export type ExportPackage = {
  readonly archive: Uint8Array;
  readonly sha256Sums: string;
};

/**
 * Compose the deterministic ZIP and its companion checksums from one defensive
 * snapshot of caller-prepared entries.
 */
export async function composeExportPackage(
  entries: readonly ExportArchiveEntry[],
): Promise<ExportPackage> {
  if (!Array.isArray(entries)) {
    throw new TypeError('Export package entries must be an array.');
  }
  if (entries.length === 0) {
    throw new TypeError('Export package entries must not be empty.');
  }

  const snapshot: ExportArchiveEntry[] = [];
  const entryCount = entries.length;
  for (let index = 0; index < entryCount; index += 1) {
    const entry: unknown = entries[index];
    if (typeof entry !== 'object' || entry === null) {
      throw new TypeError('Export package entries must be prepared archive entries.');
    }

    const candidate = entry as {readonly name?: unknown; readonly bytes?: unknown};
    const name = candidate.name;
    const bytes = candidate.bytes;
    if (typeof name !== 'string') {
      throw new TypeError('Export package entry names must be strings.');
    }
    if (!(bytes instanceof Uint8Array)) {
      throw new TypeError('Export package entry bytes must be a Uint8Array.');
    }

    snapshot.push({name, bytes: new Uint8Array(bytes)});
  }

  const archive = serializeExportArchive(snapshot);
  const sha256Sums = await buildExportChecksums(snapshot);
  return {archive, sha256Sums};
}
