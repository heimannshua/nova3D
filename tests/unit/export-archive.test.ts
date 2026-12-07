import {createHash} from 'node:crypto';
import {describe, expect, it, vi} from 'vitest';

import {serializeExportArchive} from '@/lib/manufacturing/export-archive';

type LocalEntry = {
  name: string;
  bytes: Uint8Array;
  crc32: number;
  flags: number;
  method: number;
  dosTime: number;
  dosDate: number;
};

function readLocalEntries(archive: Uint8Array): LocalEntry[] {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const decoder = new TextDecoder('utf-8', {fatal: true});
  const entries: LocalEntry[] = [];
  let offset = 0;

  while (offset + 4 <= archive.byteLength && view.getUint32(offset, true) === 0x04034b50) {
    const flags = view.getUint16(offset + 6, true);
    const method = view.getUint16(offset + 8, true);
    const dosTime = view.getUint16(offset + 10, true);
    const dosDate = view.getUint16(offset + 12, true);
    const crc32 = view.getUint32(offset + 14, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const uncompressedSize = view.getUint32(offset + 22, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const dataEnd = dataStart + compressedSize;

    expect(compressedSize).toBe(uncompressedSize);
    expect(extraLength).toBe(0);
    entries.push({
      name: decoder.decode(archive.subarray(nameStart, nameStart + nameLength)),
      bytes: archive.slice(dataStart, dataEnd),
      crc32,
      flags,
      method,
      dosTime,
      dosDate,
    });
    offset = dataEnd;
  }

  return entries;
}

describe('serializeExportArchive', () => {
  it('serializes deterministic bytes with UTF-8 ordering, fixed metadata, CRC, and original payloads', () => {
    const archive = serializeExportArchive([
      {name: '\u{10000}.bin', bytes: new Uint8Array([0, 255, 1])},
      {name: '\uE000.txt', bytes: new TextEncoder().encode('123456789')},
    ]);
    const repeated = serializeExportArchive([
      {name: '\uE000.txt', bytes: new TextEncoder().encode('123456789')},
      {name: '\u{10000}.bin', bytes: new Uint8Array([0, 255, 1])},
    ]);
    const entries = readLocalEntries(archive);

    expect(repeated).toEqual(archive);
    expect(createHash('sha256').update(archive).digest('hex')).toBe(
      'f74d394c91bbd4a343b6feac7550c81c229b907236495bb228b2ba657c1415cc',
    );
    expect(entries.map(({name}) => name)).toEqual(['\uE000.txt', '\u{10000}.bin']);
    expect(entries[0]).toMatchObject({
      crc32: 0xcbf43926,
      flags: 0x0800,
      method: 0,
      dosTime: 0,
      dosDate: 33,
    });
    expect(entries[0]?.bytes).toEqual(new TextEncoder().encode('123456789'));
    expect(entries[1]?.bytes).toEqual(new Uint8Array([0, 255, 1]));

    const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
    const endRecordOffset = archive.byteLength - 22;
    expect(view.getUint32(endRecordOffset, true)).toBe(0x06054b50);
    expect(view.getUint16(endRecordOffset + 8, true)).toBe(2);
    expect(view.getUint16(endRecordOffset + 10, true)).toBe(2);
    expect(view.getUint16(endRecordOffset + 20, true)).toBe(0);

    let centralOffset = view.getUint32(endRecordOffset + 16, true);
    for (const name of ['\uE000.txt', '\u{10000}.bin']) {
      expect(view.getUint32(centralOffset, true)).toBe(0x02014b50);
      const nameLength = view.getUint16(centralOffset + 28, true);
      expect(view.getUint16(centralOffset + 30, true)).toBe(0);
      expect(view.getUint16(centralOffset + 32, true)).toBe(0);
      expect(new TextDecoder().decode(archive.subarray(centralOffset + 46, centralOffset + 46 + nameLength)))
        .toBe(name);
      centralOffset += 46 + nameLength;
    }
    expect(centralOffset).toBe(endRecordOffset);
  });

  it('rejects duplicate and unsafe archive paths', () => {
    const bytes = new Uint8Array();
    for (const name of ['', '/absolute.txt', 'C:/absolute.txt', 'a\\b', 'a//b', './a', 'a/../b', 'a/', 'a\0b']) {
      expect(() => serializeExportArchive([{name, bytes}])).toThrow();
    }
    expect(() => serializeExportArchive([{name: 'same.txt', bytes}, {name: 'same.txt', bytes}])).toThrow();
    expect(() => serializeExportArchive([{name: '\uD800', bytes}])).toThrow();
    expect(() => serializeExportArchive([{name: 'é'.repeat(32768), bytes}])).toThrow();
  });

  it('accepts a 65535-byte entry name and rejects a 65536-byte UTF-8 name', () => {
    const bytes = new Uint8Array();
    expect(() => serializeExportArchive([{name: 'a'.repeat(65535), bytes}])).not.toThrow();
    expect(() => serializeExportArchive([{name: 'é'.repeat(32768), bytes}])).toThrow(RangeError);
  });

  it('rejects oversized slash-heavy names before splitting or UTF-8 encoding', () => {
    let splitCalls = 0;
    const slashHeavyNameProbe = new String('a/'.repeat(32768) + 'a');
    Object.defineProperty(slashHeavyNameProbe, 'split', {
      value: (separator: string, limit?: number) => {
        splitCalls += 1;
        return slashHeavyNameProbe.toString().split(separator, limit);
      },
    });
    const encodeSpy = vi.spyOn(TextEncoder.prototype, 'encode');
    const slashHeavyName = slashHeavyNameProbe as unknown as string;

    try {
      expect(() => serializeExportArchive([{name: slashHeavyName, bytes: new Uint8Array()}])).toThrow(RangeError);
      expect(splitCalls).toBe(0);
      expect(encodeSpy).not.toHaveBeenCalled();
    } finally {
      encodeSpy.mockRestore();
    }
  });

  it('rejects ZIP32 entry-count and offset overflow', () => {
    const bytes = new Uint8Array();
    expect(() => serializeExportArchive(Array.from({length: 65536}, (_, index) => ({name: `e${index}`, bytes}))))
      .toThrow();

    const oversized = new Uint8Array();
    Object.defineProperty(oversized, 'byteLength', {value: 0x1_0000_0000});
    expect(() => serializeExportArchive([{name: 'large.bin', bytes: oversized}])).toThrow();

    const overflowingOffset = new Uint8Array();
    Object.defineProperty(overflowingOffset, 'byteLength', {value: 0xffffffff});
    expect(() => serializeExportArchive([{name: 'offset.bin', bytes: overflowingOffset}])).toThrow();
  });
});
