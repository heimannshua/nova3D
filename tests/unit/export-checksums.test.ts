import {createHash} from 'node:crypto';
import {describe, expect, it} from 'vitest';

import {buildExportChecksums} from '@/lib/manufacturing/export-checksums';
import type {ExportArchiveEntry} from '@/lib/manufacturing/export-archive';

describe('buildExportChecksums', () => {
  it('hashes the exact prepared bytes and emits sha256sum records with LF terminators', async () => {
    const records = await buildExportChecksums([
      {name: 'reports/hello.txt', bytes: new TextEncoder().encode('abc')},
      {name: 'binary.bin', bytes: new Uint8Array([0, 255, 1])},
    ]);

    expect(records).toBe(
      `${createHash('sha256').update(new Uint8Array([0, 255, 1])).digest('hex')}  binary.bin\n` +
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  reports/hello.txt\n',
    );
    expect(records.endsWith('\n')).toBe(true);
    expect(records).not.toContain('\r');
  });

  it('sorts by UTF-8 name bytes independent of input order', async () => {
    const entries: ExportArchiveEntry[] = [
      {name: '\u{10000}.bin', bytes: new Uint8Array([1])},
      {name: '\uE000.txt', bytes: new Uint8Array([2])},
      {name: 'a.txt', bytes: new Uint8Array([3])},
    ];

    const first = await buildExportChecksums(entries);
    const second = await buildExportChecksums([...entries].reverse());

    expect(first).toBe(second);
    expect(first.split('\n').filter(Boolean).map((line) => line.slice(66))).toEqual([
      'a.txt',
      '\uE000.txt',
      '\u{10000}.bin',
    ]);
  });

  it('rejects invalid collections, unsafe names, and duplicate names with fixed errors', async () => {
    await expect(buildExportChecksums(null as unknown as readonly ExportArchiveEntry[]))
      .rejects.toThrow(new TypeError('Checksum entries must be an array.'));
    await expect(buildExportChecksums([])).rejects.toThrow(new TypeError('Checksum entries must not be empty.'));

    for (const name of ['', '/absolute.txt', 'C:/absolute.txt', 'a\\b', 'a//b', './a', 'a/../b', 'a/']) {
      await expect(buildExportChecksums([{name, bytes: new Uint8Array()}]))
        .rejects.toThrow(new TypeError('Archive entry name is not a safe relative path.'));
    }
    await expect(buildExportChecksums([{name: '\uD800', bytes: new Uint8Array()}]))
      .rejects.toThrow(new TypeError('Archive entry names must be valid Unicode.'));

    const bytes = new Uint8Array();
    await expect(buildExportChecksums([{name: 'same.txt', bytes}, {name: 'same.txt', bytes}]))
      .rejects.toThrow(new TypeError('Archive entry names must be unique.'));
  });

  it('rejects control and ambiguous names before producing checksum records', async () => {
    const forgedRecord = `${'a'.repeat(64)}  other-name`;
    const invalidNames = [
      ['LF', 'line\nfeed.txt'],
      ['CR', 'carriage\rreturn.txt'],
      ['CRLF', 'windows\r\nline.txt'],
      ['NUL', 'nul\0byte.txt'],
      ['tab', 'tab\tname.txt'],
      ['C1 next-line', 'next\u0085line.txt'],
      ['line separator', 'line\u2028separator.txt'],
      ['paragraph separator', 'paragraph\u2029separator.txt'],
      ['forged checksum record', `safe.txt\n${forgedRecord}`],
      ['leading whitespace', ' leading.txt'],
      ['trailing whitespace', 'trailing.txt '],
      ['DEL', 'del\u007fname.txt'],
    ] as const;
    for (const [label, name] of invalidNames) {
      await expect(buildExportChecksums([{name, bytes: new Uint8Array([1])}]), label)
        .rejects.toThrow(new TypeError('Checksum entry name contains a control character or ambiguous whitespace.'));
    }

    for (let codePoint = 0; codePoint <= 0x1f; codePoint += 1) {
      const name = `before${String.fromCodePoint(codePoint)}after.txt`;
      await expect(buildExportChecksums([{name, bytes: new Uint8Array()}]), `C0 U+${codePoint.toString(16)}`)
        .rejects.toThrow(new TypeError('Checksum entry name contains a control character or ambiguous whitespace.'));
    }
    for (let codePoint = 0x80; codePoint <= 0x9f; codePoint += 1) {
      const name = `before${String.fromCodePoint(codePoint)}after.txt`;
      await expect(buildExportChecksums([{name, bytes: new Uint8Array()}]), `C1 U+${codePoint.toString(16)}`)
        .rejects.toThrow(new TypeError('Checksum entry name contains a control character or ambiguous whitespace.'));
    }
  });

  it('does not mutate the entry list, entries, or their byte arrays', async () => {
    const bytes = new Uint8Array([4, 5, 6]);
    const entry = {name: 'z.bin', bytes};
    const entries = [entry, {name: 'a.bin', bytes: new Uint8Array([7, 8])}];
    const originalEntries = [...entries];
    const originalBytes = entries.map(({bytes: value}) => value.slice());

    await buildExportChecksums(entries);

    expect(entries).toEqual(originalEntries);
    expect(entries.map(({bytes: value}) => value)).toEqual(originalBytes);
    expect(entries[0]).toBe(entry);
    expect(bytes).toEqual(new Uint8Array([4, 5, 6]));
  });
});
