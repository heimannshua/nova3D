import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Client} from 'pg';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {localStack} from '../support/stack';

const migration = readFileSync(
  new URL('../../supabase/migrations/20261204130000_job_notification_events.sql', import.meta.url),
  'utf8',
);
const localHosts = new Set(['127.0.0.1', 'localhost', '::1']);

let admin: Client | undefined;
let database: Client | undefined;
let databaseName: string | undefined;
let databaseUrl: string | undefined;
let stackUnavailable: string | undefined;

const prerequisites = `
  create schema api;
  create schema identity;
  create schema projects;
  create schema jobs;
  grant usage on schema api to service_role, anon, authenticated;

  create table identity.accounts (
    id uuid primary key,
    epoch bigint not null,
    active boolean not null default true
  );
  create function identity.assert_operation_authority(p_account_id uuid, p_epoch bigint)
  returns void language plpgsql set search_path = '' as $$
  begin
    if not exists (
      select 1 from identity.accounts a
      where a.id = p_account_id and a.epoch = p_epoch and a.active
    ) then
      raise exception 'operation authority denied' using errcode = 'N3010';
    end if;
  end;
  $$;

  create table projects.projects (
    id uuid primary key,
    account_id uuid not null,
    deleted_at timestamptz,
    unique (id, account_id)
  );
  create table jobs.jobs (
    id uuid primary key,
    account_id uuid not null,
    project_id uuid not null,
    unique (id, account_id)
  );
  create table jobs.attempts (
    id uuid primary key,
    job_id uuid not null,
    account_id uuid not null,
    state text not null
  );
`;

function requireDatabase(skip: (reason?: string) => never): Client {
  if (!database) skip(stackUnavailable ?? 'Local Supabase/Postgres is unavailable; disposable migration test was skipped.');
  return database!;
}

async function makeAttempt(
  client: Client,
  state = 'running',
  owner?: {accountId: string; projectId: string},
) {
  const accountId = owner?.accountId ?? randomUUID();
  const projectId = owner?.projectId ?? randomUUID();
  const jobId = randomUUID();
  const attemptId = randomUUID();
  if (!owner) {
    await client.query('insert into identity.accounts (id, epoch) values ($1, 1)', [accountId]);
    await client.query('insert into projects.projects (id, account_id) values ($1, $2)', [projectId, accountId]);
  }
  await client.query('insert into jobs.jobs (id, account_id, project_id) values ($1, $2, $3)', [jobId, accountId, projectId]);
  await client.query('insert into jobs.attempts (id, job_id, account_id, state) values ($1, $2, $3, $4)', [
    attemptId,
    jobId,
    accountId,
    state,
  ]);
  return {accountId, projectId, jobId, attemptId};
}

async function finishAttempt(client: Client, attemptId: string, outcome: 'completed' | 'failed') {
  await client.query('update jobs.attempts set state = $2 where id = $1', [attemptId, outcome]);
}

async function asServiceRole<T>(client: Client, query: () => Promise<T>): Promise<T> {
  await client.query('set role service_role');
  try {
    return await query();
  } finally {
    await client.query('reset role');
  }
}

async function recordAttempt(client: Client, attemptId: string) {
  return asServiceRole(client, async () => (await client.query(
    'select api.record_job_notification_event($1) as outcome',
    [attemptId],
  )).rows[0].outcome as string);
}

async function readHistory(client: Client, accountId: string, epoch: number, limit: number, cursor: string | null = null) {
  return asServiceRole(client, async () => (await client.query(
    'select api.read_job_notification_history($1, $2, $3, $4) as page',
    [accountId, epoch, limit, cursor],
  )).rows[0].page);
}

