import {randomUUID} from 'node:crypto';
import {describe, expect, it} from 'vitest';
import {createHarness} from '../support/accounts-db';

const {db, inTx, attempt} = createHarness();

type ManifestInput = {
  id?: string | null;
  accountId?: string | null;
  producingActivityId?: string | null;
  producingAttemptId?: string | null;
  digest?: string | null;
  byteLength?: number | null;
  kind?: string | null;
  serializationVersion?: number | null;
  childRefs?: unknown;
};

function manifest(overrides: ManifestInput = {}) {
  return {
    id: randomUUID(),
    accountId: randomUUID(),
    producingActivityId: randomUUID(),
    producingAttemptId: randomUUID(),
    digest: 'a'.repeat(64),
    byteLength: 128,
    kind: 'model',
    serializationVersion: 1,
    childRefs: [{id: randomUUID()}],
    ...overrides,
  };
}

const insertSql = `insert into artifacts.worker_output_manifests
  (id, account_id, producing_activity_id, producing_attempt_id, digest, byte_length, kind, serialization_version, child_refs)
  values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb) returning id`;

function insertParams(value: ReturnType<typeof manifest>) {
  return [
    value.id,
    value.accountId,
    value.producingActivityId,
    value.producingAttemptId,
    value.digest,
    value.byteLength,
    value.kind,
    value.serializationVersion,
    value.childRefs === null ? null : JSON.stringify(value.childRefs),
  ];
}

describe('worker output manifest migration', () => {
  it('accepts a valid versioned manifest with separate activity and attempt identity', async () => {
    await inTx(async (client) => {
      const value = manifest();
      const result = await client.query(insertSql, insertParams(value));
      expect(result.rows).toEqual([{id: value.id}]);
    });
  });

  it.each([
    ['account identity', {accountId: null}, '23502'],
    ['manifest identity', {id: null}, '23502'],
    ['producing activity identity', {producingActivityId: null}, '23502'],
    ['malformed attempt identity', {producingAttemptId: ''}, '22P02'],
    ['producing attempt identity', {producingAttemptId: null}, '23502'],
    ['digest', {digest: 'not-a-sha256-digest'}, '23514'],
    ['negative byte length', {byteLength: -1}, '23514'],
    ['empty artifact kind', {kind: '  '}, '23514'],
    ['unsupported serialization version', {serializationVersion: 2}, '23514'],
    ['malformed child reference', {childRefs: [{id: ''}]}, '23514'],
    ['child reference with an unknown field', {childRefs: [{id: randomUUID(), url: 'https://example.invalid'}]}, '23514'],
  ] as const)('rejects an invalid %s', async (_label, overrides, code) => {
    await inTx(async (client) => {
      const result = await attempt(client, null, insertSql, insertParams(manifest(overrides)));
      expect(result).toMatchObject({ok: false, code});
    });
  });

  it('denies update and delete so a stored manifest remains immutable', async () => {
    await inTx(async (client) => {
      const value = manifest();
      await client.query(insertSql, insertParams(value));

      const update = await attempt(client, null,
        `update artifacts.worker_output_manifests set kind = 'other' where id = $1`, [value.id]);
      const deletion = await attempt(client, null,
        'delete from artifacts.worker_output_manifests where id = $1', [value.id]);

      expect(update).toMatchObject({ok: false, code: '55000'});
      expect(deletion).toMatchObject({ok: false, code: '55000'});
    });
  });
});
