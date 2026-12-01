import {randomUUID} from 'node:crypto';
import {describe, expect, it} from 'vitest';
import {canonicalize} from '../../lib/canonical-json';
import {
  ARTIFACT_MANIFEST_SERIALIZATION_VERSION,
  validateArtifactManifest,
} from '../../packages/contracts/artifact-manifest';

const validManifest = () => ({
  id: randomUUID(),
  accountId: randomUUID(),
  digest: 'ab'.repeat(32),
  byteLength: 12,
  kind: 'model',
  serializationVersion: ARTIFACT_MANIFEST_SERIALIZATION_VERSION,
  producingActivityId: randomUUID(),
  producingAttemptId: randomUUID(),
  childRefs: [{id: randomUUID()}],
});

describe('artifact manifest contract', () => {
  it('accepts a complete immutable root bound to its account, activity, and attempt', () => {
    const manifest = validManifest();

    expect(validateArtifactManifest(manifest)).toEqual({ok: true, manifest});
  });

  it('uses a stable canonical JSON form and preserves the version on round-trip', () => {
    const manifest = validManifest();
    const reordered = Object.fromEntries(Object.entries(manifest).reverse());
    const canonical = canonicalize(manifest);

    expect(ARTIFACT_MANIFEST_SERIALIZATION_VERSION).toBe(1);
    expect(canonicalize(reordered)).toBe(canonical);
    expect(validateArtifactManifest(JSON.parse(canonical))).toEqual({ok: true, manifest});
  });

  it('rejects missing root fields and malformed metadata', () => {
    const manifest = validManifest();

    for (const field of [
      'id',
      'accountId',
      'digest',
      'byteLength',
      'kind',
      'serializationVersion',
      'producingActivityId',
      'producingAttemptId',
      'childRefs',
    ] as const) {
      const missing = {...manifest} as Record<string, unknown>;
      delete missing[field];
      expect(validateArtifactManifest(missing).ok, field).toBe(false);
    }

    expect(validateArtifactManifest({...manifest, digest: 'not-a-sha256'}).ok).toBe(false);
    expect(validateArtifactManifest({...manifest, digest: `${manifest.digest}x`}).ok).toBe(false);
    expect(validateArtifactManifest({...manifest, byteLength: -1}).ok).toBe(false);
    expect(validateArtifactManifest({...manifest, byteLength: 1.5}).ok).toBe(false);
    expect(validateArtifactManifest({...manifest, kind: ''}).ok).toBe(false);
    expect(validateArtifactManifest({...manifest, serializationVersion: 2}).ok).toBe(false);
    expect(validateArtifactManifest({...manifest, producingAttemptId: ''}).ok).toBe(false);
    expect(validateArtifactManifest({...manifest, unexpected: 'extra'}).ok).toBe(false);
    expect(validateArtifactManifest({...manifest, childRefs: [{id: ''}]}).ok).toBe(false);
    expect(validateArtifactManifest({...manifest, childRefs: [{id: randomUUID(), unexpected: true}]}).ok).toBe(false);
  });

  it('requires canonical lowercase UUIDs for manifest and child identities', () => {
    const manifest = validManifest();

    for (const invalidId of [
      'not-a-uuid',
      ` ${manifest.id}`,
      `${manifest.id}/child`,
      `${manifest.id}x`,
    ]) {
      expect(validateArtifactManifest({...manifest, id: invalidId}).ok).toBe(false);
      expect(validateArtifactManifest({...manifest, accountId: invalidId}).ok).toBe(false);
      expect(validateArtifactManifest({...manifest, producingActivityId: invalidId}).ok).toBe(false);
      expect(validateArtifactManifest({...manifest, producingAttemptId: invalidId}).ok).toBe(false);
      expect(validateArtifactManifest({...manifest, childRefs: [{id: invalidId}]}).ok).toBe(false);
    }

    expect(validateArtifactManifest({...manifest, id: manifest.id.toUpperCase()}).ok).toBe(false);
  });

  it('rejects non-object roots and child lists that are not arrays', () => {
    expect(validateArtifactManifest(null).ok).toBe(false);
    expect(validateArtifactManifest([]).ok).toBe(false);
    expect(validateArtifactManifest({...validManifest(), childRefs: null}).ok).toBe(false);
  });

  it('returns a defensive deeply immutable snapshot', () => {
    const input = validManifest();
    const result = validateArtifactManifest(input);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected a valid manifest');

    const snapshot = result.manifest;
    expect(snapshot).not.toBe(input);
    expect(snapshot.childRefs).not.toBe(input.childRefs);
    expect(snapshot.childRefs[0]).not.toBe(input.childRefs[0]);

    input.id = randomUUID();
    input.childRefs[0].id = randomUUID();
    input.childRefs.push({id: randomUUID()});

    expect(snapshot.id).not.toBe(input.id);
    expect(snapshot.childRefs).toHaveLength(1);
    expect(snapshot.childRefs[0].id).not.toBe(input.childRefs[0].id);
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.childRefs)).toBe(true);
    expect(Object.isFrozen(snapshot.childRefs[0])).toBe(true);
  });

  it('rejects inherited fields and getter-backed fields without invoking getters', () => {
    const manifest = validManifest();
    const inheritedRoot = Object.create(manifest) as Record<string, unknown>;
    const inheritedChild = Object.create({id: manifest.childRefs[0].id});
    let getterReads = 0;
    Object.defineProperty(manifest, 'id', {
      configurable: true,
      enumerable: true,
      get() {
        getterReads += 1;
        return randomUUID();
      },
    });

    expect(validateArtifactManifest(inheritedRoot).ok).toBe(false);
    expect(validateArtifactManifest({...validManifest(), childRefs: [inheritedChild]}).ok).toBe(false);
    expect(validateArtifactManifest(manifest).ok).toBe(false);
    expect(getterReads).toBe(0);
  });

  it('snapshots proxy-backed root and child fields without invoking getters', () => {
    const source = validManifest();
    const changingProxy = <T extends {id: string}>(target: T) => {
      let idReads = 0;
      let idDescriptorReads = 0;
      const proxy = new Proxy(target, {
        get(current, property, receiver) {
          if (property === 'id') {
            idReads += 1;
            return idReads === 1 ? current.id : '00000000-0000-0000-0000-000000000000/changed';
          }
          return Reflect.get(current, property, receiver);
        },
        getOwnPropertyDescriptor(current, property) {
          if (property === 'id') idDescriptorReads += 1;
          return Reflect.getOwnPropertyDescriptor(current, property);
        },
      });
      return {proxy, getIdReads: () => idReads, getIdDescriptorReads: () => idDescriptorReads};
    };
    const child = changingProxy(source.childRefs[0]);
    const root = changingProxy({...source, childRefs: [child.proxy]});

    const result = validateArtifactManifest(root.proxy);

    expect(result.ok).toBe(true);
    expect(root.getIdReads()).toBe(0);
    expect(root.getIdDescriptorReads()).toBe(1);
    expect(child.getIdReads()).toBe(0);
    expect(child.getIdDescriptorReads()).toBe(1);
    if (result.ok) {
      expect(result.manifest.id).toBe(source.id);
      expect(result.manifest.childRefs[0].id).toBe(source.childRefs[0].id);
    }
  });

  it('fails closed when hostile proxies throw during validation', () => {
    const revoked = Proxy.revocable(validManifest(), {});
    revoked.revoke();
    const trapError = new Error('hostile reflection trap');
    const inputs: unknown[] = [
      revoked.proxy,
      new Proxy(validManifest(), {
        getPrototypeOf() {
          throw trapError;
        },
      }),
      new Proxy(validManifest(), {
        ownKeys() {
          throw trapError;
        },
      }),
      new Proxy(validManifest(), {
        getOwnPropertyDescriptor() {
          throw trapError;
        },
      }),
      {
        ...validManifest(),
        childRefs: new Proxy([{id: randomUUID()}], {
          getPrototypeOf() {
            throw trapError;
          },
        }),
      },
      {
        ...validManifest(),
        childRefs: [new Proxy({id: randomUUID()}, {
          getOwnPropertyDescriptor() {
            throw trapError;
          },
        })],
      },
    ];

    for (const input of inputs) {
      let result: ReturnType<typeof validateArtifactManifest> | undefined;
      expect(() => {
        result = validateArtifactManifest(input);
      }).not.toThrow();
      expect(result?.ok).toBe(false);
    }
  });

});
