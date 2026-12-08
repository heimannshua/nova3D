import type {ExportArchiveEntry} from './export-archive';

const MAX_ZIP_NAME_BYTES = 0xffff;

function isWellFormedUnicode(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const codeUnit = value.charCodeAt(index);
    if (codeUnit >= 0xd800 && codeUnit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      index += 1;
    } else if (codeUnit >= 0xdc00 && codeUnit <= 0xdfff) {
      return false;
    }
  }
  return true;
}

function validateName(name: string): Uint8Array {
  if (name.length > MAX_ZIP_NAME_BYTES) {
    throw new RangeError('Archive entry name exceeds the ZIP32 name limit.');
  }
  if (!isWellFormedUnicode(name)) {
    throw new TypeError('Archive entry names must be valid Unicode.');
  }
  if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(name) || name !== name.trim()) {
    throw new TypeError('Checksum entry name contains a control character or ambiguous whitespace.');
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
  if (encoded.byteLength > MAX_ZIP_NAME_BYTES) {
    throw new RangeError('Archive entry name exceeds the ZIP32 name limit.');
  }
  return encoded;
}

function compareBytes(left: Uint8Array, right: Uint8Array): number {
  const commonLength = Math.min(left.byteLength, right.byteLength);
  for (let index = 0; index < commonLength; index += 1) {
    if (left[index] !== right[index]) return left[index]! - right[index]!;
  }
  return left.byteLength - right.byteLength;
}

function toLowerHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Build deterministic sha256sum-style records for already-prepared archive entries. */
export async function buildExportChecksums(entries: readonly ExportArchiveEntry[]): Promise<string> {
  if (!Array.isArray(entries)) {
    throw new TypeError('Checksum entries must be an array.');
  }
  if (entries.length === 0) {
    throw new TypeError('Checksum entries must not be empty.');
  }

  const names = new Set<string>();
  const prepared = entries.map((entry) => {
    if (typeof entry !== 'object' || entry === null || typeof entry.name !== 'string') {
      throw new TypeError('Checksum entries must be prepared archive entries.');
    }
    if (!(entry.bytes instanceof Uint8Array)) {
      throw new TypeError('Archive entry bytes must be a Uint8Array.');
    }
    const nameBytes = validateName(entry.name);
    if (names.has(entry.name)) {
      throw new TypeError('Archive entry names must be unique.');
    }
    names.add(entry.name);
    return {name: entry.name, nameBytes, bytes: entry.bytes};
  });

  prepared.sort((left, right) => compareBytes(left.nameBytes, right.nameBytes));

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new TypeError('A SHA-256 Web Crypto implementation is required.');

  const records: string[] = [];
  for (const entry of prepared) {
    const digest = await subtle.digest('SHA-256', entry.bytes);
    records.push(`${toLowerHex(new Uint8Array(digest))}  ${entry.name}\n`);
  }
  return records.join('');
}
