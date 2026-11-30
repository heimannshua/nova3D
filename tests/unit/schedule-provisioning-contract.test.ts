import {describe, expect, it} from 'vitest';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {jobsPath, scheduleRegistry} from '@/lib/schedules';
import {scheduleProvisioningCases, type ScheduleFixtureState} from '@/tests/support/schedule-provisioning-matrix';

const instanceId = '3f0d6c1e-8a52-4c1b-9d57-2b6a1f0e7c44';
const origin = 'https://nova3d-staging.vercel.app';
const env = {
  QSTASH_URL: 'https://qstash-us-east-1.upstash.io',
  QSTASH_TOKEN: 'fixture-token-never-used-for-network',
  APP_ORIGIN: origin,
  INSTANCE_ID: instanceId,
  APP_ENV: 'staging',
};

type LiveSchedule = {
  scheduleId: string;
  cron: string;
  destination: string;
  method: string;
  body: string;
  isPaused: boolean;
};

type CreateRequest = {
  scheduleId?: string;
  cron: string;
  destination: string;
  method: string;
  body: string;
};

function initialSchedules(initial: {task: string | null; state: ScheduleFixtureState}[]): LiveSchedule[] {
  const occurrences = new Map<string, number>();
  return initial.map(({task, state}, index) => {
    const entry = task === null ? undefined : scheduleRegistry.find((candidate) => candidate.task === task);
    if (task !== null && !entry) throw new Error(`Unknown fixture task: ${task}`);
    const key = state === 'foreign' ? 'foreign' : task ?? 'owned-stray';
    const occurrence = occurrences.get(key) ?? 0;
    occurrences.set(key, occurrence + 1);
    if (state === 'duplicate' && occurrence === 0) throw new Error(`Fixture duplicate has no first schedule: ${key}`);
    if (state !== 'duplicate' && occurrence > 0) throw new Error(`Fixture repeats ${key} without marking it duplicate`);
    const isUnowned = state === 'owned-stray' || state === 'foreign';
    if (isUnowned !== (task === null)) throw new Error(`Fixture task/state mismatch at row ${index}`);
    const scheduleId = `scd_${key}${state === 'duplicate' ? '_duplicate' : ''}`;
    return {
      scheduleId,
      cron: state === 'wrong-cron' ? '17 4 * * *' : state === 'foreign' ? '13 2 * * *' : entry?.cron ?? '* * * * *',
      destination: state === 'foreign' ? 'https://remote.example/api/maintenance' : `${origin}${jobsPath}`,
      method: state === 'foreign' ? 'PATCH' : 'POST',
      body: entry ? JSON.stringify({task: entry.task, instance: instanceId}) : state === 'foreign' ? '{"task":"remote-maintenance","instance":"foreign-instance","marker":"preserve-me"}' : 'not-json',
      isPaused: state === 'paused' || state === 'foreign',
    };
  });
}

function fakeClient(live: LiveSchedule[], failure: {failAfterWrite?: number; failOnWrite?: number}) {
  let writes = 0;
  let attempts = 0;
  let failed = false;
  const operations: {kind: string; scheduleId: string}[] = [];
  const beforeWrite = (kind: string, scheduleId: string) => {
    operations.push({kind, scheduleId});
    attempts += 1;
    if (!failed && failure.failOnWrite === attempts) {
      failed = true;
      throw Object.assign(new Error('simulated schedule write failure'), {name: 'QstashError'});
    }
  };
  const afterWrite = () => {
    writes += 1;
    if (!failed && failure.failAfterWrite === writes) {
      failed = true;
      throw Object.assign(new Error('simulated lost write response'), {name: 'QstashError'});
    }
  };
  return {
    live,
    operations,
    get writes() {
      return writes;
    },
    schedules: {
      list: async () => live.map((schedule) => ({...schedule})),
      create: async (request: CreateRequest) => {
        const existing = request.scheduleId ? live.find(({scheduleId}) => scheduleId === request.scheduleId) : undefined;
        const scheduleId = request.scheduleId ?? `scd_created_${writes + 1}`;
        beforeWrite('create', scheduleId);
        const schedule = {
          scheduleId,
          cron: request.cron,
          destination: request.destination,
          method: request.method,
          body: request.body,
          isPaused: existing?.isPaused ?? false,
        };
        if (existing) Object.assign(existing, schedule);
        else live.push(schedule);
        afterWrite();
        return {scheduleId: schedule.scheduleId};
      },
      delete: async (scheduleId: string) => {
        beforeWrite('delete', scheduleId);
        const index = live.findIndex((schedule) => schedule.scheduleId === scheduleId);
        if (index >= 0) live.splice(index, 1);
        afterWrite();
      },
      resume: async ({schedule}: {schedule: string}) => {
        beforeWrite('resume', schedule);
        const match = live.find(({scheduleId}) => scheduleId === schedule);
        if (match) match.isPaused = false;
        afterWrite();
      },
    },
  };
}

