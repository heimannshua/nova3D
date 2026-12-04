import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Client} from 'pg';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {localStack} from '../support/stack';
import {persistManufacturingLineageRootPin} from '../../lib/manufacturing/lineage-pin-persistence';
import type {ManufacturingLineageRecord} from '../../packages/contracts/manufacturing-lineage-record';
import type {ModelBounds} from '../../packages/contracts/model-bounds';

const migrationUrl = new URL('../../supabase/migrations/20261204120000_manufacturing_lineage_pins.sql', import.meta.url);
const localHosts = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

let migration: string | undefined;
let admin: Client | undefined;
let database: Client | undefined;
let databaseName: string | undefined;
let stackUnavailable: string | undefined;

type Pin = ManufacturingLineageRecord;

const profileSnapshot = () => ({
  schemaVersion: 1 as const,
  modelVersionId: 'model-version-root-01',
  manifestDigest: 'a'.repeat(64),
  profileId: 'profile-a1-mini',
  profileRevisionId: 'profile-revision-07',
  manufacturer: 'Bambu Lab',
  printer: 'A1 mini',
  nozzle: '0.4 mm',
  material: 'PLA Silk+ Gold',
  buildVolumeMicrometers: {x: 180_000, y: 180_000, z: 180_000},
  layerHeightMicrometers: 200,
  perimeterCount: 3,
  orientationPolicy: 'fixed-frame' as const,
});

const rootPin = (overrides: Partial<Pin> = {}): Pin => ({
  schemaVersion: 1,
  projectId: 'project-opaque-01',
  lineageId: 'lineage-opaque-01',
  rootModelVersionId: 'model-version-root-01',
  profileSnapshot: profileSnapshot(),
  fitResult: {kind: 'scale', numerator: '2', denominator: '3'},
  fullRegenerationSlotId: 'full-regeneration-slot-opaque-01',
  ...overrides,
});

const modelBounds = (overrides: Partial<ModelBounds> = {}): ModelBounds => ({
  schemaVersion: 1,
  modelVersionId: 'model-version-root-01',
  manifestId: 'manifest-opaque-01',
  manifestDigest: 'a'.repeat(64),
  units: 'mm',
  frame: 'right-handed-z-up-default-print',
  bounds: {
    x: {min: {numerator: '0', denominator: '1'}, max: {numerator: '90', denominator: '1'}},
    y: {min: {numerator: '0', denominator: '1'}, max: {numerator: '80', denominator: '1'}},
    z: {min: {numerator: '0', denominator: '1'}, max: {numerator: '70', denominator: '1'}},
  },
  ...overrides,
});

const expectedIdentity = {
  projectId: 'project-opaque-01',
  modelVersionId: 'model-version-root-01',
  manifestId: 'manifest-opaque-01',
  manifestDigest: 'a'.repeat(64),
};

function requireDatabase(skip: (reason?: string) => never): Client {
  if (!database) skip(stackUnavailable ?? 'Local Supabase/Postgres is unavailable; disposable migration test was skipped.');
  return database!;
}

async function createPin(client: Client, pin = rootPin(), bounds = modelBounds()) {
  return persistManufacturingLineageRootPin(client, {pin, bounds, expected: expectedIdentity});
}

async function asDatabaseOwner<T>(work: () => Promise<T>): Promise<T> {
  const client = requireDatabase((reason) => { throw new Error(reason); });
  await client.query('reset role');
  try {
    return await work();
  } finally {
    await client.query('set local role service_role');
  }
}

