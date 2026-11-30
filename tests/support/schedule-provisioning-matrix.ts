import scheduleFixture from '@/tests/fixtures/story-1.9-schedule-provisioning.json';

export type ScheduleFixtureState = 'correct' | 'wrong-cron' | 'paused' | 'duplicate' | 'owned-stray' | 'foreign';

export type ScheduleProvisioningCase = {
  id: string;
  initial: {task: string | null; state: ScheduleFixtureState}[];
  /** The write commits, then its response is lost. */
  failAfterWrite?: number;
  /** The selected write fails before it changes remote state. */
  failOnWrite?: number;
};

type ScheduleProvisioningFixture = {
  version: 1;
  cases: ScheduleProvisioningCase[];
};

const fixture = scheduleFixture as ScheduleProvisioningFixture;

if (fixture.version !== 1 || fixture.cases.some(({id, initial, failAfterWrite, failOnWrite}) => !id || (failAfterWrite ?? failOnWrite ?? 0) < 1 || (failAfterWrite !== undefined && failOnWrite !== undefined) || initial.some(({state}) => !['correct', 'wrong-cron', 'paused', 'duplicate', 'owned-stray', 'foreign'].includes(state)))) {
  throw new Error('Invalid Story 1.9 schedule provisioning fixture');
}

export const scheduleProvisioningCases: readonly ScheduleProvisioningCase[] = fixture.cases;
