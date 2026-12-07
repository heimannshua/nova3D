import {describe, expect, it} from 'vitest';
import type {Operation} from '@/lib/authority';
import type {SourceAcquisitionCommand} from '@/lib/source-acquisition-command';
import {
  executeSourceAcquisitionPorts,
  type SourceAcquisitionExecutionInput,
  type SourceAcquisitionExecutionPorts,
} from '@/lib/source-acquisition-execution-port';

const operation: Operation = {accountId: 'live-account', epoch: 7};

const command: SourceAcquisitionCommand = {
  commandId: 'command-1',
  confirmedRequestId: 'request-1',
  projectId: 'project-1',
  packageId: 'middot',
  payment: 'paid',
  freshness: 'fresh',
};

const input: SourceAcquisitionExecutionInput = {command, operation};

function makePorts(overrides: Partial<SourceAcquisitionExecutionPorts> = {}) {
  const calls: string[] = [];
  const seen: SourceAcquisitionExecutionInput[] = [];
  const ports: SourceAcquisitionExecutionPorts = {
    checkRights: async (actual) => {
      calls.push('rights');
      seen.push(actual);
      return overrides.checkRights ? overrides.checkRights(actual) : {status: 'allowed'};
    },
    checkPayment: async (actual) => {
      calls.push('payment');
      seen.push(actual);
      return overrides.checkPayment ? overrides.checkPayment(actual) : {status: 'allowed'};
    },
    reserve: async (actual) => {
      calls.push('reservation');
      seen.push(actual);
      return overrides.reserve ? overrides.reserve(actual) : {status: 'reserved'};
    },
    createJob: async (actual) => {
      calls.push('job');
      seen.push(actual);
      return overrides.createJob ? overrides.createJob(actual) : {status: 'created'};
    },
  };
  return {ports, calls, seen};
}

describe('executeSourceAcquisitionPorts', () => {
  it('runs the approved port sequence with only the validated command and live Operation', async () => {
    const {ports, calls, seen} = makePorts();

    await expect(executeSourceAcquisitionPorts(input, ports)).resolves.toEqual({kind: 'created'});

    expect(calls).toEqual(['rights', 'payment', 'reservation', 'job']);
    expect(seen).toEqual([input, input, input, input]);
  });

  it.each([
    ['Account', {accountId: 'caller-account'}],
    ['Operation', {operation: {accountId: 'caller-account', epoch: 1}}],
    ['permission snapshot', {permissionSnapshot: {allowed: true}}],
    ['URL', {url: 'https://attacker.invalid'}],
    ['source body', {sourceText: 'caller supplied text'}],
    ['provider result', {providerResult: {text: 'untrusted'}}],
    ['rights evidence', {rightsEvidence: {verified: true}}],
  ])('rejects caller-supplied %s fields before invoking ports', async (_label, forbidden) => {
    const {ports, calls} = makePorts();
    const invalid = {...input, command: {...command, ...forbidden}};

    await expect(executeSourceAcquisitionPorts(invalid, ports)).resolves.toEqual({kind: 'invalid'});
    expect(calls).toEqual([]);
  });

  it.each([
    ['rights', 'denied', ['rights'], {kind: 'denied', stage: 'rights'}],
    ['rights', 'unavailable', ['rights'], {kind: 'unavailable', stage: 'rights'}],
    ['payment', 'denied', ['rights', 'payment'], {kind: 'denied', stage: 'payment'}],
    ['payment', 'unavailable', ['rights', 'payment'], {kind: 'unavailable', stage: 'payment'}],
    ['reservation', 'denied', ['rights', 'payment', 'reservation'], {kind: 'denied', stage: 'reservation'}],
    ['reservation', 'unavailable', ['rights', 'payment', 'reservation'], {kind: 'unavailable', stage: 'reservation'}],
    ['job', 'denied', ['rights', 'payment', 'reservation', 'job'], {kind: 'denied', stage: 'job'}],
    ['job', 'unavailable', ['rights', 'payment', 'reservation', 'job'], {kind: 'unavailable', stage: 'job'}],
  ] as const)('stops after %s is %s', async (stage, status, expectedCalls, expectedResult) => {
    const overrides: Partial<SourceAcquisitionExecutionPorts> = {
      ...(stage === 'rights' && {checkRights: async () => ({status})}),
      ...(stage === 'payment' && {checkPayment: async () => ({status})}),
      ...(stage === 'reservation' && {reserve: async () => ({status})}),
      ...(stage === 'job' && {createJob: async () => ({status})}),
    } as Partial<SourceAcquisitionExecutionPorts>;
    const {ports, calls} = makePorts(overrides);

    await expect(executeSourceAcquisitionPorts(input, ports)).resolves.toEqual(expectedResult);
    expect(calls).toEqual(expectedCalls);
  });

  it('surfaces a duplicate command without treating it as a new Job', async () => {
    const {ports, calls} = makePorts({createJob: async () => ({status: 'duplicate'})});

    await expect(executeSourceAcquisitionPorts(input, ports)).resolves.toEqual({kind: 'duplicate'});
    expect(calls).toEqual(['rights', 'payment', 'reservation', 'job']);
  });

  it('fails closed when a port throws or returns an open outcome', async () => {
    const thrown = makePorts({checkPayment: async () => { throw new Error('private quote details'); }});
    await expect(executeSourceAcquisitionPorts(input, thrown.ports)).resolves.toEqual({kind: 'unavailable', stage: 'payment'});
    expect(thrown.calls).toEqual(['rights', 'payment']);

    const open = makePorts({checkRights: async () => ({status: 'allowed', providerResult: 'private'} as never)});
    await expect(executeSourceAcquisitionPorts(input, open.ports)).resolves.toEqual({kind: 'unavailable', stage: 'rights'});
    expect(open.calls).toEqual(['rights']);
  });

  it('rejects extra trusted-context fields before invoking ports', async () => {
    const {ports, calls} = makePorts();
    const invalid = {...input, operation: {...operation, permissionSnapshot: {allowed: true}}};

    await expect(executeSourceAcquisitionPorts(invalid, ports)).resolves.toEqual({kind: 'invalid'});
    expect(calls).toEqual([]);
  });
});