describe('manufacturing lineage root-pin rational bounds', () => {
  it('accepts canonical bounds rationals at the 128-character limit', async () => {
    const bounds = structuredClone(modelBounds());
    (bounds.bounds.x.max as {numerator: string; denominator: string}).denominator = '1'.repeat(128);
    const calls: string[] = [];
    const client = {
      async query(sql: string) {
        calls.push(sql);
        return {rows: [{outcome: 'created'}]};
      },
    };

    const result = await persistManufacturingLineageRootPin(client, {pin: rootPin(), bounds, expected: expectedIdentity});

    expect(result).toMatchObject({ok: true, outcome: 'created'});
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('api.persist_manufacturing_lineage_root_pin');
    expect(calls[0]).not.toContain('manufacturing.lineage_root_pins');
  });

  it.each([
    ['fit numerator', () => rootPin({fitResult: {kind: 'scale', numerator: '1'.repeat(129), denominator: '1'}})],
    ['fit denominator', () => rootPin({fitResult: {kind: 'scale', numerator: '1', denominator: '1'.repeat(129)}})],
  ])('rejects an oversized %s before issuing a database query', async (_label, makePin) => {
    let queries = 0;
    const client = {async query() { queries += 1; return {rows: []}; }};

    const result = await persistManufacturingLineageRootPin(client, {pin: makePin(), bounds: modelBounds(), expected: expectedIdentity});

    expect(result).toMatchObject({ok: false, reason: 'invalid_input'});
    expect(queries).toBe(0);
  });

  it.each(['numerator', 'denominator'] as const)('rejects an oversized bounds %s before issuing a database query', async (part) => {
    const bounds = structuredClone(modelBounds());
    (bounds.bounds.x.max as {numerator: string; denominator: string})[part] = '9'.repeat(129);
    let queries = 0;
    const client = {async query() { queries += 1; return {rows: []}; }};

    const result = await persistManufacturingLineageRootPin(client, {pin: rootPin(), bounds, expected: expectedIdentity});

    expect(result).toMatchObject({ok: false, reason: 'invalid_input'});
    expect(queries).toBe(0);
  });

  it.each([
    ['invalid input', '22023', 'invalid_input'],
    ['privilege rejection', '42501', 'persistence_rejected'],
  ] as const)('maps a %s from the persistence RPC without exposing database details', async (_label, code, reason) => {
    const client = {
      async query() {
        throw Object.assign(new Error('database detail must stay private'), {code});
      },
    };

    const result = await persistManufacturingLineageRootPin(client, {
      pin: rootPin(),
      bounds: modelBounds(),
      expected: expectedIdentity,
    });

    expect(result).toEqual({ok: false, reason});
  });
});

