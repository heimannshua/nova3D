import {describe, expect, it} from 'vitest';
import {handleSourceAcquisitionCommand} from '@/lib/source-acquisition-handler';
import {
  makeSourceAcquisitionFakePorts,
  type SourceAcquisitionFakePortOptions,
} from '@/lib/testing/source-acquisition-fake-ports';

const command = {
  commandId: 'fixture-command',
  confirmedRequestId: 'fixture-request',
  projectId: 'fixture-project',
  packageId: 'fixture-package',
  payment: 'paid',
  freshness: 'fresh',
};

describe('source acquisition fake ports', () => {
  it('runs authorized project and confirmed-request checks before ordered execution', async () => {
    const {dependencies, calls, executionInputs} = makeSourceAcquisitionFakePorts();

    await expect(handleSourceAcquisitionCommand(command, dependencies)).resolves.toEqual({ok: true});

    expect(calls).toEqual(['live-operation', 'authorize-project', 'resolve-request', 'execute', 'rights', 'payment', 'reservation', 'job']);
    expect(executionInputs).toHaveLength(4);
    expect(executionInputs[0]).toMatchObject({
      operation: {accountId: 'fixture-account', epoch: 7},
      command,
    });
  });

  it('treats a repeated command as an idempotent duplicate success', async () => {
    const {dependencies, calls} = makeSourceAcquisitionFakePorts({outcomes: {job: {status: 'duplicate'}}});

    await expect(handleSourceAcquisitionCommand(command, dependencies)).resolves.toEqual({ok: true});
    expect(calls).toEqual(['live-operation', 'authorize-project', 'resolve-request', 'execute', 'rights', 'payment', 'reservation', 'job']);
  });

  it.each([
    ['missing Operation', {operation: null}],
    ['Operation that does not own the project', {project: {id: 'fixture-project', accountId: 'other-account', epoch: 7}}],
    ['wrong project', {project: {id: 'other-project', accountId: 'fixture-account', epoch: 7}}],
    ['unauthorized project', {project: null}],
    ['wrong confirmed request', {confirmedRequest: {id: 'other-request', projectId: 'fixture-project', accountId: 'fixture-account', epoch: 7}}],
    ['unavailable confirmed request', {confirmedRequest: null}],
  ] satisfies Array<[string, SourceAcquisitionFakePortOptions]>)('fails closed for a %s without execution', async (_label, options) => {
    const {dependencies, calls} = makeSourceAcquisitionFakePorts(options);

    await expect(handleSourceAcquisitionCommand(command, dependencies)).resolves.toEqual({ok: false});
    expect(calls).not.toContain('rights');
    expect(calls).not.toContain('payment');
    expect(calls).not.toContain('reservation');
    expect(calls).not.toContain('job');
  });

  it.each([
    ['rights denial', {rights: {status: 'denied'}}, ['live-operation', 'authorize-project', 'resolve-request', 'execute', 'rights']],
    ['payment denial', {payment: {status: 'denied'}}, ['live-operation', 'authorize-project', 'resolve-request', 'execute', 'rights', 'payment']],
    ['reservation unavailability', {reservation: {status: 'unavailable'}}, ['live-operation', 'authorize-project', 'resolve-request', 'execute', 'rights', 'payment', 'reservation']],
    ['Job creation failure', {job: {status: 'unavailable'}}, ['live-operation', 'authorize-project', 'resolve-request', 'execute', 'rights', 'payment', 'reservation', 'job']],
  ] as const)('fails closed on %s and stops at that stage', async (_label, outcomes, expectedCalls) => {
    const {dependencies, calls} = makeSourceAcquisitionFakePorts({outcomes});

    await expect(handleSourceAcquisitionCommand(command, dependencies)).resolves.toEqual({ok: false});
    expect(calls).toEqual(expectedCalls);
  });

  it('does not expose synthetic private details from a failed execution port', async () => {
    const {dependencies} = makeSourceAcquisitionFakePorts({
      outcomes: {payment: {status: 'unavailable'}},
    });

    await expect(handleSourceAcquisitionCommand(command, dependencies)).resolves.toEqual({ok: false});
  });
});
