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
    const key = task ?? 'owned-stray';
    const occurrence = occurrences.get(key) ?? 0;
    occurrences.set(key, occurrence + 1);
    if (state === 'duplicate' && occurrence === 0) throw new Error(`Fixture duplicate has no first schedule: ${key}`);
    if (state !== 'duplicate' && occurrence > 0) throw new Error(`Fixture repeats ${key} without marking it duplicate`);
    const isStray = state === 'owned-stray';
    if (isStray !== (task === null)) throw new Error(`Fixture task/state mismatch at row ${index}`);
    const scheduleId = `scd_${key}${state === 'duplicate' ? '_duplicate' : ''}`;
    return {
      scheduleId,
      cron: state === 'wrong-cron' ? '17 4 * * *' : entry?.cron ?? '* * * * *',
      destination: `${origin}${jobsPath}`,
      method: 'POST',
      body: entry ? JSON.stringify({task: entry.task, instance: instanceId}) : 'not-json',
      isPaused: state === 'paused',
    };
  });
}

function fakeClient(live: LiveSchedule[], failAfterWrite: number) {
  let writes = 0;
  let failed = false;
  const afterWrite = () => {
    writes += 1;
    if (!failed && writes === failAfterWrite) {
      failed = true;
      throw Object.assign(new Error('simulated lost write response'), {name: 'QstashError'});
    }
  };
  return {
    live,
    get writes() {
      return writes;
    },
    schedules: {
      list: async () => live.map((schedule) => ({...schedule})),
      create: async (request: CreateRequest) => {
        const existing = request.scheduleId ? live.find(({scheduleId}) => scheduleId === request.scheduleId) : undefined;
        const schedule = {
          scheduleId: request.scheduleId ?? `scd_created_${writes + 1}`,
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
        const index = live.findIndex((schedule) => schedule.scheduleId === scheduleId);
        if (index >= 0) live.splice(index, 1);
        afterWrite();
      },
      resume: async ({schedule}: {schedule: string}) => {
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
  it.each(scheduleProvisioningCases)('$id: a rerun converges after a committed write loses its response', async (scenario) => {
    const client = fakeClient(initialSchedules(scenario.initial), scenario.failAfterWrite);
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
});
