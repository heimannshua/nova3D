import type {Operation} from './authority.ts';
import type {SourceAcquisitionCommand} from './source-acquisition-command.ts';

export type SourceAcquisitionExecutionInput = {
  command: SourceAcquisitionCommand;
  operation: Operation;
};

export type AuthorizationPortOutcome =
  | {status: 'allowed'}
  | {status: 'denied'}
  | {status: 'unavailable'};

export type ReservationPortOutcome =
  | {status: 'reserved'}
  | {status: 'denied'}
  | {status: 'unavailable'};

export type JobCreationPortOutcome =
  | {status: 'created'}
  | {status: 'duplicate'}
  | {status: 'denied'}
  | {status: 'unavailable'};

export type SourceAcquisitionExecutionPorts = {
  checkRights: (input: SourceAcquisitionExecutionInput) => Promise<AuthorizationPortOutcome>;
  checkPayment: (input: SourceAcquisitionExecutionInput) => Promise<AuthorizationPortOutcome>;
  reserve: (input: SourceAcquisitionExecutionInput) => Promise<ReservationPortOutcome>;
  createJob: (input: SourceAcquisitionExecutionInput) => Promise<JobCreationPortOutcome>;
};

export type SourceAcquisitionExecutionResult =
  | {kind: 'invalid'}
  | {kind: 'created'}
  | {kind: 'duplicate'}
  | {kind: 'denied'; stage: ExecutionStage}
  | {kind: 'unavailable'; stage: ExecutionStage};

type ExecutionStage = 'rights' | 'payment' | 'reservation' | 'job';

const commandFields = ['commandId', 'confirmedRequestId', 'projectId', 'packageId', 'payment', 'freshness'];
const inputFields = ['command', 'operation'];
const operationFields = ['accountId', 'epoch'];
const portFields = ['checkRights', 'checkPayment', 'reserve', 'createJob'];

function exactDataRecord(value: unknown, fields: readonly string[]): Record<string, unknown> | null {
  try {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;

    const keys = Reflect.ownKeys(value);
    if (keys.length !== fields.length || keys.some((key) => typeof key !== 'string' || !fields.includes(key))) return null;

    const descriptors = Object.getOwnPropertyDescriptors(value);
    const result: Record<string, unknown> = Object.create(null);
    for (const field of fields) {
      const descriptor = descriptors[field];
      if (!descriptor || !descriptor.enumerable || !('value' in descriptor)) return null;
      result[field] = descriptor.value;
    }
    return result;
  } catch {
    return null;
  }
}

function nonblank(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function validatedInput(value: unknown): SourceAcquisitionExecutionInput | null {
  const outer = exactDataRecord(value, inputFields);
  if (!outer) return null;
  const command = exactDataRecord(outer.command, commandFields);
  const operation = exactDataRecord(outer.operation, operationFields);
  if (!command || !operation) return null;

  if (!nonblank(command.commandId)
    || !nonblank(command.confirmedRequestId)
    || !nonblank(command.projectId)
    || !nonblank(command.packageId)
    || (command.payment !== 'free' && command.payment !== 'paid')
    || (command.freshness !== 'reuse' && command.freshness !== 'fresh')) return null;
  if (!nonblank(operation.accountId)
    || typeof operation.epoch !== 'number'
    || !Number.isSafeInteger(operation.epoch)
    || operation.epoch < 1) return null;

  return {
    command: {
      commandId: command.commandId,
      confirmedRequestId: command.confirmedRequestId,
      projectId: command.projectId,
      packageId: command.packageId,
      payment: command.payment,
      freshness: command.freshness,
    } as SourceAcquisitionCommand,
    operation: {accountId: operation.accountId, epoch: operation.epoch} as Operation,
  };
}

function validatedPortSet(value: unknown): SourceAcquisitionExecutionPorts | null {
  const ports = exactDataRecord(value, portFields);
  if (!ports || !portFields.every((field) => typeof ports[field] === 'function')) return null;
  return {
    checkRights: ports.checkRights as SourceAcquisitionExecutionPorts['checkRights'],
    checkPayment: ports.checkPayment as SourceAcquisitionExecutionPorts['checkPayment'],
    reserve: ports.reserve as SourceAcquisitionExecutionPorts['reserve'],
    createJob: ports.createJob as SourceAcquisitionExecutionPorts['createJob'],
  };
}

function copyInput(input: SourceAcquisitionExecutionInput): SourceAcquisitionExecutionInput {
  return {
    command: {...input.command},
    operation: {...input.operation},
  };
}

function statusOf(value: unknown, allowed: readonly string[]): string | null {
  const record = exactDataRecord(value, ['status']);
  return record && typeof record.status === 'string' && allowed.includes(record.status) ? record.status : null;
}

async function runPort(
  stage: ExecutionStage,
  invoke: () => Promise<unknown>,
  allowed: readonly string[],
): Promise<{status: string} | {kind: 'denied' | 'unavailable'; stage: ExecutionStage}> {
  try {
    const status = statusOf(await invoke(), allowed);
    if (status === 'denied' || status === 'unavailable') return {kind: status, stage};
    if (status !== null) return {status};
  } catch {
    // Port exceptions are deliberately reduced to a safe closed outcome.
  }
  return {kind: 'unavailable', stage};
}

/**
 * Runs the injected effects in their approved order. The caller supplies only the command already
 * parsed by the command boundary and the live Operation established by the handler; every effect
 * receives a fresh, exact-shape copy. This module owns no provider, persistence, payment, or route
 * implementation.
 */
export async function executeSourceAcquisitionPorts(
  value: unknown,
  portsValue: SourceAcquisitionExecutionPorts,
): Promise<SourceAcquisitionExecutionResult> {
  const input = validatedInput(value);
  if (!input) return {kind: 'invalid'};
  const ports = validatedPortSet(portsValue);
  if (!ports) return {kind: 'unavailable', stage: 'rights'};

  const rights = await runPort('rights', () => ports.checkRights(copyInput(input)), ['allowed', 'denied', 'unavailable']);
  if ('kind' in rights) return rights;

  const payment = await runPort('payment', () => ports.checkPayment(copyInput(input)), ['allowed', 'denied', 'unavailable']);
  if ('kind' in payment) return payment;

  const reservation = await runPort('reservation', () => ports.reserve(copyInput(input)), ['reserved', 'denied', 'unavailable']);
  if ('kind' in reservation) return reservation;

  const job = await runPort('job', () => ports.createJob(copyInput(input)), ['created', 'duplicate', 'denied', 'unavailable']);
  if ('kind' in job) return job;
  return {kind: job.status as 'created' | 'duplicate'};
}
