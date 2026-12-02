import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Client} from 'pg';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {localStack} from '../support/stack';

const migration = readFileSync(
  new URL('../../supabase/migrations/20261202120000_retry_latest_failed.sql', import.meta.url),
  'utf8',
);
const localHosts = new Set(['127.0.0.1', 'localhost', '::1']);
const digest = 'a'.repeat(64);

let admin: Client | undefined;
let database: Client | undefined;
let databaseName: string | undefined;
let databaseUrl: string | undefined;
let stackUnavailable: string | undefined;

const prerequisites = `
  create schema api;
  create schema identity;
  create schema lifecycle;
  create schema projects;
  create schema jobs;
  grant usage on schema api to service_role, anon, authenticated;

  create type api.retry_request as (
    outcome text, job_id uuid, attempt_id uuid, attempt_number integer, state text, stage text, reason text
  );

  create table identity.accounts (id uuid primary key, epoch bigint not null, active boolean not null default true);
  create function identity.assert_operation_authority(p_account_id uuid, p_epoch bigint)
  returns void language plpgsql set search_path = '' as $$
  begin
    if not exists (select 1 from identity.accounts a where a.id = p_account_id and a.epoch = p_epoch and a.active) then
      raise exception 'operation authority denied' using errcode = 'N3010';
    end if;
  end;
  $$;

  create table lifecycle.tombstones (project_id uuid primary key);
  create function lifecycle.is_tombstoned(p_kind text, p_id uuid)
  returns boolean language sql stable set search_path = '' as $$
    select exists (select 1 from lifecycle.tombstones t where t.project_id = p_id)
  $$;

  create table projects.projects (id uuid primary key, account_id uuid not null, deleted_at timestamptz);
  create function projects.length_prefixed(p_value text) returns text
  language sql immutable set search_path = '' as $$
    select case when p_value is null then '-' else octet_length(convert_to(p_value, 'UTF8'))::text || ':' || p_value end
  $$;

  create table jobs.jobs (id uuid primary key, account_id uuid not null, project_id uuid not null);
  create table jobs.attempts (
    id uuid primary key default gen_random_uuid(), account_id uuid not null, job_id uuid not null, number integer not null,
    previous_attempt_id uuid, input_digest text not null, state text not null, stage text not null, reason text,
    unique (job_id, number)
  );
  create table jobs.commands (
    account_id uuid not null, command_id uuid not null, kind text not null, digest text not null, subject_id uuid not null,
    primary key (account_id, command_id)
  );

  create function jobs.hold_project(p_account_id uuid, p_project_id uuid)
  returns boolean language plpgsql set search_path = '' as $$
  begin
    perform 1 from projects.projects p
    where p.id = p_project_id and p.account_id = p_account_id and p.deleted_at is null
    for share;
    if not found then return false; end if;
    return not lifecycle.is_tombstoned('project', p_project_id);
  end;
  $$;

  create function jobs.command_digest(p_kind text, p_arguments text[]) returns text
  language sql stable set search_path = '' as $$
    select encode(sha256(convert_to(
      projects.length_prefixed(p_kind)
      || coalesce((
        select string_agg(projects.length_prefixed(x.argument), '' order by x.position)
        from unnest(p_arguments) with ordinality as x(argument, position)
      ), ''),
      'UTF8')), 'hex')
  $$;
  create function jobs.record_command(
    p_account_id uuid, p_command_id uuid, p_kind text, p_digest text, p_subject_id uuid
  ) returns void language plpgsql set search_path = '' as $$
  begin
    insert into jobs.commands (account_id, command_id, kind, digest, subject_id)
    values (p_account_id, p_command_id, p_kind, p_digest, p_subject_id);
  end;
  $$;
  create function jobs.derived_reason(p_job_id uuid, p_number integer, p_state text, p_reason text)
  returns text language sql stable set search_path = '' as $$ select p_reason $$;

  -- Model the pre-migration callable endpoint so the migration must close it.
  create function api.request_retry(
    p_account_id uuid, p_epoch bigint, p_command_id uuid, p_job_id uuid,
    p_expected_number integer, p_input_digest text
  ) returns api.retry_request language sql as $$
    select ('created', p_job_id, null, null, null, null, null)::api.retry_request
  $$;
  grant execute on function api.request_retry(uuid, bigint, uuid, uuid, integer, text) to service_role;

  -- Deployed preflight contains the legacy signature in both its existence and privilege checks.
  create function api.preflight() returns boolean language plpgsql set search_path = '' as $$
  begin
    if to_regprocedure('api.request_retry(uuid,bigint,uuid,uuid,integer,text)') is null then
      raise exception 'old retry RPC missing';
    end if;
    if not has_function_privilege('service_role', 'api.request_retry(uuid,bigint,uuid,uuid,integer,text)', 'execute') then
      raise exception 'old retry RPC not executable';
    end if;
    return true;
  end;
  $$;
`;