describe('manufacturing lineage root-pin migration on disposable local Postgres', () => {
  beforeAll(async () => {
    try {
      migration = readFileSync(migrationUrl, 'utf8');
    } catch (error) {
      throw new Error(`Could not read the assigned migration file: ${(error as Error).message}`);
    }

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

    databaseName = `manufacturing_lineage_pins_test_${randomUUID().replaceAll('-', '')}`;
    await admin.query(`create database "${databaseName}"`);

    const databaseTarget = new URL(connectionString);
    databaseTarget.pathname = `/${databaseName}`;
    database = new Client({connectionString: databaseTarget.toString()});
    await database.connect();
    await database.query(migration!);
  });

  beforeEach(async () => {
    if (database) {
      await database.query('begin');
      await database.query('set local role service_role');
    }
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

  it('executes the migration and persists the exact root pin and bounds identities', async ({skip}) => {
    const client = requireDatabase(skip);
    const result = await createPin(client);

    expect(result).toMatchObject({ok: true, outcome: 'created'});
    const rows = await asDatabaseOwner(() => client.query(`select project_id, lineage_id, root_model_version_id, profile_snapshot,
      fit_result, model_bounds, full_regeneration_slot_id
      from manufacturing.lineage_root_pins where project_id = $1 and lineage_id = $2`,
    [expectedIdentity.projectId, 'lineage-opaque-01']));
    expect(rows.rows).toEqual([{
      project_id: expectedIdentity.projectId,
      lineage_id: 'lineage-opaque-01',
      root_model_version_id: 'model-version-root-01',
      profile_snapshot: profileSnapshot(),
      fit_result: {kind: 'scale', numerator: '2', denominator: '3'},
      model_bounds: modelBounds(),
      full_regeneration_slot_id: 'full-regeneration-slot-opaque-01',
    }]);
  });

  it('replays identical input idempotently without adding another root pin', async ({skip}) => {
    const client = requireDatabase(skip);
    expect(await createPin(client)).toMatchObject({ok: true, outcome: 'created'});
    expect(await createPin(client)).toMatchObject({ok: true, outcome: 'replayed'});
    const result = await asDatabaseOwner(() => client.query('select count(*)::int as count from manufacturing.lineage_root_pins'));
    expect(result.rows).toEqual([{count: 1}]);
  });

  it('rejects conflicting immutable content for an existing Project and lineage', async ({skip}) => {
    const client = requireDatabase(skip);
    expect(await createPin(client)).toMatchObject({ok: true, outcome: 'created'});
    const conflicting = rootPin({profileSnapshot: {...profileSnapshot(), material: 'different material'}});

    expect(await createPin(client, conflicting)).toMatchObject({ok: false, reason: 'conflict'});
    const result = await asDatabaseOwner(() => client.query('select profile_snapshot from manufacturing.lineage_root_pins'));
    expect(result.rows).toEqual([{profile_snapshot: profileSnapshot()}]);
  });

  it('rejects a second root or a reused full-regeneration slot within the same Project', async ({skip}) => {
    const client = requireDatabase(skip);
    expect(await createPin(client)).toMatchObject({ok: true, outcome: 'created'});

    expect(await createPin(client, rootPin({lineageId: 'lineage-other-02'}))).toMatchObject({ok: false, reason: 'conflict'});

    const otherIdentity = {...expectedIdentity, modelVersionId: 'model-version-root-02'};
    const otherPin = rootPin({
      lineageId: 'lineage-other-03',
      rootModelVersionId: otherIdentity.modelVersionId,
      fullRegenerationSlotId: 'full-regeneration-slot-opaque-01',
      profileSnapshot: {...profileSnapshot(), modelVersionId: otherIdentity.modelVersionId},
    });
    const otherBounds = {...modelBounds(), modelVersionId: otherIdentity.modelVersionId};
    const slotConflict = await persistManufacturingLineageRootPin(client, {
      pin: otherPin,
      bounds: otherBounds,
      expected: otherIdentity,
    });
    expect(slotConflict).toMatchObject({ok: false, reason: 'conflict'});
  });

  it('rejects a mismatch between the resolved model, manifest, and root record before persistence', async ({skip}) => {
    const client = requireDatabase(skip);
    const result = await persistManufacturingLineageRootPin(client, {
      pin: rootPin(),
      bounds: modelBounds(),
      expected: {...expectedIdentity, manifestId: 'manifest-different'},
    });

    expect(result).toMatchObject({ok: false, reason: 'identity_mismatch'});
    const rows = await asDatabaseOwner(() => client.query('select count(*)::int as count from manufacturing.lineage_root_pins'));
    expect(rows.rows).toEqual([{count: 0}]);
  });

  it('allows the service-role writer through the RPC and denies direct table SELECT and INSERT', async ({skip}) => {
    const client = requireDatabase(skip);
    const reject = async (sql: string, values: unknown[] = []) => {
      await client.query('savepoint expected_rejection');
      let actualCode: string | undefined;
      try {
        await client.query(sql, values);
      } catch (error) {
        actualCode = (error as {code?: string}).code;
      }
      await client.query('rollback to savepoint expected_rejection');
      await client.query('release savepoint expected_rejection');
      expect(actualCode).toBe('42501');
    };

    await reject('select project_id from manufacturing.lineage_root_pins');
    await reject(`insert into manufacturing.lineage_root_pins
      (project_id, lineage_id, root_model_version_id, profile_snapshot, fit_result, model_bounds, full_regeneration_slot_id)
      values ($1, $2, $3, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, $4)`,
    [expectedIdentity.projectId, 'direct-insert', expectedIdentity.modelVersionId, 'direct-slot']);

    expect(await createPin(client)).toMatchObject({ok: true, outcome: 'created'});
    const rows = await asDatabaseOwner(() => client.query('select count(*)::int as count from manufacturing.lineage_root_pins'));
    expect(rows.rows).toEqual([{count: 1}]);
  });

  it('grants RPC execution only to service_role', async ({skip}) => {
    requireDatabase(skip);
    const privileges = await asDatabaseOwner(() => database!.query(`
      select
        pg_catalog.has_function_privilege('service_role',
          'api.persist_manufacturing_lineage_root_pin(text,text,text,jsonb,jsonb,jsonb,text)'::pg_catalog.regprocedure,
          'EXECUTE') as service_role_can_execute,
        pg_catalog.has_function_privilege('anon',
          'api.persist_manufacturing_lineage_root_pin(text,text,text,jsonb,jsonb,jsonb,text)'::pg_catalog.regprocedure,
          'EXECUTE') as anon_can_execute,
        pg_catalog.has_function_privilege('authenticated',
          'api.persist_manufacturing_lineage_root_pin(text,text,text,jsonb,jsonb,jsonb,text)'::pg_catalog.regprocedure,
          'EXECUTE') as authenticated_can_execute,
        p.prosecdef as is_security_definer,
        p.proconfig as function_settings,
        pg_catalog.pg_get_userbyid(p.proowner) as function_owner,
        (select count(*)::int from pg_catalog.pg_policies
          where schemaname = 'manufacturing' and tablename = 'lineage_root_pins') as client_policy_count,
        (select c.relrowsecurity from pg_catalog.pg_class c
          join pg_catalog.pg_namespace table_schema on table_schema.oid = c.relnamespace
          where table_schema.nspname = 'manufacturing' and c.relname = 'lineage_root_pins') as row_level_security_enabled
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'api' and p.proname = 'persist_manufacturing_lineage_root_pin'
    `));

    expect(privileges.rows).toEqual([{
      service_role_can_execute: true,
      anon_can_execute: false,
      authenticated_can_execute: false,
      is_security_definer: true,
      function_settings: ['search_path=""'],
      function_owner: 'postgres',
      client_policy_count: 0,
      row_level_security_enabled: true,
    }]);
  });

  it('rejects malformed RPC input with the specified SQLSTATE and message', async ({skip}) => {
    const client = requireDatabase(skip);
    await client.query('savepoint invalid_rpc_input');
    let actualCode: string | undefined;
    let actualMessage: string | undefined;
    try {
      await client.query(`select api.persist_manufacturing_lineage_root_pin(
        $1::text, $2::text, $3::text, $4::jsonb, $5::jsonb, $6::jsonb, $7::text
      )`, [
        expectedIdentity.projectId,
        'lineage-invalid-01',
        expectedIdentity.modelVersionId,
        '{}',
        JSON.stringify(rootPin().fitResult),
        JSON.stringify(modelBounds()),
        'slot-invalid-01',
      ]);
    } catch (error) {
      actualCode = (error as {code?: string}).code;
      actualMessage = (error as {message?: string}).message;
    }
    await client.query('rollback to savepoint invalid_rpc_input');
    await client.query('release savepoint invalid_rpc_input');

    expect(actualCode).toBe('22023');
    expect(actualMessage).toBe('invalid_lineage_root_pin');
  });

  it('denies update, delete, and truncate so a stored root pin is immutable', async ({skip}) => {
    const client = requireDatabase(skip);
    expect(await createPin(client)).toMatchObject({ok: true, outcome: 'created'});
    const reject = async (sql: string, values: unknown[] = []) => {
      await asDatabaseOwner(async () => {
        await client.query('savepoint expected_rejection');
        let actualCode: string | undefined;
        try {
          await client.query(sql, values);
        } catch (error) {
          actualCode = (error as {code?: string}).code;
        }
        await client.query('rollback to savepoint expected_rejection');
        await client.query('release savepoint expected_rejection');
        expect(actualCode).toBe('55000');
      });
    };

    await reject('update manufacturing.lineage_root_pins set lineage_id = $2 where project_id = $1', [expectedIdentity.projectId, 'rewritten']);
    await reject('delete from manufacturing.lineage_root_pins where project_id = $1', [expectedIdentity.projectId]);
    await reject('truncate manufacturing.lineage_root_pins');
  });
});
