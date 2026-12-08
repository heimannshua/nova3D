import type {Operation} from '../authority.ts';
import type {SourceAcquisitionCommand} from '../source-acquisition-command.ts';
import {
  handleSourceAcquisitionCommand,
  type SourceAcquisitionHandlerDependencies,
} from '../source-acquisition-handler.ts';
import {
  executeSourceAcquisitionPorts,
  type AuthorizationPortOutcome,
  type JobCreationPortOutcome,
  type ReservationPortOutcome,
  type SourceAcquisitionExecutionInput,
  type SourceAcquisitionExecutionPorts,
} from '../source-acquisition-execution-port.ts';

type SyntheticProject = {
  id: string;
  accountId: string;
  epoch: number;
};

type SyntheticConfirmedRequest = {
  id: string;
  projectId: string;
  accountId: string;
  epoch: number;
};

export type SourceAcquisitionFakeOutcomes = {
  rights: AuthorizationPortOutcome;
  payment: AuthorizationPortOutcome;
  reservation: ReservationPortOutcome;
  job: JobCreationPortOutcome;
};

export type SourceAcquisitionFakePortOptions = {
  operation?: Operation | null;
  project?: SyntheticProject | null;
  confirmedRequest?: SyntheticConfirmedRequest | null;
  registeredPackageIds?: readonly string[];
  outcomes?: Partial<SourceAcquisitionFakeOutcomes>;
};

export type SourceAcquisitionFakePorts = {
  dependencies: SourceAcquisitionHandlerDependencies;
  calls: string[];
  executionInputs: SourceAcquisitionExecutionInput[];
};

const defaultOperation: Operation = {accountId: 'fixture-account', epoch: 7};

function copyOperation(operation: Operation): Operation {
  return {accountId: operation.accountId, epoch: operation.epoch};
}

function copyInput(input: SourceAcquisitionExecutionInput): SourceAcquisitionExecutionInput {
  return {
    command: {...input.command},
    operation: copyOperation(input.operation),
  };
}

/**
 * Creates entirely synthetic handler dependencies and execution ports for unit tests. The default
 * fixtures authorize only fixture-project and fixture-request under fixture-account's live Operation;
 * configured denials and unavailable outcomes are generic and carry no provider or payment details.
 */
export function makeSourceAcquisitionFakePorts(
  options: SourceAcquisitionFakePortOptions = {},
): SourceAcquisitionFakePorts {
  const liveOperation = options.operation === undefined
    ? copyOperation(defaultOperation)
    : options.operation === null ? null : copyOperation(options.operation);
  const fixturePrincipal = liveOperation ?? defaultOperation;
  const project = options.project === undefined
    ? {id: 'fixture-project', ...copyOperation(fixturePrincipal)}
    : options.project === null ? null : {...options.project};
  const confirmedRequest = options.confirmedRequest === undefined
    ? {id: 'fixture-request', projectId: 'fixture-project', ...copyOperation(fixturePrincipal)}
    : options.confirmedRequest === null ? null : {...options.confirmedRequest};
  const outcomes: SourceAcquisitionFakeOutcomes = {
    rights: options.outcomes?.rights ?? {status: 'allowed'},
    payment: options.outcomes?.payment ?? {status: 'allowed'},
    reservation: options.outcomes?.reservation ?? {status: 'reserved'},
    job: options.outcomes?.job ?? {status: 'created'},
  };
  const calls: string[] = [];
  const executionInputs: SourceAcquisitionExecutionInput[] = [];

  const recordOutcome = <T extends SourceAcquisitionFakeOutcomes[keyof SourceAcquisitionFakeOutcomes]>(
    stage: keyof SourceAcquisitionFakeOutcomes,
    outcome: T,
  ): T => {
    calls.push(stage === 'job' ? 'job' : stage === 'reservation' ? 'reservation' : stage);
    return {...outcome};
  };

  const executionPorts: SourceAcquisitionExecutionPorts = {
    checkRights: async (input) => {
      executionInputs.push(copyInput(input));
      return recordOutcome('rights', outcomes.rights);
    },
    checkPayment: async (input) => {
      executionInputs.push(copyInput(input));
      return recordOutcome('payment', outcomes.payment);
    },
    reserve: async (input) => {
      executionInputs.push(copyInput(input));
      return recordOutcome('reservation', outcomes.reservation);
    },
    createJob: async (input) => {
      executionInputs.push(copyInput(input));
      return recordOutcome('job', outcomes.job);
    },
  };

  const dependencies: SourceAcquisitionHandlerDependencies = {
    registeredPackageIds: [...(options.registeredPackageIds ?? ['fixture-package'])],
    requireLiveOperation: async () => {
      calls.push('live-operation');
      return liveOperation === null ? null : copyOperation(liveOperation);
    },
    authorizeProject: async (operation, projectId) => {
      calls.push('authorize-project');
      return project !== null
        && project.id === projectId
        && project.accountId === operation.accountId
        && project.epoch === operation.epoch;
    },
    resolveConfirmedRequest: async (operation, requestId, projectId) => {
      calls.push('resolve-request');
      return confirmedRequest !== null
        && confirmedRequest.id === requestId
        && confirmedRequest.projectId === projectId
        && confirmedRequest.accountId === operation.accountId
        && confirmedRequest.epoch === operation.epoch;
    },
    executeCommand: async (command: SourceAcquisitionCommand, operation) => {
      calls.push('execute');
      return executeSourceAcquisitionPorts({command, operation: copyOperation(operation)}, executionPorts);
    },
  };

  return {dependencies, calls, executionInputs};
}
