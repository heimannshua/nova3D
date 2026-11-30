export type AccountSnapshot = {
  accountId: string;
  status: 'permitted_local' | 'locked_disabled' | 'tombstoned';
  revision: string;
  authorizationEpoch: string | null;
};

export type ProjectSnapshot = {
  accountId: string;
  projectId: string;
  status: 'permitted_local' | 'tombstoned';
  revision: string;
};

export type OfflineAuthorityState = { account: AccountSnapshot; project: ProjectSnapshot };

export type OfflineAuthorityObservation =
  | { scope: 'account'; accountId: string; status: 'active' | 'disabled' | 'deleted'; revision: string; authorizationEpoch: string | null }
  | { scope: 'project'; accountId: string; projectId: string; status: 'active' | 'deleted'; revision: string }
  | { scope: 'neutral'; reason: 'unknown_handle' | 'timeout' | 'offline' | 'jwt_refresh' | 'account_switch' };

export type PurgeObligation =
  | { scope: 'account'; accountId: string }
  | { scope: 'project'; accountId: string; projectId: string }
  | null;

export type OfflineAuthorityTransition = {
  next: OfflineAuthorityState;
  effective: 'permitted_local' | 'locked_disabled' | 'tombstoned';
  purgeRequired: PurgeObligation;
};

const canonicalUnsignedDecimal = /^(0|[1-9][0-9]*)$/;

function compareDecimal(left: string, right: string): number | null {
  if (!canonicalUnsignedDecimal.test(left) || !canonicalUnsignedDecimal.test(right)) return null;
  if (left.length !== right.length) return left.length < right.length ? -1 : 1;
  return left === right ? 0 : left < right ? -1 : 1;
}

function validEpoch(epoch: string | null): epoch is string {
  return typeof epoch === 'string' && canonicalUnsignedDecimal.test(epoch);
}

function purgeFor(next: OfflineAuthorityState): PurgeObligation {
  if (next.account.status === 'tombstoned') return {scope: 'account', accountId: next.account.accountId};
  if (next.project.status === 'tombstoned') return {scope: 'project', accountId: next.project.accountId, projectId: next.project.projectId};
  return null;
}

export function reduceOfflineAuthority(state: OfflineAuthorityState, observation: OfflineAuthorityObservation): OfflineAuthorityTransition {
  let account = state.account;
  let project = state.project;

  if (observation.scope === 'account' && observation.accountId === account.accountId && account.status !== 'tombstoned') {
    const order = compareDecimal(observation.revision, account.revision);
    if (order !== null && order >= 0) {
      if (observation.status === 'deleted') {
        account = {...account, status: 'tombstoned', revision: order > 0 ? observation.revision : account.revision};
      } else if (observation.status === 'disabled') {
        if (account.status === 'permitted_local') {
          account = {...account, status: 'locked_disabled', revision: order > 0 ? observation.revision : account.revision, authorizationEpoch: validEpoch(observation.authorizationEpoch) ? observation.authorizationEpoch : null};
        } else if (account.status === 'locked_disabled' && order === 0 && account.authorizationEpoch === null && validEpoch(observation.authorizationEpoch)) {
          account = {...account, authorizationEpoch: observation.authorizationEpoch};
        } else if (account.status === 'locked_disabled' && order > 0) {
          account = {...account, revision: observation.revision, authorizationEpoch: validEpoch(observation.authorizationEpoch) ? observation.authorizationEpoch : null};
        }
      } else if (account.status === 'locked_disabled' && order > 0 && validEpoch(observation.authorizationEpoch) && validEpoch(account.authorizationEpoch) && compareDecimal(observation.authorizationEpoch, account.authorizationEpoch) === 1) {
        account = {...account, status: 'permitted_local', revision: observation.revision, authorizationEpoch: observation.authorizationEpoch};
      } else if (account.status === 'permitted_local' && order > 0) {
        account = {...account, revision: observation.revision, authorizationEpoch: validEpoch(observation.authorizationEpoch) ? observation.authorizationEpoch : account.authorizationEpoch};
      }
    }
  } else if (observation.scope === 'project' && observation.accountId === project.accountId && observation.projectId === project.projectId && account.status !== 'tombstoned' && project.status !== 'tombstoned') {
    const order = compareDecimal(observation.revision, project.revision);
    if (order !== null && order > 0) project = {...project, status: observation.status === 'deleted' ? 'tombstoned' : 'permitted_local', revision: observation.revision};
    else if (order === 0 && observation.status === 'deleted') project = {...project, status: 'tombstoned'};
  }

  const next = {account, project};
  const effective = account.status === 'tombstoned' || project.status === 'tombstoned' ? 'tombstoned' : account.status === 'locked_disabled' ? 'locked_disabled' : 'permitted_local';
  return {next, effective, purgeRequired: purgeFor(next)};
}
