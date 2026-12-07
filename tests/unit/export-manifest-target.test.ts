import {describe, expect, it} from 'vitest';

import {
  exportManifestResult,
  parseExportManifestRequest,
} from '@/packages/contracts/export-manifest-target';

function request(overrides: Record<string, unknown> = {}) {
  return {
    projectId: 'project:opaque',
    exportId: 'export:opaque',
    manifestId: 'manifest:opaque',
    ...overrides,
  };
}

describe('export manifest target contract', () => {
  it('parses only opaque identifiers and leaves trusted principal context separate', () => {
    expect(parseExportManifestRequest(request())).toEqual({
      projectId: 'project:opaque',
      exportId: 'export:opaque',
      manifestId: 'manifest:opaque',
    });
  });

  it('rejects authority keys and nested forged principal objects', () => {
    const authorityData = {
      principal: {
        kind: 'authorized-principal',
        accountId: 'attacker-selected-account',
        nested: {owner: 'attacker', authorization: {tenant: 'private'}},
      },
    };

    for (const key of ['principal', 'authorization', 'tenant', 'owner', 'accountId', 'storagePath']) {
      expect(parseExportManifestRequest(request({[key]: authorityData}))).toBeNull();
    }

    expect(parseExportManifestRequest(request({
      metadata: {safeLooking: {principal: authorityData.principal}},
    }))).toBeNull();
  });

  it('rejects inherited authority and custom prototypes', () => {
    const forged = Object.assign(Object.create({
      principal: {kind: 'authorized-principal', owner: 'attacker'},
    }), request());

    expect(parseExportManifestRequest(forged)).toBeNull();

    const ownPrototypeKey = request();
    Object.defineProperty(ownPrototypeKey, '__proto__', {
      enumerable: true,
      value: {principal: {kind: 'authorized-principal'}},
    });
    expect(parseExportManifestRequest(ownPrototypeKey)).toBeNull();
  });

  it('rejects accessors without invoking them', () => {
    let getterCalls = 0;
    const forged = request();
    Object.defineProperty(forged, 'principal', {
      enumerable: true,
      get() {
        getterCalls += 1;
        return {kind: 'authorized-principal'};
      },
    });

    expect(parseExportManifestRequest(forged)).toBeNull();
    expect(getterCalls).toBe(0);

    const accessorIdentifier = Object.create(null) as Record<string, unknown>;
    Object.defineProperties(accessorIdentifier, {
      projectId: {enumerable: true, get() {
        getterCalls += 1;
        return 'project:opaque';
      }},
      exportId: {enumerable: true, value: 'export:opaque'},
      manifestId: {enumerable: true, value: 'manifest:opaque'},
    });
    expect(parseExportManifestRequest(accessorIdentifier)).toBeNull();
    expect(getterCalls).toBe(0);
  });

  it('fails closed when prototype or property reflection throws', () => {
    const hostile = new Proxy(request(), {
      ownKeys() {
        throw new Error('hostile ownKeys trap');
      },
    });

    expect(parseExportManifestRequest(hostile)).toBeNull();

    const hostilePrototype = new Proxy(request(), {
      getPrototypeOf() {
        throw new Error('hostile prototype trap');
      },
    });
    expect(parseExportManifestRequest(hostilePrototype)).toBeNull();
  });

  it('returns ordered immutable descriptors without storage or source material', () => {
    const result = exportManifestResult({
      status: 'available',
      manifestId: 'manifest:opaque',
      entries: [
        {entryId: 'entry:first', byteLength: 4, digest: 'a'.repeat(64)},
        {entryId: 'entry:second', byteLength: 8, digest: 'b'.repeat(64)},
      ],
      cursor: 'cursor:opaque',
    });
    expect(result).toEqual({
      status: 'available',
      manifestId: 'manifest:opaque',
      entries: [
        {entryId: 'entry:first', byteLength: 4, digest: 'a'.repeat(64)},
        {entryId: 'entry:second', byteLength: 8, digest: 'b'.repeat(64)},
      ],
      cursor: 'cursor:opaque',
    });
    expect(Object.isFrozen(result)).toBe(true);
    if (result === null || result.status !== 'available') throw new Error('test result should be available');
    expect(Object.isFrozen(result.entries)).toBe(true);
    expect(Object.isFrozen(result.entries[0])).toBe(true);
    expect(() => Reflect.apply(Array.prototype.reverse, result.entries, [])).toThrow();
    expect(JSON.stringify(result)).not.toMatch(/storage|signed.?url|source.?bytes|private/i);
  });

  it('collapses unavailable details and projects retry without leaking input fields', () => {
    expect(exportManifestResult({status: 'unavailable', reason: 'unknown'})).toEqual({status: 'unavailable'});
    expect(exportManifestResult({status: 'unavailable', reason: 'inaccessible', accountId: 'private'})).toEqual({status: 'unavailable'});
    expect(exportManifestResult({status: 'retry', retryAfterMs: 100, debug: 'private'})).toEqual({status: 'retry'});
  });

  it('rejects malformed or secret-bearing available results', () => {
    expect(exportManifestResult({
      status: 'available',
      manifestId: 'manifest:opaque',
      entries: [{entryId: 'entry:1', byteLength: 1, digest: 'a'.repeat(64), storageHandle: 'secret'}],
      cursor: 'cursor:opaque',
    })).toBeNull();
    expect(exportManifestResult({
      status: 'available',
      manifestId: 'manifest:opaque',
      entries: [{entryId: 'entry:1', byteLength: -1, digest: 'not-a-digest'}],
      cursor: '',
    })).toBeNull();
  });
});
