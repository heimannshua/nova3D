import {describe, expect, it} from 'vitest';
import {parseSourceAcquisitionCommand} from '@/lib/source-acquisition-command';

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

describe('parseSourceAcquisitionCommand', () => {
  it('accepts each payment and freshness choice independently for registered packages', () => {
    for (const payment of ['free', 'paid'] as const) {
      for (const freshness of ['reuse', 'fresh'] as const) {
        const input = command({payment, freshness});
        expect(parseSourceAcquisitionCommand(input, registeredPackageIds)).toEqual(input);
      }
    }

    expect(parseSourceAcquisitionCommand(command({packageId: 'fixture-incense'}), registeredPackageIds)?.packageId).toBe('fixture-incense');
  });

  it('rejects non-record values', () => {
    for (const input of [undefined, null, true, 1, 'command', [], () => command()]) {
      expect(parseSourceAcquisitionCommand(input, registeredPackageIds), String(input)).toBeNull();
    }
  });

  it.each(['commandId', 'confirmedRequestId', 'projectId', 'packageId', 'payment', 'freshness'] as const)(
    'rejects a missing %s',
    (field) => {
      const input = command();
      delete (input as Record<string, unknown>)[field];
      expect(parseSourceAcquisitionCommand(input, registeredPackageIds)).toBeNull();
    },
  );

  it.each(['commandId', 'confirmedRequestId', 'projectId', 'packageId'] as const)(
    'rejects a blank %s',
    (field) => {
      expect(parseSourceAcquisitionCommand(command({[field]: ' \t\n'}), registeredPackageIds)).toBeNull();
    },
  );

  it('rejects an unregistered package ID', () => {
    expect(parseSourceAcquisitionCommand(command({packageId: 'not-registered'}), registeredPackageIds)).toBeNull();
  });

  it.each([
    ['payment', 'unknown'],
    ['freshness', 'unknown'],
    ['payment', 'reuse'],
    ['freshness', 'paid'],
    ['payment', null],
    ['freshness', undefined],
  ])('rejects an invalid %s value', (field, value) => {
    expect(parseSourceAcquisitionCommand(command({[field]: value}), registeredPackageIds)).toBeNull();
  });

  it.each([
    'accountId',
    'account',
    'operationId',
    'operation',
    'permissionSnapshot',
    'url',
    'editionId',
    'sourceText',
    'sourceBody',
    'providerResult',
    'rightsEvidence',
  ])('rejects caller-supplied %s', (field) => {
    expect(parseSourceAcquisitionCommand(command({[field]: 'untrusted'}), registeredPackageIds)).toBeNull();
  });

  it('rejects any other unknown field', () => {
    expect(parseSourceAcquisitionCommand(command({extra: true}), registeredPackageIds)).toBeNull();
  });

  it('rejects accessor-backed values without evaluating their getters', () => {
    const input = command();
    let getterCalls = 0;
    Object.defineProperty(input, 'commandId', {
      enumerable: true,
      get() {
        getterCalls += 1;
        throw new Error('untrusted getter');
      },
    });

    expect(parseSourceAcquisitionCommand(input, registeredPackageIds)).toBeNull();
    expect(getterCalls).toBe(0);
  });

  it('fails closed when inspecting a hostile proxy throws', () => {
    const input = new Proxy({}, {ownKeys: () => { throw new Error('untrusted proxy'); }});
    expect(parseSourceAcquisitionCommand(input, registeredPackageIds)).toBeNull();
  });

  it('does not accept an invalid registered-package list', () => {
    expect(parseSourceAcquisitionCommand(command(), ['middot', ''])).toBeNull();
    expect(parseSourceAcquisitionCommand(command(), null as unknown as readonly string[])).toBeNull();
  });
});
