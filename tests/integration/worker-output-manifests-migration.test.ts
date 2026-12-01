import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Client} from 'pg';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {localStack} from '../support/stack';

const migration = readFileSync(
  new URL('../../supabase/migrations/20261112210000_worker_output_manifests.sql', import.meta.url),
  'utf8',
);

const validDigest = 'a'.repeat(64);
const localHosts = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

let admin: Client | undefined;
let database: Client | undefined;
let databaseName: string | undefined;
let stackUnavailable: string | undefined;

type Manifest = {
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

function manifest(overrides: Manifest = {}) {
  return {
    id: randomUUID(),
    accountId: randomUUID(),
    producingActivityId: randomUUID(),
    producingAttemptId: randomUUID(),
    digest: validDigest,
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

async function insertAttempt(client: Client, id: string, accountId: string) {
  await client.query('insert into jobs.attempts (id, account_id) values ($1, $2)', [id, accountId]);
}

async function rejectedBy(client: Client, sql: string, params: unknown[], expectedCode: string) {
  await client.query('savepoint expected_rejection');
  let actualCode: string | undefined;
  try {
    await client.query(sql, params);
  } catch (error) {
    actualCode = (error as {code?: string}).code;
  }
  await client.query('rollback to savepoint expected_rejection');
  await client.query('release savepoint expected_rejection');
  expect(actualCode, `Unexpected SQLSTATE for ${sql}: ${JSON.stringify(params)}`).toBe(expectedCode);
}

function requireDatabase(skip: (reason?: string) => never): Client {
  if (!database) skip(stackUnavailable ?? 'Local Supabase/Postgres is unavailable; disposable migration test was skipped.');
  return database!;
}

describe('worker output manifest migration on disposable local Postgres', () => {
  beforeAll(async () => {
    let connectionString: string;
    try {
      connectionString = localStack().dbUrl;
    } catch (error) {
      stackUnavailable = (error as Error).message;
      return;
    }

    const target = new URL(connectionString);
    const databaseFromStack = decodeURIComponent(target.pathname.replace(/^\//, ''));
    if (!localHosts.has(target.hostname) || databaseFromStack !== 'postgres') {
      throw new Error('Refusing to create a disposable test database from a non-local Supabase DB_URL.');
    }

    admin = new Client({connectionString});
    try {
      await admin.connect();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'ENOENT') {
        stackUnavailable = `Local Supabase/Postgres is unavailable (${code}); disposable migration test was skipped.`;
        await admin.end().catch(() => undefined);
        admin = undefined;
        return;
      }
      throw error;
    }

    databaseName = `worker_output_manifests_test_${randomUUID().replaceAll('-', '')}`;
    await admin.query(`create database "${databaseName}"`);

    const databaseTarget = new URL(connectionString);
    databaseTarget.pathname = `/${databaseName}`;
    database = new Client({connectionString: databaseTarget.toString()});
    await database.connect();

    // Minimal prerequisites matching the existing attempts ownership key and append-only trigger.
    await database.query('create schema artifacts');
    await database.query('create schema jobs');
    await database.query(`
      create function artifacts.refuse_change() returns trigger
      language plpgsql
      set search_path = ''
      as $$
      begin
        raise exception '% is append-only', tg_table_schema || '.' || tg_table_name using errcode = '55000';
      end;
      $$;
    `);
    await database.query(`
      create table jobs.attempts (
        id uuid primary key,
        account_id uuid not null,
        constraint attempts_id_account_key unique (id, account_id)
      )
    `);
    await database.query(migration);
  });

  beforeEach(async () => {
    if (database) await database.query('begin');
  });

  afterEach(async () => {
    if (database) await database.query('rollback').catch(() => undefined);
  });

  afterAll(async () => {
    await database?.end().catch(() => undefined);
    database = undefined;
    if (admin && databaseName) {
      await admin.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()', [databaseName]);
      await admin.query(`drop database if exists "${databaseName}"`);
    }
    await admin?.end().catch(() => undefined);
    admin = undefined;
  });

  it('executes the migration and accepts a valid versioned manifest', async ({skip}) => {
    const client = requireDatabase(skip);
    const value = manifest();
    await insertAttempt(client, value.producingAttemptId!, value.accountId!);

    const result = await client.query(insertSql, insertParams(value));
    expect(result.rows).toEqual([{id: value.id}]);
  });

  it('rejects invalid identity, digest, length, kind, version and child references', async ({skip}) => {
    const client = requireDatabase(skip);
    const cases = [
      [{id: null}, '23502'],
      [{accountId: null}, '23502'],
      [{producingActivityId: null}, '23502'],
      [{producingAttemptId: null}, '23502'],
      [{producingAttemptId: ''}, '22P02'],
      [{digest: 'not-a-sha256-digest'}, '23514'],
      [{byteLength: -1}, '23514'],
      [{kind: '  '}, '23514'],
      [{serializationVersion: 2}, '23514'],
      [{childRefs: [{id: ''}]}, '23514'],
      [{childRefs: [{url: 'https://example.invalid'}]}, '23514'],
      [{childRefs: [{id: randomUUID(), url: 'https://example.invalid'}]}, '23514'],
    ] as const;

    for (const [overrides, expectedCode] of cases) {
      const value = manifest(overrides);
      if (value.producingAttemptId) await insertAttempt(client, value.producingAttemptId, value.accountId ?? randomUUID());
      await rejectedBy(client, insertSql, insertParams(value), expectedCode);
      if (value.producingAttemptId) await client.query('delete from jobs.attempts where id = $1', [value.producingAttemptId]);
    }
  });

  it('rejects an attempt owned by a different account', async ({skip}) => {
    const client = requireDatabase(skip);
    const value = manifest();
    await insertAttempt(client, value.producingAttemptId!, randomUUID());

    await rejectedBy(client, insertSql, insertParams(value), '23503');
  });

  it('denies update, delete and truncate so stored manifests remain immutable', async ({skip}) => {
    const client = requireDatabase(skip);
    const value = manifest();
    await insertAttempt(client, value.producingAttemptId!, value.accountId!);
    await client.query(insertSql, insertParams(value));

    await rejectedBy(client, 'update artifacts.worker_output_manifests set kind = $2 where id = $1', [value.id, 'other'], '55000');
    await rejectedBy(client, 'delete from artifacts.worker_output_manifests where id = $1', [value.id], '55000');
    await rejectedBy(client, 'truncate artifacts.worker_output_manifests', [], '55000');

    const rows = await client.query('select id from artifacts.worker_output_manifests where id = $1', [value.id]);
    expect(rows.rows).toEqual([{id: value.id}]);
  });
});
