import type {TargetResolution} from '@/lib/project-target';

export type TargetDisposition = {status: 'available' | 'unavailable' | 'retry'};

export function targetDisposition(
  requestedProjectId: string,
  activeAccountId: string,
  resolution: TargetResolution,
): TargetDisposition {
  if (resolution.outcome === 'unreachable') return {status: 'retry'};
  if (resolution.outcome !== 'resolved') return {status: 'unavailable'};
  if (resolution.projectId !== requestedProjectId || resolution.accountId !== activeAccountId) {
    return {status: 'unavailable'};
  }
  return {status: 'available'};
}
