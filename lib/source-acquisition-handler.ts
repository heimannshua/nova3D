import type {Operation} from '@/lib/authority';
import {parseSourceAcquisitionCommand, type SourceAcquisitionCommand} from '@/lib/source-acquisition-command';

/** Dependencies are supplied by the caller so this boundary owns no auth, persistence, or provider effects. */
export type SourceAcquisitionHandlerDependencies = {
  registeredPackageIds: readonly string[];
  requireLiveOperation: () => Promise<Operation | null>;
  authorizeProject: (operation: Operation, projectId: string) => Promise<boolean>;
  resolveConfirmedRequest: (operation: Operation, confirmedRequestId: string, projectId: string) => Promise<boolean>;
  executeCommand: (command: SourceAcquisitionCommand, operation: Operation) => Promise<unknown>;
};

export type SourceAcquisitionHandlerResult = {ok: boolean};

function isLiveOperation(value: unknown): value is Operation {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.accountId === 'string' && candidate.accountId.trim() !== '' && Number.isSafeInteger(candidate.epoch) && (candidate.epoch as number) > 0;
}

/**
 * Parse the untrusted command before consulting live authority. A project must be authorized before
 * its opaque confirmed-request ID is resolved, and only the live Operation principal reaches execution.
 * Every failure and success result is deliberately generic; execution results and thrown details stay private.
 */
export async function handleSourceAcquisitionCommand(
  body: unknown,
  dependencies: SourceAcquisitionHandlerDependencies,
): Promise<SourceAcquisitionHandlerResult> {
  try {
    const command = parseSourceAcquisitionCommand(body, dependencies.registeredPackageIds);
    if (command === null) return {ok: false};

    const liveOperation = await dependencies.requireLiveOperation();
    if (!isLiveOperation(liveOperation)) return {ok: false};
    const operation: Operation = {accountId: liveOperation.accountId, epoch: liveOperation.epoch};

    if ((await dependencies.authorizeProject(operation, command.projectId)) !== true) return {ok: false};
    if ((await dependencies.resolveConfirmedRequest(operation, command.confirmedRequestId, command.projectId)) !== true) return {ok: false};

    await dependencies.executeCommand(command, operation);
    return {ok: true};
  } catch {
    return {ok: false};
  }
}