describe('Job notification event persistence migration on disposable local Postgres', () => {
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

    databaseName = `job_notification_event_test_${randomUUID().replaceAll('-', '')}`;
    await admin.query(`create database "${databaseName}"`);

    const databaseTarget = new URL(connectionString);
    databaseTarget.pathname = `/${databaseName}`;
    databaseUrl = databaseTarget.toString();
    database = new Client({connectionString: databaseUrl});
    await database.connect();
    await database.query(prerequisites);
    await database.query(migration);
  });

  afterAll(async () => {
    await database?.end().catch(() => undefined);
    database = undefined;
    if (admin && databaseName) {
      await admin.query(
        'select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()',
        [databaseName],
      );
      await admin.query(`drop database if exists "${databaseName}"`);
    }
    await admin?.end().catch(() => undefined);
    admin = undefined;
  });

  it('records completed and failed transitions from persisted Job identity without payload columns', async ({skip}) => {
    const client = requireDatabase(skip);
    const completed = await makeAttempt(client);
    const failed = await makeAttempt(client);
    await finishAttempt(client, completed.attemptId, 'completed');
    await finishAttempt(client, failed.attemptId, 'failed');

    const rows = await client.query(`
      select source_event_id, recipient_account_id, project_id, notification_kind, read_at
      from notifications.job_notification_events
      order by source_event_id
    `);
    expect(rows.rows).toHaveLength(2);
    expect(rows.rows).toEqual(expect.arrayContaining([
      {
        source_event_id: completed.attemptId,
        recipient_account_id: completed.accountId,
        project_id: completed.projectId,
        notification_kind: 'job.completed',
        read_at: null,
      },
      {
        source_event_id: failed.attemptId,
        recipient_account_id: failed.accountId,
        project_id: failed.projectId,
        notification_kind: 'job.failed',
        read_at: null,
      },
    ]));

    const columns = await client.query(`
      select column_name from information_schema.columns
      where table_schema = 'notifications' and table_name = 'job_notification_events'
      order by ordinal_position
    `);
    expect(columns.rows.map(row => row.column_name)).toEqual([
      'source_event_id',
      'recipient_account_id',
      'project_id',
      'notification_kind',
      'created_at',
      'read_at',
    ]);
  });

  it('replays an exact attempt once and rejects conflicting identity reuse', async ({skip}) => {
    const client = requireDatabase(skip);
    const exact = await makeAttempt(client);
    await finishAttempt(client, exact.attemptId, 'completed');
    expect(await recordAttempt(client, exact.attemptId)).toBe('replayed');
    expect((await client.query(
      'select count(*)::integer as count from notifications.job_notification_events where source_event_id = $1',
      [exact.attemptId],
    )).rows[0].count).toBe(1);

    const conflict = await makeAttempt(client, 'completed');
    await client.query(`
      insert into notifications.job_notification_events
        (source_event_id, recipient_account_id, project_id, notification_kind)
      values ($1, $2, $3, 'job.failed')
    `, [conflict.attemptId, conflict.accountId, conflict.projectId]);
    await expect(recordAttempt(client, conflict.attemptId)).rejects.toMatchObject({code: '23505'});
  });

  it('rejects missing, nonterminal and unsupported attempts', async ({skip}) => {
    const client = requireDatabase(skip);
    const running = await makeAttempt(client);
    const cancelled = await makeAttempt(client, 'cancelled');

    await expect(recordAttempt(client, randomUUID())).rejects.toMatchObject({code: '22023'});
    await expect(recordAttempt(client, running.attemptId)).rejects.toMatchObject({code: '22023'});
    await expect(recordAttempt(client, cancelled.attemptId)).rejects.toMatchObject({code: '22023'});
  });

  it('scopes history before keyset pagination and returns only the 79c.5 entry shape', async ({skip}) => {
    const client = requireDatabase(skip);
    const firstOwn = await makeAttempt(client);
    const owner = {accountId: firstOwn.accountId, projectId: firstOwn.projectId};
    const own = [firstOwn, await makeAttempt(client, 'running', owner), await makeAttempt(client, 'running', owner)];
    const recipientId = own[0].accountId;
    for (const item of own) {
      expect(item.accountId).toBe(recipientId);
      await finishAttempt(client, item.attemptId, 'completed');
    }
    const other = await makeAttempt(client);
    await finishAttempt(client, other.attemptId, 'failed');

    const first = await readHistory(client, recipientId, 1, 2);
    const firstEntries = first.entries as Array<{
      notificationId: string;
      notificationKind: string;
      target: {kind: string; projectId: string};
      createdAt: string;
      readAt: string | null;
      cursor: string;
    }>;
    expect(first.status).toBe('available');
    expect(firstEntries).toHaveLength(2);
    expect(firstEntries.every(entry => entry.notificationKind === 'job.completed')).toBe(true);
    expect(firstEntries.every(entry => entry.target.kind === 'project')).toBe(true);
    expect(firstEntries.every(entry => entry.readAt === null)).toBe(true);
    expect(Object.keys(firstEntries[0]).sort()).toEqual([
      'createdAt', 'cursor', 'notificationId', 'notificationKind', 'readAt', 'target',
    ]);
    expect(Object.keys(firstEntries[0].target).sort()).toEqual(['kind', 'projectId']);

    const second = await readHistory(client, recipientId, 1, 2, firstEntries[1].cursor);
    expect(second.status).toBe('available');
    expect(second.entries).toHaveLength(1);
    expect(second.entries[0].notificationId).not.toBe(firstEntries[0].notificationId);
    expect(second.entries[0].notificationId).not.toBe(firstEntries[1].notificationId);
  });

  it('returns the same unavailable result for unknown and inaccessible Accounts', async ({skip}) => {
    const client = requireDatabase(skip);
    const account = await makeAttempt(client);
    const unknown = await readHistory(client, randomUUID(), 1, 10);
    const inaccessible = await readHistory(client, account.accountId, 99, 10);
    expect(unknown).toEqual({status: 'unavailable'});
    expect(inaccessible).toEqual(unknown);
  });

  it('keeps event storage closed and grants only the two RPCs to service_role', async ({skip}) => {
    const client = requireDatabase(skip);
    const privileges = await client.query(`
      select
        has_table_privilege('anon', 'notifications.job_notification_events', 'select') as anon_select,
        has_table_privilege('authenticated', 'notifications.job_notification_events', 'select') as authenticated_select,
        has_table_privilege('service_role', 'notifications.job_notification_events', 'select') as service_select,
        has_function_privilege('service_role', 'api.record_job_notification_event(uuid)', 'execute') as service_record,
        has_function_privilege('anon', 'api.record_job_notification_event(uuid)', 'execute') as anon_record,
        has_function_privilege('authenticated', 'api.read_job_notification_history(uuid,bigint,integer,text)', 'execute') as authenticated_read
    `);
    expect(privileges.rows[0]).toEqual({
      anon_select: false,
      authenticated_select: false,
      service_select: false,
      service_record: true,
      anon_record: false,
      authenticated_read: false,
    });

    const clientRole = new Client({connectionString: databaseUrl});
    await clientRole.connect();
    try {
      await clientRole.query('set role authenticated');
      await expect(clientRole.query('select * from notifications.job_notification_events')).rejects.toMatchObject({code: '42501'});
    } finally {
      await clientRole.end();
    }
  });

  it('rejects invalid limits and malformed cursors as bad arguments', async ({skip}) => {
    const client = requireDatabase(skip);
    const account = await makeAttempt(client);
    await expect(readHistory(client, account.accountId, 1, 0)).rejects.toMatchObject({code: '22023'});
    await expect(readHistory(client, account.accountId, 1, 51)).rejects.toMatchObject({code: '22023'});
    await expect(readHistory(client, account.accountId, 1, 10, 'not-a-versioned-cursor')).rejects.toMatchObject({code: '22023'});
  });
});