function requireDatabase(skip: (reason?: string) => never): Client {
  if (!database) skip(stackUnavailable ?? 'Local Supabase/Postgres is unavailable; disposable migration test was skipped.');
  return database!;
}

async function makeFailed(client: Client, options: {state?: string} = {}) {
  const accountId = randomUUID();
  const projectId = randomUUID();
  const jobId = randomUUID();
  const attemptId = randomUUID();
  await client.query('insert into identity.accounts (id, epoch) values ($1, 1)', [accountId]);
  await client.query('insert into projects.projects (id, account_id) values ($1, $2)', [projectId, accountId]);
  await client.query('insert into jobs.jobs (id, account_id, project_id) values ($1, $2, $3)', [jobId, accountId, projectId]);
  await client.query(
    'insert into jobs.attempts (id, account_id, job_id, number, input_digest, state, stage, reason) values ($1,$2,$3,1,$4,$5,$6,$7)',
    [attemptId, accountId, jobId, digest, options.state ?? 'failed', 'started', options.state === 'running' ? null : 'step_failed'],
  );
  return {accountId, projectId, jobId, attemptId, epoch: 1};
}

async function retry(client: Client, who: {accountId: string; epoch: number; jobId: string}, commandId = randomUUID(), expected = 1) {
  await client.query('set role service_role');
  try {
    return (await client.query(
      'select * from api.request_retry($1, $2, $3, $4, $5)',
      [who.accountId, who.epoch, commandId, who.jobId, expected],
    )).rows[0];
  } finally {
    await client.query('reset role');
  }
}

