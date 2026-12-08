import {describe, expect, it} from 'vitest';

import {serializeExportArchive, type ExportArchiveEntry} from '@/lib/manufacturing/export-archive';
import {buildExportChecksums} from '@/lib/manufacturing/export-checksums';
import {composeExportPackage} from '@/lib/manufacturing/export-package';

describe('composeExportPackage', () => {
  it('composes a deterministic archive and separate checksum text regardless of input order', async () => {
    const entries: ExportArchiveEntry[] = [
      {name: 'models/part.bin', bytes: new Uint8Array([0, 255, 4])},
      {name: 'reports/summary.txt', bytes: new TextEncoder().encode('ready')},
    ];

    const first = await composeExportPackage(entries);
    const second = await composeExportPackage([...entries].reverse());

    expect(first.archive).toEqual(serializeExportArchive(entries));
    expect(first.sha256Sums).toBe(await buildExportChecksums(entries));
    expect(second).toEqual(first);
    expect(Object.keys(first).sort()).toEqual(['archive', 'sha256Sums']);
  });

  it('uses one defensive snapshot before yielding to asynchronous checksum work', async () => {
    const entries = [
      {name: 'models/part.bin', bytes: new Uint8Array([1, 2, 3])},
      {name: 'reports/summary.txt', bytes: new TextEncoder().encode('before')},
    ];
    const snapshot = entries.map(({name, bytes}) => ({name, bytes: new Uint8Array(bytes)}));
    const expectedArchive = serializeExportArchive(snapshot);
    const expectedSums = await buildExportChecksums(snapshot);

    const resultPromise = composeExportPackage(entries);
    entries[0]!.bytes.fill(0xff);
    entries[0]!.name = 'changed/after-call.bin';
    entries.reverse();

    const result = await resultPromise;
    expect(result.archive).toEqual(expectedArchive);
    expect(result.sha256Sums).toBe(expectedSums);
  });

  it('rejects empty, malformed, duplicate, and unsafe prepared entries', async () => {
    await expect(composeExportPackage([])).rejects.toThrow();
    await expect(composeExportPackage(null as unknown as readonly ExportArchiveEntry[])).rejects.toThrow();
    await expect(composeExportPackage([{name: 'file.bin', bytes: 'not bytes'} as unknown as ExportArchiveEntry]))
      .rejects.toThrow();
    await expect(composeExportPackage([
      {name: 'same.txt', bytes: new Uint8Array([1])},
      {name: 'same.txt', bytes: new Uint8Array([2])},
    ])).rejects.toThrow();
    await expect(composeExportPackage([{name: 'folder/../secret.txt', bytes: new Uint8Array([1])}]))
      .rejects.toThrow();
  });

  it('rejects checksum line injection without returning a partial package', async () => {
    const forgedRecord = `${'a'.repeat(64)}  forged.txt`;
    const entries = [{name: `safe.txt\n${forgedRecord}`, bytes: new Uint8Array([7])}];

    await expect(composeExportPackage(entries)).rejects.toThrow();
  });
});
