import {describe, expect, it} from 'vitest';
import {handleSourceAcquisitionCommand, type SourceAcquisitionHandlerDependencies} from '@/lib/source-acquisition-handler';
import type {SourceAcquisitionCommand} from '@/lib/source-acquisition-command';
import type {Operation} from '@/lib/authority';

const operation: Operation = {accountId: 'live-account', epoch: 7};
const registeredPackageIds = ['middot', 'fixture-incense'];

const command = (patch: Record<string, unknown> = {}) => ({
  commandId: 'command-1',
  confirmedRequestId: 'request-1',
  projectId: 'project-1',
  packageId: 'middot',
  payment: 'free',
  freshness: 'reuse',
  ...patch,
});

function dependencies(overrides: Partial<SourceAcquisitionHandlerDependencies> = {}) {
  const calls: string[] = [];
  const seen: {command?: SourceAcquisitionCommand; operation?: Operation} = {};
  const deps: SourceAcquisitionHandlerDependencies = {
    registeredPackageIds,
    requireLiveOperation: async () => {
      calls.push('live');
      return operation;
    },
    authorizeProject: async (actualOperation, projectId) => {
      calls.push('authorize');
      expect(actualOperation).toEqual(operation);
      expect(projectId).toBe('project-1');
      return true;
    },
    resolveConfirmedRequest: async (actualOperation, confirmedRequestId) => {
      calls.push('resolve');
      expect(actualOperation).toEqual(operation);
      expect(confirmedRequestId).toBe('request-1');
      return true;
    },
    executeCommand: async (actualCommand, actualOperation) => {
      calls.push('execute');
      seen.command = actualCommand;
      seen.operation = actualOperation;
      return {kind: 'created'};
    },
    ...overrides,
  };
  return {deps, calls, seen};
}

describe('handleSourceAcquisitionCommand', () => {
  it('parses each independent payment and freshness choice, authorizes before resolving, and executes with the parsed command and live principal', async () => {
    for (const payment of ['free', 'paid'] as const) {
      for (const freshness of ['reuse', 'fresh'] as const) {
        const {deps, calls, seen} = dependencies();
        const input = command({payment, freshness});

        await expect(handleSourceAcquisitionCommand(input, deps)).resolves.toEqual({ok: true});
        expect(calls).toEqual(['live', 'authorize', 'resolve', 'execute']);
        expect(seen.command).toEqual(input);
        expect(seen.operation).toEqual(operation);
      }
    }
  });

  it.each([
    ['malformed command', command({payment: 'unknown'})],
    ['Account', command({accountId: 'spoofed-account'})],
    ['Operation', command({operation: {accountId: 'spoofed-account', epoch: 1}})],
    ['permission', command({permission: 'admin'})],
    ['URL', command({url: 'https://attacker.invalid'})],
    ['edition', command({editionId: 'spoofed-edition'})],
    ['source', command({sourceText: 'spoofed source'})],
    ['provider', command({provider: 'spoofed-provider'})],
    ['rights', command({rightsEvidence: 'spoofed-rights'})],
  ])('fails closed for a %s before consulting live dependencies', async (_label, input) => {
    const {deps, calls} = dependencies();
    await expect(handleSourceAcquisitionCommand(input, deps)).resolves.toEqual({ok: false});
    expect(calls).toEqual([]);
  });

  it('stops after the live Operation is absent or malformed', async () => {
    for (const liveOperation of [null, {accountId: ' ', epoch: 7}, {accountId: 'live-account', epoch: 0}] as const) {
      const {deps, calls} = dependencies({requireLiveOperation: async () => {
        calls.push('live');
        return liveOperation as Operation | null;
      }});
      await expect(handleSourceAcquisitionCommand(command(), deps)).resolves.toEqual({ok: false});
      expect(calls).toEqual(['live']);
    }
  });

  it('projects the returned live Operation to its minimal account and epoch principal', async () => {
    const {deps, seen} = dependencies({
      requireLiveOperation: async () => ({...operation, rightsEvidence: 'must not propagate'}) as Operation,
    });
    await expect(handleSourceAcquisitionCommand(command(), deps)).resolves.toEqual({ok: true});
    expect(seen.operation).toEqual(operation);
  });

  it('does not resolve a confirmed request or execute when project authorization is denied', async () => {
    const {deps, calls} = dependencies({authorizeProject: async () => {
      calls.push('authorize');
      return false;
    }});
    await expect(handleSourceAcquisitionCommand(command(), deps)).resolves.toEqual({ok: false});
    expect(calls).toEqual(['live', 'authorize']);
  });

  it('does not execute when the confirmed request is unavailable', async () => {
    const {deps, calls} = dependencies({resolveConfirmedRequest: async () => {
      calls.push('resolve');
      return false;
    }});
    await expect(handleSourceAcquisitionCommand(command(), deps)).resolves.toEqual({ok: false});
    expect(calls).toEqual(['live', 'authorize', 'resolve']);
  });

  it.each(['requireLiveOperation', 'authorizeProject', 'resolveConfirmedRequest', 'executeCommand'] as const)(
    'returns a generic failure when %s throws and does not expose exception details',
    async (dependency) => {
      const {deps, calls} = dependencies({
        [dependency]: async (..._args: unknown[]) => {
          calls.push(dependency);
          throw new Error('private source and rights details');
        },
      } as Partial<SourceAcquisitionHandlerDependencies>);
      await expect(handleSourceAcquisitionCommand(command(), deps)).resolves.toEqual({ok: false});
      if (dependency === 'executeCommand') {
        expect(calls).toEqual(['live', 'authorize', 'resolve', 'executeCommand']);
      } else {
        expect(calls).not.toContain('execute');
      }
    },
  );

  it('does not return details produced by execution', async () => {
    const {deps} = dependencies();
    await expect(handleSourceAcquisitionCommand(command(), deps)).resolves.toEqual({ok: true});
  });

  it.each([
    ['created', {kind: 'created'}],
    ['duplicate', {kind: 'duplicate'}],
  ])('maps a %s execution outcome to generic success', async (_label, result) => {
    const {deps} = dependencies({executeCommand: async () => result});
    await expect(handleSourceAcquisitionCommand(command(), deps)).resolves.toEqual({ok: true});
  });

  it.each([
    ['denied', {kind: 'denied', stage: 'rights'}],
    ['unavailable', {kind: 'unavailable', stage: 'job'}],
    ['invalid', {kind: 'invalid'}],
    ['unknown', {kind: 'unexpected', provider: 'private-provider'}],
    ['malformed success', {kind: 'created', provider: 'private-provider'}],
    ['malformed stage', {kind: 'denied', stage: 'unknown'}],
  ])('maps a %s execution outcome to generic failure without details', async (_label, result) => {
    const {deps} = dependencies({executeCommand: async () => result});
    await expect(handleSourceAcquisitionCommand(command(), deps)).resolves.toEqual({ok: false});
  });
});
