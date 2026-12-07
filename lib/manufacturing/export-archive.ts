export type ExportArchiveEntry = {
  readonly name: string;
  readonly bytes: Uint8Array;
};

type PreparedEntry = {
  readonly nameBytes: Uint8Array;
  readonly bytes: Uint8Array;
  readonly checksum: number;
  readonly localOffset: number;
};

const MAX_ZIP32_VALUE = 0xffffffff;
const MAX_ZIP_ENTRIES = 0xffff;
const UTF8_FLAG = 0x0800;
const LOCAL_FILE_HEADER_SIZE = 30;
const CENTRAL_DIRECTORY_HEADER_SIZE = 46;
const END_OF_CENTRAL_DIRECTORY_SIZE = 22;

const CRC32_TABLE = new Uint32Array(256);
for (let index = 0; index < CRC32_TABLE.length; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = (value & 1) === 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  }
  CRC32_TABLE[index] = value >>> 0;
}

function crc32(bytes: Uint8Array): number {
  let checksum = 0xffffffff;
  for (const byte of bytes) {
    checksum = CRC32_TABLE[(checksum ^ byte) & 0xff]! ^ (checksum >>> 8);
  }
  return (checksum ^ 0xffffffff) >>> 0;
}

function isWellFormedUnicode(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const codeUnit = value.charCodeAt(index);
    if (codeUnit >= 0xd800 && codeUnit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        return false;
      }
      index += 1;
    } else if (codeUnit >= 0xdc00 && codeUnit <= 0xdfff) {
      return false;
    }
  }
  return true;
}

function validateName(name: string): Uint8Array {
  if (name.length > 0xffff) {
    throw new RangeError('Archive entry name exceeds the ZIP32 name limit.');
  }

  if (!isWellFormedUnicode(name)) {
    throw new TypeError('Archive entry names must be valid Unicode.');
  }

  if (
    name.length === 0 ||
    name.startsWith('/') ||
    /^[a-zA-Z]:/.test(name) ||
    name.includes('\\') ||
    name.includes('\0') ||
    name.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')
  ) {
    throw new TypeError('Archive entry name is not a safe relative path.');
  }

  const encoded = new TextEncoder().encode(name);
  if (encoded.byteLength > 0xffff) {
    throw new RangeError('Archive entry name exceeds the ZIP32 name limit.');
  }

  return encoded;
}

function compareBytes(left: Uint8Array, right: Uint8Array): number {
  const commonLength = Math.min(left.byteLength, right.byteLength);
  for (let index = 0; index < commonLength; index += 1) {
    if (left[index] !== right[index]) {
      return left[index]! - right[index]!;
    }
  }
  return left.byteLength - right.byteLength;
}

/** Serialize caller-supplied bytes into a deterministic, store-only ZIP32 archive. */
export function serializeExportArchive(entries: readonly ExportArchiveEntry[]): Uint8Array {
  if (!Array.isArray(entries)) {
    throw new TypeError('Archive entries must be an array.');
  }
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new RangeError('Archive entry count exceeds the ZIP32 limit.');
  }

  const names = new Set<string>();
  const prepared = entries.map(({name, bytes}) => {
    if (!(bytes instanceof Uint8Array)) {
      throw new TypeError('Archive entry bytes must be a Uint8Array.');
    }
    const nameBytes = validateName(name);
    if (names.has(name)) {
      throw new TypeError('Archive entry names must be unique.');
    }
    names.add(name);
    if (bytes.byteLength > MAX_ZIP32_VALUE) {
      throw new RangeError('Archive entry exceeds the ZIP32 size limit.');
    }
    return {nameBytes, bytes, checksum: crc32(bytes)};
  });

  prepared.sort((left, right) => compareBytes(left.nameBytes, right.nameBytes));

  let localOffset = 0;
  let centralDirectorySize = 0;
  const positioned: PreparedEntry[] = prepared.map((entry) => {
    const localSize = LOCAL_FILE_HEADER_SIZE + entry.nameBytes.byteLength + entry.bytes.byteLength;
    const centralSize = CENTRAL_DIRECTORY_HEADER_SIZE + entry.nameBytes.byteLength;
    const nextLocalOffset = localOffset + localSize;
    const nextCentralDirectorySize = centralDirectorySize + centralSize;

    if (
      !Number.isSafeInteger(nextLocalOffset) ||
      nextLocalOffset > MAX_ZIP32_VALUE ||
      !Number.isSafeInteger(nextCentralDirectorySize) ||
      nextCentralDirectorySize > MAX_ZIP32_VALUE
    ) {
      throw new RangeError('Archive offsets or sizes exceed the ZIP32 limit.');
    }

    const positionedEntry = {...entry, localOffset};
    localOffset = nextLocalOffset;
    centralDirectorySize = nextCentralDirectorySize;
    return positionedEntry;
  });

  const centralDirectoryOffset = localOffset;
  const archiveSize = centralDirectoryOffset + centralDirectorySize + END_OF_CENTRAL_DIRECTORY_SIZE;
  if (
    !Number.isSafeInteger(archiveSize) ||
    centralDirectoryOffset > MAX_ZIP32_VALUE ||
    archiveSize > MAX_ZIP32_VALUE
  ) {
    throw new RangeError('Archive offsets or sizes exceed the ZIP32 limit.');
  }

  const archive = new Uint8Array(archiveSize);
  const view = new DataView(archive.buffer);
  let offset = 0;

  for (const entry of positioned) {
    view.setUint32(offset, 0x04034b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, UTF8_FLAG, true);
    view.setUint16(offset + 8, 0, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, 33, true);
    view.setUint32(offset + 14, entry.checksum, true);
    view.setUint32(offset + 18, entry.bytes.byteLength, true);
    view.setUint32(offset + 22, entry.bytes.byteLength, true);
    view.setUint16(offset + 26, entry.nameBytes.byteLength, true);
    view.setUint16(offset + 28, 0, true);
    offset += LOCAL_FILE_HEADER_SIZE;
    archive.set(entry.nameBytes, offset);
    offset += entry.nameBytes.byteLength;
    archive.set(entry.bytes, offset);
    offset += entry.bytes.byteLength;
  }

  const actualCentralDirectoryOffset = offset;
  for (const entry of positioned) {
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 20, true);
    view.setUint16(offset + 8, UTF8_FLAG, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, 0, true);
    view.setUint16(offset + 14, 33, true);
    view.setUint32(offset + 16, entry.checksum, true);
    view.setUint32(offset + 20, entry.bytes.byteLength, true);
    view.setUint32(offset + 24, entry.bytes.byteLength, true);
    view.setUint16(offset + 28, entry.nameBytes.byteLength, true);
    view.setUint16(offset + 30, 0, true);
    view.setUint16(offset + 32, 0, true);
    view.setUint16(offset + 34, 0, true);
    view.setUint16(offset + 36, 0, true);
    view.setUint32(offset + 38, 0, true);
    view.setUint32(offset + 42, entry.localOffset, true);
    offset += CENTRAL_DIRECTORY_HEADER_SIZE;
    archive.set(entry.nameBytes, offset);
    offset += entry.nameBytes.byteLength;
  }

  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, positioned.length, true);
  view.setUint16(offset + 10, positioned.length, true);
  view.setUint32(offset + 12, centralDirectorySize, true);
  view.setUint32(offset + 16, actualCentralDirectoryOffset, true);
  view.setUint16(offset + 20, 0, true);

  return archive;
}