describe('latest failed attempt retry migration on disposable local Postgres', () => {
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

    databaseName = `retry_latest_failed_test_${randomUUID().replaceAll('-', '')}`;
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

  it('closes the client-digest RPC and leaves only the digest-free service-role entry point', async ({skip}) => {
    const client = requireDatabase(skip);
    const privileges = await client.query(`
      select
        has_function_privilege('service_role', 'api.request_retry(uuid,bigint,uuid,uuid,integer)', 'execute') as service_can_call_new,
        has_function_privilege('anon', 'api.request_retry(uuid,bigint,uuid,uuid,integer)', 'execute') as anon_can_call_new,
        has_function_privilege('authenticated', 'api.request_retry(uuid,bigint,uuid,uuid,integer)', 'execute') as authenticated_can_call_new,
        has_function_privilege('service_role', 'api.request_retry(uuid,bigint,uuid,uuid,integer,text)', 'execute') as service_can_call_old
    `);
    expect(privileges.rows[0]).toEqual({
      service_can_call_new: true,
      anon_can_call_new: false,
      authenticated_can_call_new: false,
      service_can_call_old: false,
    });
    expect((await client.query('select api.preflight() as ok')).rows[0].ok).toBe(true);
    const anon = new Client({connectionString: databaseUrl});
    await anon.connect();
    try {
      await anon.query('set role anon');
      await expect(anon.query(
        'select * from api.request_retry($1,$2,$3,$4,$5,$6)',
        [randomUUID(), 1, randomUUID(), randomUUID(), 1, digest],
      )).rejects.toMatchObject({code: '42501'});
    } finally {
      await anon.end();
    }
  });

  it('copies the exact latest failed attempt digest, records one receipt, and safely replays', async ({skip}) => {
    const client = requireDatabase(skip);
    const who = await makeFailed(client);
    const latestAttemptId = randomUUID();
    const latestDigest = 'b'.repeat(64);
    await client.query(
      'insert into jobs.attempts (id, account_id, job_id, number, previous_attempt_id, input_digest, state, stage, reason) values ($1,$2,$3,2,$4,$5,$6,$7,$8)',
      [latestAttemptId, who.accountId, who.jobId, who.attemptId, latestDigest, 'failed', 'started', 'step_failed'],
    );
    const commandId = randomUUID();

    const created = await retry(client, who, commandId, 2);
    expect(created).toMatchObject({outcome: 'created', job_id: who.jobId, attempt_number: 3, state: 'waiting', stage: 'retry'});
    const newAttempt = await client.query('select id, previous_attempt_id, input_digest from jobs.attempts where id = $1', [created.attempt_id]);
    expect(newAttempt.rows[0]).toEqual({id: created.attempt_id, previous_attempt_id: latestAttemptId, input_digest: latestDigest});

    const replay = await retry(client, who, commandId, 2);
    expect(replay).toMatchObject({outcome: 'replayed', job_id: who.jobId, attempt_id: created.attempt_id, attempt_number: 3});
    expect((await client.query('select count(*)::integer as n from jobs.attempts where job_id = $1', [who.jobId])).rows[0].n).toBe(3);
    expect((await client.query('select count(*)::integer as n from jobs.commands where account_id = $1 and command_id = $2', [who.accountId, commandId])).rows[0].n).toBe(1);

    const reused = await retry(client, who, commandId, 1);
    expect(reused.outcome).toBe('reused');
    expect((await client.query('select count(*)::integer as n from jobs.attempts where job_id = $1', [who.jobId])).rows[0].n).toBe(3);
  });

  it('refuses stale, nonfailed, denied and unavailable requests without creating a retry', async ({skip}) => {
    const client = requireDatabase(skip);
    const stale = await makeFailed(client);
    expect((await retry(client, stale, randomUUID(), 2)).outcome).toBe('stale');

    const running = await makeFailed(client, {state: 'running'});
    expect((await retry(client, running)).outcome).toBe('not_retryable');

    const denied = await makeFailed(client);
    expect((await retry(client, {...denied, epoch: 99})).outcome).toBe('denied');

    const deleted = await makeFailed(client);
    await client.query('update projects.projects set deleted_at = now() where id = $1', [deleted.projectId]);
    expect((await retry(client, deleted)).outcome).toBe('unavailable');

    const counts = await client.query('select job_id, count(*)::integer as n from jobs.attempts where job_id = any($1::uuid[]) group by job_id', [
      [stale.jobId, running.jobId, denied.jobId, deleted.jobId],
    ]);
    expect(counts.rows.reduce((total, row) => total + row.n - 1, 0)).toBe(0);
  });

  it('serializes competing commands so only one retry is created for the expected failed attempt', async ({skip}) => {
    const client = requireDatabase(skip);
    const who = await makeFailed(client);
    const first = new Client({connectionString: databaseUrl});
    const second = new Client({connectionString: databaseUrl});
    await Promise.all([first.connect(), second.connect()]);
    try {
      const results = await Promise.all([
        retry(first, who, randomUUID()),
        retry(second, who, randomUUID()),
      ]);
      expect(results.map(row => row.outcome).sort()).toEqual(['created', 'stale']);
      expect((await client.query('select count(*)::integer as n from jobs.attempts where job_id = $1', [who.jobId])).rows[0].n).toBe(2);
    } finally {
      await Promise.all([first.end(), second.end()]);
    }
  });
});