const scriptPath = resolve(import.meta.dirname, '../../scripts/schedules.mjs');
const loadScript = async () => (await import(pathToFileURL(scriptPath).href)) as {
  run(argv: string[], deps: {env: typeof env; client: ReturnType<typeof fakeClient>; out: (line: string) => void; err: (line: string) => void}): Promise<number>;
};

describe('Story 1.9 schedule provisioning recovers from a partially completed apply', () => {
  it.each(scheduleProvisioningCases.filter(({id}) => id !== 'foreign-row-survives-owned-retry'))('$id: a rerun converges after a committed write loses its response', async (scenario) => {
    const client = fakeClient(initialSchedules(scenario.initial), {failAfterWrite: scenario.failAfterWrite});
    const output: string[] = [];
    const deps = {env, client, out: (line: string) => output.push(line), err: (line: string) => output.push(line)};
    const script = await loadScript();

    expect(await script.run(['apply', '--confirm', 'staging'], deps)).toBe(1);
    expect(client.writes).toBe(scenario.failAfterWrite);
    expect(output.join('\n')).toContain('QstashError');

    expect(await script.run(['apply', '--confirm', 'staging'], deps)).toBe(0);
    expect(await script.run(['check'], deps)).toBe(0);

    expect(client.live).toHaveLength(scheduleRegistry.length);
    expect(client.live.map(({body}) => JSON.parse(body).task).sort()).toEqual(scheduleRegistry.map(({task}) => task).sort());
    expect(client.live.every(({destination}) => destination === `${origin}${jobsPath}`)).toBe(true);
    expect(client.live.every(({isPaused}) => !isPaused)).toBe(true);
  });

  it('keeps a foreign schedule byte-for-byte unchanged and reports it after an owned write fails and the explicit retry', async () => {
    const scenario = scheduleProvisioningCases.find(({id}) => id === 'foreign-row-survives-owned-retry');
    if (!scenario) throw new Error('Missing foreign schedule recovery case');
    const client = fakeClient(initialSchedules(scenario.initial), {failOnWrite: scenario.failOnWrite});
    const foreignBefore = {...client.live.find(({scheduleId}) => scheduleId === 'scd_foreign')!};
    const output: string[] = [];
    const deps = {env, client, out: (line: string) => output.push(line), err: (line: string) => output.push(line)};
    const script = await loadScript();

    expect(await script.run(['apply', '--confirm', 'staging'], deps)).toBe(1);
    expect(client.writes).toBe(1);
    expect(client.operations.map(({scheduleId}) => scheduleId)).toEqual(['scd_dormant-identity-purge', 'scd_ledger-relay']);
    expect(client.live.find(({scheduleId}) => scheduleId === foreignBefore.scheduleId)).toEqual(foreignBefore);
    expect(output.join('\n')).toContain('QstashError');

    output.length = 0;
    expect(await script.run(['apply', '--confirm', 'staging'], deps)).toBe(1);
    expect(output.join('\n')).toContain(`unregistered: ${foreignBefore.scheduleId}`);
    expect(client.live.find(({scheduleId}) => scheduleId === foreignBefore.scheduleId)).toEqual(foreignBefore);
    expect(client.operations.some(({scheduleId}) => scheduleId === foreignBefore.scheduleId)).toBe(false);
    expect(client.operations.filter(({scheduleId}) => scheduleId === 'scd_dormant-identity-purge')).toHaveLength(1);
    expect(client.operations.filter(({scheduleId}) => scheduleId === 'scd_ledger-relay')).toHaveLength(2);
    expect(client.writes).toBe(2);
    expect(client.live.filter(({body}) => scheduleRegistry.some(({task}) => JSON.parse(body).task === task))).toHaveLength(scheduleRegistry.length);

    output.length = 0;
    expect(await script.run(['check'], deps)).toBe(1);
    expect(output.join('\n')).toContain(`unregistered: ${foreignBefore.scheduleId}`);
  });
});
